-- The rules that keep the books honest. SQLSTATE "MAxxx" codes are translated to plain language by the API.

-- ---------------------------------------------------------------- posted rows are permanent

create function app.refuse_change() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Posted records are permanent. Post a correction instead.' using errcode = 'MA004';
end $$;

create trigger journal_entries_permanent before update or delete on public.journal_entries for each row execute function app.refuse_change();
create trigger journal_lines_permanent before update or delete on public.journal_lines for each row execute function app.refuse_change();
create trigger sales_documents_permanent before update or delete on public.sales_documents for each row execute function app.refuse_change();
create trigger bill_lines_permanent before update or delete on public.bill_lines for each row execute function app.refuse_change();
create trigger audit_log_permanent before update or delete on public.audit_log for each row execute function app.refuse_change();
create trigger period_events_permanent before update or delete on public.period_events for each row execute function app.refuse_change();
create trigger journal_entries_no_truncate before truncate on public.journal_entries for each statement execute function app.refuse_change();
create trigger journal_lines_no_truncate before truncate on public.journal_lines for each statement execute function app.refuse_change();
create trigger audit_log_no_truncate before truncate on public.audit_log for each statement execute function app.refuse_change();

-- ---------------------------------------------------------------- posting an entry

create function app.voucher_series(p_type text) returns text language sql immutable set search_path = '' as $$
  select case p_type
    when 'opening' then 'OB' when 'collection' then 'RC' when 'refund' then 'RF'
    when 'event_income' then 'INV' when 'extra_charge' then 'INV' when 'credit_note' then 'CN' when 'income_undo' then 'CN'
    when 'bill' then 'PB' when 'bill_payment' then 'PV' when 'expense' then 'EX' when 'transfer' then 'TR'
    when 'adjustment' then 'AJ' when 'tax_payment' then 'TX' when 'reversal' then 'RV' else 'JV' end
$$;

create function app.before_entry() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  p public.periods;
  opened date;
  s text;
  n bigint;
begin
  select books_open_date into opened from public.tenants where id = new.tenant_id;
  if new.entry_date < opened then
    raise exception 'The books were opened on %', opened using errcode = 'MA007', detail = opened::text;
  end if;
  if new.entry_date > app.today() then
    raise exception 'The date is in the future' using errcode = 'MA003';
  end if;
  -- "for share" makes a month-close running at the same moment wait for this posting, and the other way round
  select * into p from public.periods
    where tenant_id = new.tenant_id and new.entry_date between start_date and end_date for share;
  if not found then
    raise exception 'No accounting month covers %', new.entry_date using errcode = 'MA001', detail = new.entry_date::text;
  end if;
  if p.status = 'closed' then
    raise exception '% is closed', p.label using errcode = 'MA002', detail = p.label;
  end if;
  s := app.voucher_series(new.type);
  insert into public.voucher_counters as c (tenant_id, series, fiscal_year, last_no)
    values (new.tenant_id, s, p.fiscal_year, 1)
    on conflict (tenant_id, series, fiscal_year) do update set last_no = c.last_no + 1
    returning last_no into n;
  new.number := s || '-' || substr(p.fiscal_year, 3, 2) || substr(p.fiscal_year, 6, 2) || '-' || lpad(n::text, greatest(4, length(n::text)), '0');
  new.period_id := p.id;
  new.txid := pg_current_xact_id();
  -- the app cannot backdate the "created at" stamp; only a data migration running as the owner can
  if session_user = 'mandap_app' then new.created_at := now(); end if;
  return new;
end $$;
create trigger journal_entries_before before insert on public.journal_entries for each row execute function app.before_entry();

-- Events typed in by hand get their own running number. The app may take the next one, but cannot touch the counters.
create function app.next_event_no() returns bigint language sql security definer set search_path = '' as $$
  insert into public.voucher_counters as c (tenant_id, series, fiscal_year, last_no) values (app.tenant_id(), 'EVENT', '', 1)
    on conflict (tenant_id, series, fiscal_year) do update set last_no = c.last_no + 1 returning last_no
$$;

create function app.before_line() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  e public.journal_entries;
  a public.accounts;
begin
  select * into e from public.journal_entries where tenant_id = new.tenant_id and id = new.entry_id;
  -- lines can only be written in the same transaction that created the entry
  if not found or e.txid <> pg_current_xact_id() then
    raise exception 'Posted records are permanent. Post a correction instead.' using errcode = 'MA004';
  end if;
  select * into a from public.accounts where tenant_id = new.tenant_id and id = new.account_id;
  if not found then
    raise exception 'Unknown account' using errcode = 'MA005';
  end if;
  if a.status <> 'active' and e.type <> 'reversal' then
    raise exception '% is inactive', a.name using errcode = 'MA005', detail = a.name;
  end if;
  if a.system_key in ('receivable', 'advances') and new.event_id is null then
    raise exception '% needs an event', a.name using errcode = 'MA006', detail = a.name;
  end if;
  if a.system_key = 'payable' then
    if new.bill_id is null then
      raise exception '% needs a supplier bill', a.name using errcode = 'MA006', detail = a.name;
    end if;
    select supplier_id into new.supplier_id from public.bills where tenant_id = new.tenant_id and id = new.bill_id;
  end if;
  new.entry_date := e.entry_date;
  return new;
