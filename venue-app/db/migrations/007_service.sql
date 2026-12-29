-- One service for many venues: a venue opens its own account, has a trial or a time it has paid for, and the team that
-- runs the service can see which venues there are. None of it shows one venue's bookings or books to anybody else.

-- ---------------------------------------------------------------- how long a venue can make new entries

alter table public.tenants
  add column plan text not null default 'paid' check (plan in ('trial', 'paid')),
  add column plan_until date,          -- the last day of the trial, or of what was paid for; null = no end
  add column paused_at timestamptz,    -- stopped by the team, whatever the date
  add constraint tenants_trial_ends check (plan <> 'trial' or plan_until is not null);

-- After the last day everything can still be read, printed and downloaded. Only changes stop.
create function app.tenant_open(p_tenant bigint) returns boolean language sql stable security definer set search_path = '' as $$
  select t.paused_at is null and (t.plan_until is null or t.plan_until >= app.today()) from public.tenants t where t.id = p_tenant
$$;

-- The app changes a venue's own details, never how long it is paid for.
revoke update on public.tenants from mandap_app;
grant update (name, address, city, phone, pan, vat_registered, purchase_policy, wedding_extra_bp, advance_bp, hold_days) on public.tenants to mandap_app;

create table public.plan_payments (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  paid_on date not null,
  amount bigint not null check (amount > 0),
  covers_until date not null,
  note text not null default '' check (length(note) <= 200),
  created_by_name text not null,
  created_at timestamptz not null default now(),
  removed_at timestamptz               -- entered by mistake
);
create unique index plan_payments_once on public.plan_payments (tenant_id, covers_until) where removed_at is null; -- pressing Save twice records it once
alter table public.plan_payments enable row level security;
create policy tenant_only on public.plan_payments for select to mandap_app using (tenant_id = (select app.tenant_id()));
grant select on public.plan_payments to mandap_app;

-- ---------------------------------------------------------------- the first day of the books

-- Can be moved while nothing is posted yet (the trigger from 002 refuses it afterwards). Empty months before it are taken away.
create function app.set_books_open(p_day date) returns void language plpgsql security definer set search_path = '' as $$
declare t bigint := app.tenant_id();
begin
  if t is null then raise exception 'No venue selected' using errcode = 'MA016'; end if;
  if p_day > app.today() then raise exception 'The books cannot open in the future' using errcode = 'MA003'; end if;
  update public.tenants set books_open_date = p_day where id = t;
  delete from public.periods p where p.tenant_id = t and p.end_date < p_day and not exists (select 1 from public.period_events e where e.tenant_id = t and e.period_id = p.id);
end $$;

-- ---------------------------------------------------------------- people

alter table public.users
  add column last_tenant_id bigint references public.tenants (id),   -- where they were last, so that signing in opens it again
  add column password_given boolean not null default false;          -- somebody else chose the password and may still know it
update public.users u set password_given = true where not exists (select 1 from public.memberships m where m.user_id = u.id and m.role = 'Owner');

-- "+977 985-1000001" and "9851000001" are one phone. The app writes phones without spaces, dashes and Nepal's own code.
create function app.plain_phone(p text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(p, '[\s().-]', '', 'g'), '^(\+|00)?977(?=\d{8,10}$)', '')
$$;
update public.users u set phone = app.plain_phone(u.phone)
  where u.phone <> app.plain_phone(u.phone) and not exists (select 1 from public.users o where o.id <> u.id and app.plain_phone(o.phone) = app.plain_phone(u.phone));

-- Someone may be signed in and not work at any venue: a person who left, or one who has a code to type in.
alter table public.sessions alter column tenant_id drop not null;

-- A person who already has a login joins a venue with a code that its owner reads out to them. Without it, whoever
-- registered a phone number first would be let into any venue that adds the number later.
create table public.invitations (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  user_id bigint not null references public.users (id),
  name text not null,                  -- as the owner wrote it; the person's own name stays theirs until they join
  phone text not null,
  role text not null check (role in ('Owner', 'Manager', 'Front desk', 'Accountant', 'Kitchen')),
  code_hash text not null,
  invited_by text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  closed_at timestamptz                -- used, or withdrawn
);
create unique index invitations_open_idx on public.invitations (tenant_id, user_id) where closed_at is null;
create index invitations_user_idx on public.invitations (user_id) where closed_at is null;
alter table public.invitations enable row level security;
create policy tenant_only on public.invitations for select to mandap_app using (tenant_id = (select app.tenant_id()));
grant select (id, tenant_id, name, phone, role, invited_by, created_at, expires_at, closed_at) on public.invitations to mandap_app;

