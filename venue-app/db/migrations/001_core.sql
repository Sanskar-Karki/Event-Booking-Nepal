-- Mandap accounting – core schema.
--
-- Design rules (each one is enforced here, not only in the app):
--   1. Money is stored in paisa (bigint). No floats, no rounding drift.
--   2. journal_entries + journal_lines are the single source of truth. Bills, events and reports read from them.
--   3. Posted rows are never updated or deleted. Corrections are new, linked entries.
--   4. Every entry balances (checked at COMMIT) and lands in an open month.
--   5. Customer and supplier balances can never go negative, even under concurrent requests.
--   6. Every row belongs to a venue (tenant) and row-level security hides every other venue's rows.
--
-- The app logs in as "mandap_app", which does not own these tables, so it cannot switch any of this off.

create extension if not exists btree_gist;
create schema if not exists app;

create function app.tenant_id() returns bigint language sql stable set search_path = ''
  as $$ select nullif(current_setting('app.tenant_id', true), '')::bigint $$;

create function app.today() returns date language sql stable set search_path = ''
  as $$ select (now() at time zone 'Asia/Kathmandu')::date $$;

-- ---------------------------------------------------------------- venues, people, access

create table public.tenants (
  id bigint generated always as identity primary key,
  slug text not null unique,
  name text not null,
  address text not null default '',
  city text not null default '',
  phone text not null default '',
  pan text not null default '',
  vat_registered boolean not null default false,
  -- spec §15: supplier bills are an expense when entered, or held as stock until used
  purchase_policy text not null default 'expense' check (purchase_policy in ('expense', 'inventory')),
  books_open_date date not null,
  created_at timestamptz not null default now()
);