end $$;
create trigger journal_lines_before before insert on public.journal_lines for each row execute function app.before_line();

-- ---------------------------------------------------------------- checks at COMMIT

create function app.check_entry() returns trigger language plpgsql security definer set search_path = '' as $$
declare d bigint; c bigint; n integer;
begin
  select coalesce(sum(debit), 0), coalesce(sum(credit), 0), count(*) into d, c, n
    from public.journal_lines where tenant_id = new.tenant_id and entry_id = new.id;
  if n < 2 or d <> c or d <> new.amount then
    raise exception 'Entry % does not balance (debit %, credit %, amount %)', new.number, d, c, new.amount using errcode = 'MA008';
  end if;
  return null;
end $$;
create constraint trigger journal_entries_balanced after insert on public.journal_entries
  deferrable initially deferred for each row execute function app.check_entry();

-- Control accounts must agree with their event / bill and never cross zero. The row lock serialises
-- two people paying the same bill; the second one re-reads the balance and is refused.
create function app.check_balances() returns trigger language plpgsql security definer set search_path = '' as $$
declare k text; bal bigint;
begin
  select system_key into k from public.accounts where tenant_id = new.tenant_id and id = new.account_id;
  if k = 'payable' then
    perform 1 from public.bills where tenant_id = new.tenant_id and id = new.bill_id for update;
    select coalesce(sum(credit - debit), 0) into bal from public.journal_lines
      where tenant_id = new.tenant_id and bill_id = new.bill_id and account_id = new.account_id;
    if bal < 0 then
      raise exception 'This would pay more than the bill' using errcode = 'MA009', detail = bal::text;
    end if;
  elsif k in ('receivable', 'advances') then
    perform 1 from public.events where tenant_id = new.tenant_id and id = new.event_id for update;
    select coalesce(sum(case when k = 'receivable' then debit - credit else credit - debit end), 0) into bal from public.journal_lines
      where tenant_id = new.tenant_id and event_id = new.event_id and account_id = new.account_id;
    if bal < 0 then
      raise exception 'This would take the customer balance below zero' using errcode = 'MA010', detail = k;
    end if;
  end if;
  return null;
end $$;
create constraint trigger journal_lines_balances after insert on public.journal_lines
  deferrable initially deferred for each row execute function app.check_balances();

-- ---------------------------------------------------------------- months close in order

create function app.before_period_update() returns trigger language plpgsql security definer set search_path = '' as $$
declare other text;
begin
  if (new.tenant_id, new.key, new.start_date, new.end_date, new.fiscal_year) is distinct from (old.tenant_id, old.key, old.start_date, old.end_date, old.fiscal_year) then
    raise exception 'The accounting calendar cannot be edited' using errcode = 'MA004';
  end if;
  if new.status = old.status then return new; end if;
  if new.status = 'closed' then
    if old.end_date >= app.today() then
      raise exception '% has not finished yet', old.label using errcode = 'MA011', detail = old.label;
    end if;
    select label into other from public.periods where tenant_id = old.tenant_id and start_date < old.start_date and status <> 'closed' order by start_date limit 1;
    if found then raise exception 'Close % first', other using errcode = 'MA012', detail = other; end if;
  elsif old.status = 'closed' then
    select label into other from public.periods where tenant_id = old.tenant_id and start_date > old.start_date and status = 'closed' order by start_date desc limit 1;
    if found then raise exception 'Reopen % first', other using errcode = 'MA013', detail = other; end if;
  end if;
  return new;
end $$;
create trigger periods_before_update before update on public.periods for each row execute function app.before_period_update();

-- ---------------------------------------------------------------- system accounts and bills are protected

create function app.before_account_update() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.system_key is distinct from old.system_key or new.tenant_id <> old.tenant_id then
    raise exception 'System accounts cannot be re-assigned' using errcode = 'MA004';
  end if;
  if old.system_key is not null and (new.status <> 'active' or new.profile <> old.profile or new.category <> old.category) then
    raise exception '% is used by automatic postings', old.name using errcode = 'MA014', detail = old.name;
  end if;
  if new.category <> old.category and exists (select 1 from public.journal_lines where tenant_id = old.tenant_id and account_id = old.id) then
    raise exception '% already has transactions', old.name using errcode = 'MA015', detail = old.name;
  end if;
  return new;
end $$;
create trigger accounts_before_update before update on public.accounts for each row execute function app.before_account_update();

create function app.before_bill_update() returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.tenant_id, new.supplier_id, new.bill_no, new.bill_date, new.net, new.vat, new.is_opening) is distinct from (old.tenant_id, old.supplier_id, old.bill_no, old.bill_date, old.net, old.vat, old.is_opening) then
    raise exception 'Posted records are permanent. Post a correction instead.' using errcode = 'MA004';
  end if;
  return new;
end $$;
create trigger bills_before_update before update on public.bills for each row execute function app.before_bill_update();

create function app.before_tenant_update() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.books_open_date <> old.books_open_date and exists (select 1 from public.journal_entries where tenant_id = old.id) then
    raise exception 'The opening date is fixed once transactions exist' using errcode = 'MA004';
  end if;
  return new;
end $$;
create trigger tenants_before_update before update on public.tenants for each row execute function app.before_tenant_update();
