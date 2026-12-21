-- Who can touch what. The app role gets the minimum: no DELETE on anything financial, no access to password hashes.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'mandap_app') then create role mandap_app nologin; end if;
end $$;

revoke all on schema public from public;
grant usage on schema public, app to mandap_app;

do $$
declare t text;
begin
  foreach t in array array['memberships', 'api_keys', 'periods', 'period_events', 'accounts', 'tax_rates', 'events', 'suppliers', 'bills', 'bill_lines',
    'voucher_counters', 'journal_entries', 'journal_lines', 'sales_documents',
    'attachments', 'audit_log', 'idempotency_keys'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy tenant_only on public.%I to mandap_app using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()))', t);
    execute format('grant select on public.%I to mandap_app', t);
  end loop;
end $$;

alter table public.tenants enable row level security;
create policy tenant_only on public.tenants to mandap_app using (id = (select app.tenant_id())) with check (id = (select app.tenant_id()));
grant select, update on public.tenants to mandap_app;

alter table public.users enable row level security;
create policy same_venue on public.users for select to mandap_app
  using (exists (select 1 from public.memberships m where m.user_id = users.id and m.tenant_id = (select app.tenant_id())));
grant select (id, name, phone, email, is_active) on public.users to mandap_app;

alter table public.sessions enable row level security;       -- no policy, no grant: reachable only through app.auth_* functions
alter table public.login_attempts enable row level security;

grant insert on public.journal_entries, public.journal_lines, public.sales_documents, public.bill_lines, public.audit_log, public.period_events, public.attachments to mandap_app;
grant insert, update on public.accounts, public.tax_rates, public.events, public.suppliers, public.bills, public.periods, public.api_keys, public.idempotency_keys to mandap_app;
grant update, delete on public.memberships to mandap_app;

-- ---------------------------------------------------------------- sign-in (security definer: the only door to secrets)

create function app.auth_user(p_login text) returns table (id bigint, password_hash text, locked boolean)
language sql security definer set search_path = '' as $$
  select u.id, u.password_hash,
    (select count(*) >= 8 from public.login_attempts a where a.login = lower(p_login) and not a.ok and a.at > now() - interval '15 minutes'
      and a.at > coalesce((select max(b.at) from public.login_attempts b where b.login = lower(p_login) and b.ok), '-infinity'))
  from public.users u
  where (u.phone = p_login or lower(u.email) = lower(p_login)) and u.is_active
$$;

create function app.auth_record_attempt(p_login text, p_ok boolean) returns void language sql security definer set search_path = '' as $$
  insert into public.login_attempts (login, ok) values (lower(p_login), p_ok);
  delete from public.login_attempts where at < now() - interval '30 days';
$$;

create function app.auth_start_session(p_user bigint, p_token_hash text, p_agent text, p_days integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare t bigint;
begin
  select m.tenant_id into t from public.memberships m where m.user_id = p_user order by m.tenant_id limit 1;
  if not found then return false; end if;
  delete from public.sessions where user_id = p_user and expires_at < now();
  insert into public.sessions (token_hash, user_id, tenant_id, expires_at, user_agent)
    values (p_token_hash, p_user, t, now() + make_interval(days => p_days), left(p_agent, 200));
  return true;
end $$;

create function app.auth_session(p_token_hash text)
returns table (user_id bigint, name text, phone text, tenant_id bigint, role text)
language plpgsql security definer set search_path = '' as $$
begin
  update public.sessions s set last_seen_at = now() where s.token_hash = p_token_hash and s.expires_at > now() and s.last_seen_at < now() - interval '5 minutes';
  return query
    select u.id, u.name, u.phone, m.tenant_id, m.role
    from public.sessions s
    join public.users u on u.id = s.user_id and u.is_active
    join public.memberships m on m.user_id = s.user_id and m.tenant_id = s.tenant_id
    where s.token_hash = p_token_hash and s.expires_at > now();
end $$;

create function app.auth_venues(p_token_hash text) returns table (id bigint, name text, city text, role text)
language sql security definer set search_path = '' as $$
  select t.id, t.name, t.city, m.role
  from public.sessions s
  join public.memberships m on m.user_id = s.user_id
  join public.tenants t on t.id = m.tenant_id
  where s.token_hash = p_token_hash and s.expires_at > now()
  order by t.id
$$;

create function app.auth_switch_venue(p_token_hash text, p_tenant bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.sessions s set tenant_id = p_tenant
    where s.token_hash = p_token_hash and s.expires_at > now()
      and exists (select 1 from public.memberships m where m.user_id = s.user_id and m.tenant_id = p_tenant);
  return found;
end $$;

create function app.auth_end_session(p_token_hash text) returns void language sql security definer set search_path = '' as $$
  delete from public.sessions where token_hash = p_token_hash
$$;

create function app.auth_api_key(p_key_hash text) returns table (key_id bigint, tenant_id bigint, name text)
language sql security definer set search_path = '' as $$
  update public.api_keys k set last_used_at = now() where k.key_hash = p_key_hash and k.revoked_at is null returning k.id, k.tenant_id, k.name
$$;

-- Adding a person who already works at another venue only links them; it never touches their name or password.
create function app.staff_add(p_name text, p_phone text, p_email text, p_password_hash text, p_role text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare u bigint; t bigint := app.tenant_id();
begin
  if t is null then raise exception 'No venue selected' using errcode = 'MA016'; end if;
  select id into u from public.users where phone = p_phone;
  if not found then
    insert into public.users (name, phone, email, password_hash) values (p_name, p_phone, nullif(p_email, ''), p_password_hash) returning id into u;
  end if;
  insert into public.memberships (tenant_id, user_id, role) values (t, u, p_role);
  return u;
end $$;

revoke execute on all functions in schema app from public;
grant execute on function app.tenant_id(), app.today(), app.next_event_no(), app.auth_user(text), app.auth_record_attempt(text, boolean),
  app.auth_start_session(bigint, text, text, integer), app.auth_session(text), app.auth_venues(text), app.auth_switch_venue(text, bigint),
  app.auth_end_session(text), app.auth_api_key(text), app.staff_add(text, text, text, text, text), app.voucher_series(text) to mandap_app;