create table public.users (
  id bigint generated always as identity primary key,
  name text not null,
  phone text not null unique,
  email text unique,
  password_hash text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.memberships (
  tenant_id bigint not null references public.tenants (id),
  user_id bigint not null references public.users (id),
  role text not null check (role in ('Owner', 'Manager', 'Front desk', 'Accountant', 'Kitchen')),
  primary key (tenant_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id);

create table public.sessions (
  token_hash text primary key,
  user_id bigint not null references public.users (id),
  tenant_id bigint not null references public.tenants (id),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  user_agent text not null default ''
);
create index sessions_user_idx on public.sessions (user_id);
create index sessions_tenant_idx on public.sessions (tenant_id);

create table public.login_attempts (
  id bigint generated always as identity primary key,
  login text not null,
  ok boolean not null,
  at timestamptz not null default now()
);
create index login_attempts_login_idx on public.login_attempts (login, at desc);

create table public.api_keys (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  name text not null,
  key_hash text not null unique,
  hint text not null,
  created_by text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index api_keys_tenant_idx on public.api_keys (tenant_id);

-- ---------------------------------------------------------------- accounting calendar (BS months)

create table public.periods (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  key text not null check (key ~ '^\d{4}-\d{2}$'),          -- BS "2083-08"
  label text not null,                                        -- "Mangsir 2083"
  fiscal_year text not null check (fiscal_year ~ '^\d{4}/\d{2}$'), -- "2083/84"
  start_date date not null,
  end_date date not null,
  status text not null default 'open' check (status in ('open', 'review', 'closed')),
  unique (tenant_id, key),
  unique (tenant_id, id),
  check (end_date >= start_date),
  exclude using gist (tenant_id with =, daterange(start_date, end_date, '[]') with &&)
);

create table public.period_events (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  period_id bigint not null,
  action text not null check (action in ('review', 'closed', 'reopened', 'open')),
  reason text not null default '',
  user_name text not null,
  at timestamptz not null default now(),
  foreign key (tenant_id, period_id) references public.periods (tenant_id, id)
);
create index period_events_period_idx on public.period_events (tenant_id, period_id);

-- ---------------------------------------------------------------- chart of accounts

create table public.accounts (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  code text not null,
  name text not null,
  category text not null check (category in ('Asset', 'Liability', 'Income', 'Expense')),
  profile text not null,
  -- Set on accounts used by automatic postings. They can be renamed, never deactivated or re-categorised.
  system_key text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  description text not null default '',
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, code),
  unique (tenant_id, system_key)
);
create unique index accounts_name_idx on public.accounts (tenant_id, lower(name));

create table public.tax_rates (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  kind text not null check (kind in ('vat', 'tds')),
  name text not null,
  rate_bp integer not null check (rate_bp between 0 and 10000), -- 13% = 1300
  is_default boolean not null default false,
  active boolean not null default true
);
create unique index tax_rates_default_idx on public.tax_rates (tenant_id, kind) where is_default;
create index tax_rates_tenant_idx on public.tax_rates (tenant_id);

-- ---------------------------------------------------------------- events (from the booking system)

create table public.events (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  booking_ref text not null,
  event_ref text not null,
  customer_name text not null,
  customer_phone text not null default '',
  customer_pan text not null default '',
  event_type text not null,
  event_date date not null,
  shift text not null default '',
  hall text not null default '',
  guests integer not null default 0 check (guests >= 0),
  -- the agreed price before discount and VAT, split by what was sold
  hall_amount bigint not null default 0 check (hall_amount >= 0),
  catering_amount bigint not null default 0 check (catering_amount >= 0),
  service_amount bigint not null default 0 check (service_amount >= 0),
  discount bigint not null default 0 check (discount >= 0),
  vat_amount bigint not null default 0 check (vat_amount >= 0),
  taxable bigint generated always as (hall_amount + catering_amount + service_amount - discount) stored,
  total bigint generated always as (hall_amount + catering_amount + service_amount - discount + vat_amount) stored,
  status text not null default 'confirmed' check (status in ('tentative', 'confirmed', 'completed', 'cancelled')),
  recognition_no integer not null default 0, -- +1 each time the event is completed; part of the posting's unique key
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, booking_ref),
  check (discount <= hall_amount + catering_amount + service_amount)
);
create index events_date_idx on public.events (tenant_id, event_date desc, id desc);

-- ---------------------------------------------------------------- suppliers and bills

create table public.suppliers (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  name text not null,
  phone text not null default '',
  pan text not null default '',
  address text not null default '',
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create unique index suppliers_name_idx on public.suppliers (tenant_id, lower(name));

create table public.bills (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  supplier_id bigint not null,
  bill_no text not null,
  bill_date date not null,
  due_date date not null,
  net bigint not null check (net > 0),
  vat bigint not null default 0 check (vat >= 0),
  total bigint generated always as (net + vat) stored,
  notes text not null default '',
  is_opening boolean not null default false,
  voided_at timestamptz, -- set when the bill's entry is reversed
  created_by text not null,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  check (due_date >= bill_date),
  foreign key (tenant_id, supplier_id) references public.suppliers (tenant_id, id)
);
-- the same supplier bill cannot be entered twice
create unique index bills_no_duplicates on public.bills (tenant_id, supplier_id, lower(bill_no)) where voided_at is null;
create index bills_due_idx on public.bills (tenant_id, due_date);

create table public.bill_lines (
  id bigint generated always as identity primary key,
  tenant_id bigint not null,
  bill_id bigint not null,
  line_no integer not null,
  account_id bigint not null,
  description text not null,
  qty numeric(12, 3),
  unit text not null default '',
  net bigint not null check (net > 0),
  vat_rate_bp integer not null default 0 check (vat_rate_bp between 0 and 10000),
  vat bigint not null default 0 check (vat >= 0),
  unique (bill_id, line_no),
  foreign key (tenant_id, bill_id) references public.bills (tenant_id, id),
  foreign key (tenant_id, account_id) references public.accounts (tenant_id, id)
);
create index bill_lines_bill_idx on public.bill_lines (tenant_id, bill_id);
create index bill_lines_account_idx on public.bill_lines (tenant_id, account_id);

-- ---------------------------------------------------------------- the ledger

create table public.voucher_counters (
  tenant_id bigint not null references public.tenants (id),
  series text not null,
  fiscal_year text not null,
  last_no bigint not null,
  primary key (tenant_id, series, fiscal_year)
);

create table public.journal_entries (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  number text not null,          -- gapless per series and fiscal year, e.g. RC-8384-0042
  type text not null check (type in (
    'opening', 'collection', 'refund', 'event_income', 'extra_charge', 'credit_note', 'income_undo', 'write_off', 'forfeit',
    'bill', 'bill_payment', 'expense', 'transfer', 'adjustment', 'journal', 'tax_payment', 'reversal')),
  entry_date date not null,      -- accounting date
  period_id bigint not null,
  amount bigint not null check (amount > 0),
  narration text not null,
  reference text not null default '',
  method text not null default '',
  payee text not null default '',
  event_id bigint,
  supplier_id bigint,
  reversal_of bigint,
  source_key text,               -- unique key from the caller, so a retry can never post twice
  created_by bigint references public.users (id),
  created_by_name text not null,
  created_at timestamptz not null default now(),
  txid xid8 not null default pg_current_xact_id(),
  unique (tenant_id, id),
  unique (tenant_id, number),
  check (reversal_of is null or type = 'reversal'),
  foreign key (tenant_id, period_id) references public.periods (tenant_id, id),
  foreign key (tenant_id, event_id) references public.events (tenant_id, id),
  foreign key (tenant_id, supplier_id) references public.suppliers (tenant_id, id),
  foreign key (tenant_id, reversal_of) references public.journal_entries (tenant_id, id)
);
create unique index journal_entries_one_reversal on public.journal_entries (tenant_id, reversal_of) where reversal_of is not null;
create unique index journal_entries_source_key on public.journal_entries (tenant_id, source_key) where source_key is not null;
create index journal_entries_date_idx on public.journal_entries (tenant_id, entry_date desc, id desc);
create index journal_entries_period_idx on public.journal_entries (tenant_id, period_id);
create index journal_entries_event_idx on public.journal_entries (tenant_id, event_id) where event_id is not null;
create index journal_entries_supplier_idx on public.journal_entries (tenant_id, supplier_id) where supplier_id is not null;
create index journal_entries_created_by_idx on public.journal_entries (created_by);

create table public.journal_lines (
  id bigint generated always as identity primary key,
  tenant_id bigint not null,
  entry_id bigint not null,
  line_no integer not null,
  entry_date date not null,      -- copied from the entry by trigger, for fast date-range reports
  account_id bigint not null,
  debit bigint not null default 0 check (debit >= 0),
  credit bigint not null default 0 check (credit >= 0),
  event_id bigint,
  supplier_id bigint,
  bill_id bigint,
  memo text not null default '',
  unique (tenant_id, id),
  unique (entry_id, line_no),
  check ((debit > 0) <> (credit > 0)),
  foreign key (tenant_id, entry_id) references public.journal_entries (tenant_id, id),
  foreign key (tenant_id, account_id) references public.accounts (tenant_id, id),
  foreign key (tenant_id, event_id) references public.events (tenant_id, id),
  foreign key (tenant_id, supplier_id) references public.suppliers (tenant_id, id),
  foreign key (tenant_id, bill_id) references public.bills (tenant_id, id)
);
create index journal_lines_account_idx on public.journal_lines (tenant_id, account_id, entry_date, entry_id) include (debit, credit);
create index journal_lines_entry_idx on public.journal_lines (tenant_id, entry_id);
create index journal_lines_date_idx on public.journal_lines (tenant_id, entry_date);
create index journal_lines_event_idx on public.journal_lines (tenant_id, event_id, account_id) include (debit, credit) where event_id is not null;
create index journal_lines_bill_idx on public.journal_lines (tenant_id, bill_id, account_id) include (debit, credit) where bill_id is not null;
create index journal_lines_supplier_idx on public.journal_lines (tenant_id, supplier_id) where supplier_id is not null;

-- Sales invoices and credit notes: the immutable tax split behind event income (feeds the sales register)
create table public.sales_documents (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  kind text not null check (kind in ('invoice', 'credit_note')),
  number text not null,
  doc_date date not null,
  event_id bigint not null,
  entry_id bigint not null,
  buyer_name text not null,
  buyer_pan text not null default '',
  taxable bigint not null check (taxable >= 0),
  vat bigint not null check (vat >= 0),
  total bigint generated always as (taxable + vat) stored,
  reason text not null default '',
  created_at timestamptz not null default now(),
  unique (tenant_id, kind, number),
  unique (tenant_id, entry_id),
  foreign key (tenant_id, event_id) references public.events (tenant_id, id),
  foreign key (tenant_id, entry_id) references public.journal_entries (tenant_id, id)
);
create index sales_documents_date_idx on public.sales_documents (tenant_id, doc_date);
create index sales_documents_event_idx on public.sales_documents (tenant_id, event_id);

-- ---------------------------------------------------------------- receipts, audit trail, retries

create table public.attachments (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  entry_id bigint not null,
  file_name text not null,
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size integer not null check (size between 1 and 5242880),
  content bytea not null,
  created_by text not null,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, entry_id) references public.journal_entries (tenant_id, id)
);
create index attachments_entry_idx on public.attachments (tenant_id, entry_id);

create table public.audit_log (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  at timestamptz not null default now(),
  user_id bigint,
  user_name text not null,
  role text not null,
  action text not null,
  summary text not null,
  entity text not null default '',
  entity_id bigint,
  detail jsonb
);
create index audit_log_at_idx on public.audit_log (tenant_id, id desc);
create index audit_log_entity_idx on public.audit_log (tenant_id, entity, entity_id);

create table public.idempotency_keys (
  tenant_id bigint not null references public.tenants (id),
  key text not null check (length(key) between 8 and 200),
  request_hash text not null,
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (tenant_id, key)
);
