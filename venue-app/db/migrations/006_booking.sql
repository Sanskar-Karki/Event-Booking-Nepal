-- Booking: the venue's halls, what a booking takes up, its menu and services, and the venue's own calendar.
-- Nothing here changes how money is posted.

-- ---------------------------------------------------------------- halls

create table public.halls (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  name text not null check (length(name) between 1 and 120),
  kind text not null default '',                              -- "Banquet hall", "Garden"
  capacity integer not null default 0 check (capacity >= 0),  -- 0 = not written down yet
  -- what the hall costs for each time of day, in paisa
  morning bigint not null default 0 check (morning >= 0),
  evening bigint not null default 0 check (evening >= 0),
  whole_day bigint not null default 0 check (whole_day >= 0),
  sort integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create unique index halls_name_idx on public.halls (tenant_id, lower(name));

-- ---------------------------------------------------------------- the price list

create table public.price_items (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  kind text not null check (kind in ('menu', 'service')),
  name text not null check (length(name) between 1 and 120),
  price bigint not null check (price >= 0),                   -- a menu: for one guest. A service: for the whole event
  details text not null default '',
  sort integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create unique index price_items_name_idx on public.price_items (tenant_id, kind, lower(name));

-- ---------------------------------------------------------------- the venue's calendar

-- Wedding dates (saait) are marked by the venue from the patro it follows, so the app never claims to know them.
create table public.calendar_days (
  tenant_id bigint not null references public.tenants (id),
  day date not null,
  wedding boolean not null default false,
  note text not null default '' check (length(note) <= 200),
  primary key (tenant_id, day)
);

alter table public.tenants
  add column wedding_extra_bp integer not null default 0 check (wedding_extra_bp between 0 and 10000), -- added to the hall's price on a wedding date
  add column advance_bp integer not null default 0 check (advance_bp between 0 and 10000),             -- the share asked for to confirm a date; 0 = not decided
  add column hold_days integer not null default 3 check (hold_days between 1 and 60);                  -- how long a date is held for a family that is deciding

-- ---------------------------------------------------------------- what a booking takes

alter table public.events
  add column hall_id bigint,                                  -- "hall" keeps the name, also for a place that is not on the list
  add column hold_until date,                                 -- not confirmed yet: the date is kept for them until the end of this day
  add column menu text not null default '',                   -- as agreed, so a later price list does not change it
  add column plate_rate bigint not null default 0 check (plate_rate >= 0),
  add column services jsonb not null default '[]' check (jsonb_typeof(services) = 'array'), -- [{"name": "DJ", "amount": 2500000}]
  -- The halves of the day it takes: morning 0–1, evening 1–2. A whole day, or a time nobody wrote down, takes both.
  add column slot int4range not null generated always as (
    case lower(shift) when 'morning' then int4range(0, 1) when 'evening' then int4range(1, 2) else int4range(0, 2) end) stored,
  add foreign key (tenant_id, hall_id) references public.halls (tenant_id, id);
create index events_hall_idx on public.events (tenant_id, hall_id, event_date) where hall_id is not null;

-- One hall, one half of a day, one booking. Two people saving at the same moment cannot both have it.
alter table public.events add constraint events_one_booking_per_slot
  exclude using gist (tenant_id with =, hall_id with =, event_date with =, slot with &&) where (hall_id is not null and status <> 'cancelled');

-- A booking's number: BK-2083-0061, counting from 1 in each Nepali year and stepping over numbers that came with older bookings.
-- (app.next_event_no() from 002 stays for a copy of the app that is still running while this is applied.)
create function app.next_booking_ref(p_year integer) returns text language plpgsql security definer set search_path = '' as $$
declare n bigint; ref text; t bigint := app.tenant_id();
begin
  if t is null then raise exception 'No venue selected' using errcode = 'MA016'; end if;
  loop
    insert into public.voucher_counters as c (tenant_id, series, fiscal_year, last_no) values (t, 'EVENT', p_year::text, 1)
      on conflict (tenant_id, series, fiscal_year) do update set last_no = c.last_no + 1 returning last_no into n;
    ref := 'BK-' || p_year || '-' || lpad(n::text, greatest(4, length(n::text)), '0');
    exit when not exists (select 1 from public.events where tenant_id = t and booking_ref = ref);
  end loop;
  return ref;
end $$;
revoke execute on function app.next_booking_ref(integer) from public;
grant execute on function app.next_booking_ref(integer) to mandap_app;

-- ---------------------------------------------------------------- bookings that are already here

update public.events set shift = case lower(trim(shift)) when 'morning' then 'Morning' when 'evening' then 'Evening' else 'Whole day' end
  where lower(trim(shift)) in ('morning', 'evening', 'whole day', 'full day', 'day');

-- every hall already named on a booking goes on the list; its capacity and price can be filled in later
insert into public.halls (tenant_id, name, sort)
  select tenant_id, name, row_number() over (partition by tenant_id order by n desc, name)
  from (select tenant_id, min(trim(hall)) as name, count(*) as n from public.events where trim(hall) <> '' group by tenant_id, lower(trim(hall))) x;

do $$
declare e record;
begin
  for e in select ev.id, h.id as hall_id, h.name from public.events ev join public.halls h on h.tenant_id = ev.tenant_id and lower(h.name) = lower(trim(ev.hall)) order by ev.status = 'cancelled', ev.id loop
    begin
      update public.events set hall_id = e.hall_id, hall = e.name where id = e.id;
    exception when exclusion_violation then
      null; -- two old bookings for the same hall and time: the later one keeps the hall's name only
    end;
  end loop;
end $$;

-- ---------------------------------------------------------------- who can touch what

do $$
declare t text;
begin
  foreach t in array array['halls', 'price_items', 'calendar_days'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy tenant_only on public.%I to mandap_app using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()))', t);
    execute format('grant select, insert, update on public.%I to mandap_app', t);
  end loop;
end $$;