-- ---------------------------------------------------------------- the team that runs the service

create table public.service_staff (
  user_id bigint primary key references public.users (id),
  created_at timestamptz not null default now()
);
create table public.service_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_name text not null,
  tenant_id bigint references public.tenants (id),
  action text not null,
  summary text not null
);
create index service_log_tenant_idx on public.service_log (tenant_id, id desc);
create trigger service_log_permanent before update or delete on public.service_log for each row execute function app.refuse_change();

create table public.signup_attempts (
  id bigint generated always as identity primary key,
  source text not null,                -- a hash of the network address
  at timestamptz not null default now()
);
create index signup_attempts_idx on public.signup_attempts (at desc, source);

-- no policy and no grant: these are reached only through the functions below
alter table public.service_staff enable row level security;
alter table public.service_log enable row level security;
alter table public.signup_attempts enable row level security;

-- ---------------------------------------------------------------- signing in

create or replace function app.auth_user(p_login text) returns table (id bigint, password_hash text, locked boolean)
language sql security definer set search_path = '' as $$
  select u.id, u.password_hash,
    (select count(*) >= 8 from public.login_attempts a where a.login = lower(p_login) and not a.ok and a.at > now() - interval '15 minutes'
      and a.at > coalesce((select max(b.at) from public.login_attempts b where b.login = lower(p_login) and b.ok), '-infinity'))
  from public.users u
  where (u.phone = p_login or lower(u.email) = lower(p_login)) and u.is_active
$$;

