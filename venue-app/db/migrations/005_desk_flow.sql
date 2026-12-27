-- What the front desk does in the Mandap demo, around the ledger. Nothing here changes how money is posted.

-- The VAT bill number from the venue's own approved bill book or billing software. This app does not issue
-- tax invoices; it keeps that bill's number on the receipt and the event, so the VAT sales register is complete.
-- Both tables stay permanent: the number is given when the record is made.
alter table public.journal_entries add column bill_book_no text not null default '' check (length(bill_book_no) <= 40);
alter table public.sales_documents add column bill_book_no text not null default '' check (length(bill_book_no) <= 40);

-- Every printout of a receipt or voucher. The first is the original; every later one says "Copy of original (n)".
create table public.print_log (
  id bigint generated always as identity primary key,
  tenant_id bigint not null references public.tenants (id),
  entry_id bigint not null,
  printed_by_name text not null,
  printed_at timestamptz not null default now(),
  foreign key (tenant_id, entry_id) references public.journal_entries (tenant_id, id)
);
create index print_log_entry_idx on public.print_log (tenant_id, entry_id);
create trigger print_log_permanent before update or delete on public.print_log for each row execute function app.refuse_change();

-- A supplier bill bought for one event (its food, its decorator), so profit per event comes from real bills.
alter table public.bills add column event_id bigint;
alter table public.bills add foreign key (tenant_id, event_id) references public.events (tenant_id, id);
create index bills_event_idx on public.bills (tenant_id, event_id) where event_id is not null;

alter table public.print_log enable row level security;
create policy tenant_only on public.print_log to mandap_app using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert on public.print_log to mandap_app;