-- Opens the venue the person was at last. Somebody without a venue is signed in too, and is asked for a code or a new venue.
create or replace function app.auth_start_session(p_user bigint, p_token_hash text, p_agent text, p_days integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare t bigint;
begin
  select m.tenant_id into t from public.memberships m join public.users u on u.id = m.user_id where m.user_id = p_user
    order by m.tenant_id is not distinct from u.last_tenant_id desc, m.tenant_id limit 1;
  delete from public.sessions where user_id = p_user and expires_at < now();
  insert into public.sessions (token_hash, user_id, tenant_id, expires_at, user_agent)
    values (p_token_hash, p_user, t, now() + make_interval(days => p_days), left(p_agent, 200));
  return true;
end $$;

-- the same as before, and whether the venue can make changes
drop function app.auth_session(text);
create function app.auth_session(p_token_hash text)
returns table (user_id bigint, name text, phone text, tenant_id bigint, role text, open boolean)
language plpgsql security definer set search_path = '' as $$
begin
  update public.sessions s set last_seen_at = now() where s.token_hash = p_token_hash and s.expires_at > now() and s.last_seen_at < now() - interval '5 minutes';
  return query
    select u.id, u.name, u.phone, m.tenant_id, m.role, app.tenant_open(m.tenant_id)
    from public.sessions s
    join public.users u on u.id = s.user_id and u.is_active
    join public.memberships m on m.user_id = s.user_id and m.tenant_id = s.tenant_id
    where s.token_hash = p_token_hash and s.expires_at > now();
end $$;

drop function app.auth_api_key(text);
create function app.auth_api_key(p_key_hash text) returns table (key_id bigint, tenant_id bigint, name text, open boolean)
language sql security definer set search_path = '' as $$
  update public.api_keys k set last_used_at = now() where k.key_hash = p_key_hash and k.revoked_at is null returning k.id, k.tenant_id, k.name, app.tenant_open(k.tenant_id)
$$;

-- The person behind a session, whether or not they are at a venue
create function app.auth_person(p_token_hash text) returns table (user_id bigint, name text, phone text, password_given boolean, service boolean)
language sql stable security definer set search_path = '' as $$
  select u.id, u.name, u.phone, u.password_given, exists (select 1 from public.service_staff x where x.user_id = u.id)
  from public.sessions s join public.users u on u.id = s.user_id and u.is_active
  where s.token_hash = p_token_hash and s.expires_at > now()
$$;

create or replace function app.auth_switch_venue(p_token_hash text, p_tenant bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare u bigint;
begin
  update public.sessions s set tenant_id = p_tenant
    where s.token_hash = p_token_hash and s.expires_at > now()
      and exists (select 1 from public.memberships m where m.user_id = s.user_id and m.tenant_id = p_tenant)
    returning s.user_id into u;
  if not found then return false; end if;
  update public.users set last_tenant_id = p_tenant where id = u;
  return true;
end $$;

create or replace function app.auth_set_password(p_token_hash text, p_password_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare u bigint;
begin
  select s.user_id into u from public.sessions s where s.token_hash = p_token_hash and s.expires_at > now();
  if not found then return false; end if;
  update public.users set password_hash = p_password_hash, password_given = false where id = u;
  delete from public.sessions where user_id = u and token_hash <> p_token_hash;
  return true;
end $$;

-- ---------------------------------------------------------------- opening a venue

-- Used by the functions below, never by the app itself
create function app.new_tenant(p_name text, p_city text, p_vat boolean, p_opened date, p_trial_days integer, p_owner bigint) returns bigint
language plpgsql set search_path = '' as $$
declare t bigint;
begin
  insert into public.tenants (slug, name, city, vat_registered, books_open_date, plan, plan_until)
    values (coalesce(nullif(trim(both '-' from regexp_replace(lower(p_name), '[^a-z0-9]+', '-', 'g')), ''), 'venue') || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
      p_name, p_city, p_vat, p_opened, 'trial', app.today() + p_trial_days)
    returning id into t;
  insert into public.memberships (tenant_id, user_id, role) values (t, p_owner, 'Owner');
  update public.users set last_tenant_id = t where id = p_owner;
  return t;
end $$;

-- Counts every try, also one that is refused afterwards, so that nobody can open accounts or look for phone numbers by the hundred
create function app.signup_allowed(p_source text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from public.signup_attempts where at < now() - interval '1 day';
  if (select count(*) from public.signup_attempts where source = p_source and at > now() - interval '1 hour') >= 10
    or (select count(*) from public.signup_attempts where at > now() - interval '1 hour') >= 300 then return false; end if;
  insert into public.signup_attempts (source) values (p_source);
  return true;
end $$;

-- A new person with a new venue. Returns nothing when the phone already has a login.
create function app.auth_sign_up(p_name text, p_phone text, p_password_hash text, p_venue text, p_city text, p_vat boolean, p_opened date, p_trial_days integer)
returns table (user_id bigint, tenant_id bigint) language plpgsql security definer set search_path = '' as $$
declare u bigint;
begin
  insert into public.users (name, phone, password_hash) values (p_name, p_phone, p_password_hash) on conflict do nothing returning id into u;
  if u is null then return; end if;
  return query select u, app.new_tenant(p_venue, p_city, p_vat, p_opened, p_trial_days, u);
end $$;

-- Another venue for someone who is signed in. One person has at most three on trial at the same time.
create function app.auth_open_venue(p_token_hash text, p_venue text, p_city text, p_vat boolean, p_opened date, p_trial_days integer) returns bigint
language plpgsql security definer set search_path = '' as $$
declare u bigint; t bigint;
begin
  select s.user_id into u from public.sessions s where s.token_hash = p_token_hash and s.expires_at > now() for update;
  if not found then return null; end if;
  -- pressed twice: the venue that was just opened
  select x.id into t from public.memberships m join public.tenants x on x.id = m.tenant_id
    where m.user_id = u and m.role = 'Owner' and x.name = p_venue and x.city = p_city and x.created_at > now() - interval '2 minutes' order by x.id desc limit 1;
  if t is null then
    if (select count(*) from public.memberships m join public.tenants x on x.id = m.tenant_id where m.user_id = u and m.role = 'Owner' and x.plan = 'trial') >= 3 then
      raise exception 'Three venues are on trial already' using errcode = 'MA018';
    end if;
    t := app.new_tenant(p_venue, p_city, p_vat, p_opened, p_trial_days, u);
  end if;
  update public.sessions set tenant_id = t where token_hash = p_token_hash;
  return t;
end $$;

-- ---------------------------------------------------------------- adding people

-- A phone without a login gets one at once, with the first password the owner chose. A phone that has one is only invited:
-- its password and name stay as they are, and the person joins with the code.
drop function app.staff_add(text, text, text, text, text);
create function app.staff_add(p_name text, p_phone text, p_email text, p_password_hash text, p_role text, p_code_hash text, p_by text, p_days integer)
returns table (user_id bigint, invited boolean) language plpgsql security definer set search_path = '' as $$
declare u bigint; t bigint := app.tenant_id();
begin
  if t is null then raise exception 'No venue selected' using errcode = 'MA016'; end if;
  select x.id into u from public.users x where x.phone = p_phone;
  if not found then
    insert into public.users (name, phone, email, password_hash, password_given) values (p_name, p_phone, nullif(p_email, ''), p_password_hash, true) returning id into u;
    insert into public.memberships (tenant_id, user_id, role) values (t, u, p_role);
    return query select u, false;
    return;
  end if;
  if exists (select 1 from public.memberships m where m.tenant_id = t and m.user_id = u) then
    raise unique_violation using constraint = 'memberships_pkey';
  end if;
  update public.invitations i set closed_at = now() where i.tenant_id = t and i.user_id = u and i.closed_at is null;
  insert into public.invitations (tenant_id, user_id, name, phone, role, code_hash, invited_by, expires_at)
    values (t, u, p_name, p_phone, p_role, p_code_hash, p_by, now() + make_interval(days => p_days));
  return query select u, true;
end $$;

create function app.staff_uninvite(p_invitation bigint) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.invitations set closed_at = now() where id = p_invitation and tenant_id = app.tenant_id() and closed_at is null;
  return found;
end $$;

-- Says what happened in one word. A password that somebody else chose has to be changed first: otherwise the owner of
-- one venue could sign in as this person and read the other venue.
create function app.auth_join(p_token_hash text, p_code_hash text) returns text language plpgsql security definer set search_path = '' as $$
declare u record; i record; key text;
begin
  select x.id, x.name, x.password_given into u from public.sessions s join public.users x on x.id = s.user_id and x.is_active where s.token_hash = p_token_hash and s.expires_at > now();
  if not found then return 'signed out'; end if;
  key := 'join ' || u.id;
  if (select count(*) from public.login_attempts a where a.login = key and a.at > now() - interval '15 minutes') >= 8 then return 'locked'; end if;
  select * into i from public.invitations v where v.user_id = u.id and v.code_hash = p_code_hash and v.closed_at is null and v.expires_at > now() for update;
  if not found then
    insert into public.login_attempts (login, ok) values (key, false);
    return 'unknown';
  end if;
  if u.password_given then return 'own password'; end if;
  insert into public.memberships (tenant_id, user_id, role) values (i.tenant_id, u.id, i.role) on conflict do nothing;
  update public.invitations set closed_at = now() where id = i.id;
  update public.sessions set tenant_id = i.tenant_id where token_hash = p_token_hash;
  update public.users set last_tenant_id = i.tenant_id where id = u.id;
  insert into public.audit_log (tenant_id, user_id, user_name, role, action, summary, entity, entity_id)
    values (i.tenant_id, u.id, u.name, i.role, 'Joined', 'With the code from ' || i.invited_by, 'user', u.id);
  return 'joined';
end $$;

create or replace function app.staff_set_password(p_actor bigint, p_user bigint, p_password_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare t bigint := app.tenant_id();
begin
  if t is null then raise exception 'No venue selected' using errcode = 'MA016'; end if;
  if not exists (select 1 from public.memberships m where m.tenant_id = t and m.user_id = p_user) then return false; end if;
  if exists (select 1 from public.memberships m where m.user_id = p_user and m.role = 'Owner') then return false; end if;
  -- the team's own logins open every venue's page of the service: no owner may choose their password
  if exists (select 1 from public.service_staff x where x.user_id = p_user) then return false; end if;
  if exists (
    select 1 from public.memberships m where m.user_id = p_user
      and not exists (select 1 from public.memberships o where o.user_id = p_actor and o.tenant_id = m.tenant_id and o.role = 'Owner')
  ) then return false; end if;
  update public.users set password_hash = p_password_hash, password_given = true where id = p_user;
  delete from public.sessions where user_id = p_user;
  -- forget earlier wrong attempts, so they can sign in straight away
  delete from public.login_attempts a using public.users u where u.id = p_user and a.login in (lower(u.phone), lower(u.email)) and not a.ok;
  return true;
end $$;

-- ---------------------------------------------------------------- what the team can see and do

-- Every function below starts here: the session must belong to somebody on the team.
create function app.service_user(p_token_hash text) returns text language plpgsql stable security definer set search_path = '' as $$
declare n text;
begin
  select u.name into n from public.sessions s join public.users u on u.id = s.user_id and u.is_active join public.service_staff x on x.user_id = u.id
    where s.token_hash = p_token_hash and s.expires_at > now();
  if not found then raise exception 'Only for the team' using errcode = 'MA019'; end if;
  return n;
end $$;

-- How much a venue uses the app, never what is in it: no names of customers, no amounts.
create function app.service_venues(p_token_hash text, p_tenant bigint default null)
returns table (id bigint, name text, city text, phone text, created_at timestamptz, plan text, plan_until date, paused_at timestamptz, open boolean,
  owner_name text, owner_phone text, people bigint, bookings bigint, entries bigint, last_entry timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.service_user(p_token_hash);
  return query
    select t.id, t.name, t.city, t.phone, t.created_at, t.plan, t.plan_until, t.paused_at, app.tenant_open(t.id), o.name, o.phone,
      (select count(*) from public.memberships m where m.tenant_id = t.id),
      (select count(*) from public.events e where e.tenant_id = t.id),
      (select count(*) from public.journal_entries j where j.tenant_id = t.id),
      (select max(a.at) from public.audit_log a where a.tenant_id = t.id and a.role <> 'Service')
    from public.tenants t
    left join lateral (select u.name, u.phone from public.memberships m join public.users u on u.id = m.user_id where m.tenant_id = t.id and m.role = 'Owner' order by u.id limit 1) o on true
    where p_tenant is null or t.id = p_tenant
    order by t.id desc;
end $$;

create function app.service_people(p_token_hash text, p_tenant bigint) returns table (id bigint, name text, phone text, role text, last_seen timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.service_user(p_token_hash);
  return query select u.id, u.name, u.phone, m.role, (select max(s.last_seen_at) from public.sessions s where s.user_id = u.id)
    from public.memberships m join public.users u on u.id = m.user_id where m.tenant_id = p_tenant order by m.role <> 'Owner', u.id;
end $$;

create function app.service_payments(p_token_hash text, p_tenant bigint) returns table (id bigint, paid_on date, amount bigint, covers_until date, note text, created_by_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.service_user(p_token_hash);
  return query select p.id, p.paid_on, p.amount, p.covers_until, p.note, p.created_by_name from public.plan_payments p where p.tenant_id = p_tenant and p.removed_at is null order by p.covers_until desc;
end $$;

create function app.service_history(p_token_hash text, p_tenant bigint) returns table (id bigint, at timestamptz, user_name text, action text, summary text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.service_user(p_token_hash);
  return query select l.id, l.at, l.user_name, l.action, l.summary from public.service_log l where l.tenant_id = p_tenant order by l.id desc limit 100;
end $$;

-- Written down twice: for the team, and in the venue's own activity, so an owner sees whatever was done to their account.
create function app.service_note(p_who text, p_tenant bigint, p_action text, p_summary text) returns void language sql set search_path = '' as $$
  insert into public.service_log (user_name, tenant_id, action, summary) values (p_who, p_tenant, p_action, p_summary);
  insert into public.audit_log (tenant_id, user_name, role, action, summary, entity, entity_id) values (p_tenant, p_who, 'Service', p_action, p_summary, 'venue', p_tenant);
$$;

create function app.service_set_plan(p_token_hash text, p_tenant bigint, p_plan text, p_until date, p_summary text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare who text := app.service_user(p_token_hash);
begin
  update public.tenants set plan = p_plan, plan_until = p_until where id = p_tenant;
  if not found then return false; end if;
  perform app.service_note(who, p_tenant, 'Changed the plan', p_summary);
  return true;
end $$;

create function app.service_pay(p_token_hash text, p_tenant bigint, p_paid_on date, p_amount bigint, p_until date, p_note text, p_summary text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare who text := app.service_user(p_token_hash); n bigint;
begin
  update public.tenants set plan = 'paid', plan_until = p_until where id = p_tenant;
  if not found then return null; end if;
  insert into public.plan_payments (tenant_id, paid_on, amount, covers_until, note, created_by_name) values (p_tenant, p_paid_on, p_amount, p_until, p_note, who) returning id into n;
  perform app.service_note(who, p_tenant, 'Recorded a payment', p_summary);
  return n;
end $$;

-- Only the line is taken away. How long the venue can use the app is set by hand afterwards.
create function app.service_unpay(p_token_hash text, p_payment bigint, p_summary text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare who text := app.service_user(p_token_hash); t bigint;
begin
  update public.plan_payments set removed_at = now() where id = p_payment and removed_at is null returning tenant_id into t;
  if t is not null then perform app.service_note(who, t, 'Removed a payment', p_summary); end if;
  return t;
end $$;

create function app.service_pause(p_token_hash text, p_tenant bigint, p_paused boolean, p_summary text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare who text := app.service_user(p_token_hash);
begin
  update public.tenants set paused_at = case when p_paused then now() end where id = p_tenant and (paused_at is null) = p_paused;
  if not found then return false; end if;
  perform app.service_note(who, p_tenant, case when p_paused then 'Paused' else 'Started again' end, p_summary);
  return true;
end $$;

-- For an owner who forgot theirs and has called. Staff get theirs from the owner.
create function app.service_set_password(p_token_hash text, p_tenant bigint, p_user bigint, p_password_hash text) returns text
language plpgsql security definer set search_path = '' as $$
declare who text := app.service_user(p_token_hash); n text; t bigint;
begin
  select u.name into n from public.memberships m join public.users u on u.id = m.user_id where m.tenant_id = p_tenant and m.user_id = p_user and m.role = 'Owner';
  if not found or exists (select 1 from public.service_staff x where x.user_id = p_user) then return null; end if;
  update public.users set password_hash = p_password_hash, password_given = true where id = p_user;
  delete from public.sessions where user_id = p_user;
  delete from public.login_attempts a using public.users u where u.id = p_user and a.login in (lower(u.phone), lower(u.email)) and not a.ok;
  for t in select m.tenant_id from public.memberships m where m.user_id = p_user loop
    perform app.service_note(who, t, 'Set a new password', 'For ' || n);
  end loop;
  return n;
end $$;

-- For an owner on the phone who would rather not do it themself. Returns nothing when the phone already has a login.
create function app.service_open_venue(p_token_hash text, p_name text, p_phone text, p_password_hash text, p_venue text, p_city text, p_vat boolean, p_opened date, p_trial_days integer) returns bigint
language plpgsql security definer set search_path = '' as $$
declare who text := app.service_user(p_token_hash); u bigint; t bigint;
begin
  insert into public.users (name, phone, password_hash, password_given) values (p_name, p_phone, p_password_hash, true) on conflict do nothing returning id into u;
  if u is null then return null; end if;
  t := app.new_tenant(p_venue, p_city, p_vat, p_opened, p_trial_days, u);
  perform app.service_note(who, t, 'Opened the venue', 'For ' || p_name);
  return t;
end $$;

-- ---------------------------------------------------------------- who can call what

revoke execute on all functions in schema app from public;
grant execute on function app.tenant_open(bigint), app.set_books_open(date), app.auth_user(text), app.auth_start_session(bigint, text, text, integer), app.auth_session(text), app.auth_api_key(text),
  app.auth_person(text), app.auth_switch_venue(text, bigint), app.auth_set_password(text, text), app.signup_allowed(text),
  app.auth_sign_up(text, text, text, text, text, boolean, date, integer), app.auth_open_venue(text, text, text, boolean, date, integer),
  app.staff_add(text, text, text, text, text, text, text, integer), app.staff_uninvite(bigint), app.auth_join(text, text), app.staff_set_password(bigint, bigint, text),
  app.service_venues(text, bigint), app.service_people(text, bigint), app.service_payments(text, bigint), app.service_history(text, bigint),
  app.service_set_plan(text, bigint, text, date, text), app.service_pay(text, bigint, date, bigint, date, text, text), app.service_unpay(text, bigint, text),
  app.service_pause(text, bigint, boolean, text), app.service_set_password(text, bigint, bigint, text),
  app.service_open_venue(text, text, text, text, text, text, boolean, date, integer) to mandap_app;
