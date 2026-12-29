import { plainPhone } from "@/shared/phone";
import { and, sql, type Ctx, type Sql, type Tx } from "./db";
import { notFound } from "./errors";
import { todayFor } from "./ledger";

export const PAGE = 50;
export const like = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;
/** A family that calls is found however its number was written down or is typed now: "+977 985-1012345" is 9851012345 */
export const phoneLike = (column: Sql, q: string): Sql => {
  const digits = plainPhone(q).replace("+", "");
  return /^\d{2,}$/.test(digits) ? sql`regexp_replace(${column}, '\\D', '', 'g') like ${like(digits)}` : sql`false`;
};

/** "2026-12-01_381": continue after this row. Pages stay correct while new rows are being added. */
export function cursor(c?: string): [string, number] | null {
  const m = c?.match(/^(\d{4}-\d{2}-\d{2})_(\d{1,15})$/);
  return m ? [m[1], Number(m[2])] : null;
}
export function page<T>(rows: T[], key: (r: T) => string): { rows: T[]; next: string | null } {
  return rows.length > PAGE ? { rows: rows.slice(0, PAGE), next: key(rows[PAGE - 1]) } : { rows, next: null };
}

// ---------- events ----------

export const eventMoney = sql`
  left join lateral (
    select coalesce(sum(l.credit - l.debit) filter (where a.system_key = 'advances'), 0)::bigint as advances,
           coalesce(sum(l.debit - l.credit) filter (where a.system_key = 'receivable'), 0)::bigint as receivable
    from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id
    where l.tenant_id = e.tenant_id and l.event_id = e.id and a.system_key in ('advances', 'receivable')) m on true`;

/**
 * Billed: the agreed total until completion, then bills less credit notes.
 * Received: payments less refunds. A reversal counts with the thing it reverses, so an undone payment adds nothing.
 */
const eventTotals = sql`
  left join lateral (
    select coalesce(sum(l.credit - l.debit), 0)::bigint as received
    from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id
      join journal_entries j on j.tenant_id = l.tenant_id and j.id = l.entry_id
      left join journal_entries o on o.tenant_id = j.tenant_id and o.id = j.reversal_of
    where l.tenant_id = e.tenant_id and l.event_id = e.id and a.system_key in ('advances', 'receivable') and coalesce(o.type, j.type) in ('collection', 'refund')) r on true
  left join lateral (
    select case when e.status = 'completed' then coalesce(sum(case d.kind when 'invoice' then d.total else -d.total end), 0)::bigint else e.total end as billed
    from sales_documents d where d.tenant_id = e.tenant_id and d.event_id = e.id) b on true`;

export type EventView = "all" | "upcoming" | "held" | "waiting" | "owing" | "completed" | "cancelled";
export interface EventListRow {
  id: number;
  booking_ref: string;
  customer_name: string;
  customer_phone: string;
  event_type: string;
  event_date: string;
  shift: string;
  hall: string;
  guests: number;
  menu: string;
  total: number;
  status: "tentative" | "confirmed" | "completed" | "cancelled";
  /** On hold: the last day the date is kept for them */
  hold_until: string | null;
  advances: number;
  receivable: number;
  billed: number;
  received: number;
}

export async function events(tx: Tx, ctx: Ctx, f: { view: EventView; q: string; cursor?: string }) {
  const today = todayFor(ctx);
  const views: Record<EventView, Sql> = {
    all: sql`true`,
    upcoming: sql`e.status in ('tentative', 'confirmed') and e.event_date >= ${today}`,
    held: sql`e.status = 'tentative' and e.event_date >= ${today}`,
    // a hold that ran out before its day was never an event
    waiting: sql`(e.status = 'confirmed' or (e.status = 'tentative' and e.hold_until is null)) and e.event_date < ${today} and e.total > 0`,
    owing: sql`m.receivable > 0`,
    completed: sql`e.status = 'completed'`,
    cancelled: sql`e.status = 'cancelled'`,
  };
  // what happens next comes first; everything else is newest first
  const up = f.view === "upcoming" || f.view === "held";
  // on hold: the one that runs out first is the first to call
  const at = f.view === "held" ? sql`coalesce(e.hold_until, e.event_date)` : sql`e.event_date`;
  const c = cursor(f.cursor);
  const where = and([
    sql`e.tenant_id = ${ctx.tenantId}`,
    Object.hasOwn(views, f.view) ? views[f.view] : views.all,
    f.q ? sql`(e.customer_name ilike ${like(f.q)} or e.booking_ref ilike ${like(f.q)} or e.event_ref ilike ${like(f.q)} or ${phoneLike(sql`e.customer_phone`, f.q)})` : sql`true`,
    c ? (up ? sql`(${at}, e.id) > (${c[0]}::date, ${c[1]}::bigint)` : sql`(${at}, e.id) < (${c[0]}::date, ${c[1]}::bigint)`) : sql`true`,
  ]);
  const rows = await tx.many<EventListRow>(sql`
    select e.id, e.booking_ref, e.customer_name, e.customer_phone, e.event_type, e.event_date, e.shift, e.hall, e.guests, e.menu, e.total, e.status, e.hold_until, m.advances, m.receivable, b.billed, r.received
    from events e ${eventMoney} ${eventTotals} where ${where} ${up ? sql`order by ${at}, e.id` : sql`order by ${at} desc, e.id desc`} limit ${PAGE + 1}`);
  const counts = await tx.one<Record<EventView, number>>(sql`
    select count(*) as all, count(*) filter (where ${views.upcoming}) as upcoming, count(*) filter (where ${views.held}) as held, count(*) filter (where ${views.waiting}) as waiting, count(*) filter (where ${views.owing}) as owing,
      count(*) filter (where ${views.completed}) as completed, count(*) filter (where ${views.cancelled}) as cancelled
    from events e ${eventMoney} where e.tenant_id = ${ctx.tenantId}`);
  return { ...page(rows, (r) => `${(f.view === "held" && r.hold_until) || r.event_date}_${r.id}`), counts };
}

export async function event(tx: Tx, ctx: Ctx, id: number) {
  const e = await tx.maybe<Record<string, unknown> & { id: number; customer_phone: string }>(sql`select e.*, m.advances, m.receivable, b.billed, r.received,
      exists (select 1 from calendar_days d where d.tenant_id = e.tenant_id and d.day = e.event_date and d.wedding) as wedding_date
    from events e ${eventMoney} ${eventTotals} where e.tenant_id = ${ctx.tenantId} and e.id = ${id}`);
  if (!e) throw notFound("This booking");
  delete e.slot;
  return {
    event: e,
    entries: (await entries(tx, ctx, { eventId: id, limit: 200 })).rows,
    documents: await tx.many(sql`select id, kind, number, doc_date, taxable, vat, total, reason, entry_id from sales_documents where tenant_id = ${ctx.tenantId} and event_id = ${id} order by id`),
    activity: await tx.many(sql`select id, at, user_name, action, summary from audit_log where tenant_id = ${ctx.tenantId} and ((entity = 'event' and entity_id = ${id}) or (entity = 'entry' and entity_id in (select j.id from journal_entries j where j.tenant_id = ${ctx.tenantId} and j.event_id = ${id}))) order by id desc limit 50`),
    // the same family's other bookings, found by their phone number
    others: e.customer_phone
      ? await tx.many<{ id: number; booking_ref: string; event_type: string; event_date: string; status: EventListRow["status"]; hold_until: string | null }>(sql`select id, booking_ref, event_type, event_date, status, hold_until from events where tenant_id = ${ctx.tenantId} and customer_phone = ${e.customer_phone} and id <> ${id} order by event_date desc limit 5`)
      : [],
  };
}

/** Customer money that came in between two days, and what was given back. A reversed receipt or refund is never counted. */
export function received(tx: Tx, ctx: Ctx, from: string, to: string) {
  return tx.one<{ total: number; n: number; refunded: number }>(sql`
    select coalesce(sum(l.debit) filter (where j.type = 'collection'), 0)::bigint as total, (count(distinct j.id) filter (where j.type = 'collection' and l.debit > 0))::int as n,
      coalesce(sum(l.credit) filter (where j.type = 'refund'), 0)::bigint as refunded
    from journal_entries j join journal_lines l on l.tenant_id = j.tenant_id and l.entry_id = j.id join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id
    where j.tenant_id = ${ctx.tenantId} and j.type in ('collection', 'refund') and j.entry_date between ${from} and ${to} and a.profile in ('Cash', 'Bank / Wallet')
      and not exists (select 1 from journal_entries r where r.tenant_id = j.tenant_id and r.reversal_of = j.id)`);
}

/**
 * The Money page: what came in, what is late, what is held, and every event with a balance.
 * Late means the event has happened and the family still owes.
 */
export async function desk(tx: Tx, ctx: Ctx, month: { start_date: string; label: string }) {
  const today = todayFor(ctx);
  const t = ctx.tenantId;
  const thisMonth = await received(tx, ctx, month.start_date, today);
  const now = await received(tx, ctx, today, today);
  const owed = await tx.many<EventListRow & { due: number }>(sql`
    select * from (
      select e.id, e.booking_ref, e.customer_name, e.customer_phone, e.event_type, e.event_date, e.shift, e.hall, e.guests, e.menu, e.total, e.status, e.hold_until, m.advances, m.receivable, b.billed, r.received,
        (case when e.status = 'completed' then m.receivable else e.total - m.advances end)::bigint as due
      from events e ${eventMoney} ${eventTotals} where e.tenant_id = ${t} and e.status in ('confirmed', 'completed')) x
    where x.due > 0 order by x.status = 'completed' desc, x.event_date, x.id`);
  const held = await tx.one<{ b: number }>(sql`select coalesce(sum(l.credit - l.debit), 0)::bigint as b from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id and a.system_key = 'advances' where l.tenant_id = ${t}`);
  const late = owed.filter((e) => e.status === "completed");
  return { month: month.label, received: { total: thisMonth.total, n: thisMonth.n }, takenToday: { total: now.total, n: now.n }, late: { total: late.reduce((a, e) => a + e.due, 0), n: late.length }, held: held.b, owed };
}

// ---------- transactions ----------

export interface EntryListRow {
  id: number;
  number: string;
  type: string;
  entry_date: string;
  amount: number;
  narration: string;
  reference: string;
  method: string;
  payee: string;
  event_id: number | null;
  booking_ref: string | null;
  supplier_id: number | null;
  created_by_name: string;
  created_at: string;
  reversal_of: number | null;
  reversal_of_number: string | null;
  reversed_by: number | null;
  reversed_by_number: string | null;
  files: number;
}
export interface EntryFilter {
  q?: string;
  type?: string;
  accountId?: number;
  eventId?: number;
  supplierId?: number;
  from?: string;
  to?: string;
  cursor?: string;
  limit?: number;
}

export async function entries(tx: Tx, ctx: Ctx, f: EntryFilter) {
  const c = cursor(f.cursor);
  const limit = f.limit ?? PAGE + 1;
  const where = and([
    sql`e.tenant_id = ${ctx.tenantId}`,
    f.type ? sql`e.type = any(${f.type.split(",")}::text[])` : sql`true`,
    f.eventId ? sql`e.event_id = ${f.eventId}` : sql`true`,
    f.supplierId ? sql`e.supplier_id = ${f.supplierId}` : sql`true`,
    f.from ? sql`e.entry_date >= ${f.from}` : sql`true`,
    f.to ? sql`e.entry_date <= ${f.to}` : sql`true`,
    f.accountId ? sql`exists (select 1 from journal_lines l where l.tenant_id = e.tenant_id and l.entry_id = e.id and l.account_id = ${f.accountId})` : sql`true`,
    f.q ? sql`(e.number ilike ${like(f.q)} or e.narration ilike ${like(f.q)} or e.reference ilike ${like(f.q)} or e.payee ilike ${like(f.q)} or ev.booking_ref ilike ${like(f.q)})` : sql`true`,
    c ? sql`(e.entry_date, e.id) < (${c[0]}::date, ${c[1]}::bigint)` : sql`true`,
  ]);
  const rows = await tx.many<EntryListRow>(sql`
    select e.id, e.number, e.type, e.entry_date, e.amount, e.narration, e.reference, e.method, e.payee, e.event_id, ev.booking_ref, e.supplier_id, e.created_by_name, e.created_at,
      e.reversal_of, o.number as reversal_of_number, r.id as reversed_by, r.number as reversed_by_number,
      (select count(*) from attachments x where x.tenant_id = e.tenant_id and x.entry_id = e.id) as files
    from journal_entries e left join events ev on ev.tenant_id = e.tenant_id and ev.id = e.event_id
      left join journal_entries o on o.tenant_id = e.tenant_id and o.id = e.reversal_of
      left join journal_entries r on r.tenant_id = e.tenant_id and r.reversal_of = e.id
    where ${where} order by e.entry_date desc, e.id desc limit ${limit}`);
  return f.limit ? { rows, next: null } : page(rows, (r) => `${r.entry_date}_${r.id}`);
}

export async function entry(tx: Tx, ctx: Ctx, id: number) {
  const e = await tx.maybe<EntryListRow>(sql`
    select e.*, ev.booking_ref, ev.customer_name, s.name as supplier, o.number as reversal_of_number, r.id as reversed_by, r.number as reversed_by_number, p.label as period, p.status as period_status, p.start_date as period_start, p.end_date as period_end,
      (select count(*)::int from print_log pl where pl.tenant_id = e.tenant_id and pl.entry_id = e.id) as prints
    from journal_entries e join periods p on p.tenant_id = e.tenant_id and p.id = e.period_id left join events ev on ev.tenant_id = e.tenant_id and ev.id = e.event_id left join suppliers s on s.tenant_id = e.tenant_id and s.id = e.supplier_id
      left join journal_entries o on o.tenant_id = e.tenant_id and o.id = e.reversal_of left join journal_entries r on r.tenant_id = e.tenant_id and r.reversal_of = e.id
    where e.tenant_id = ${ctx.tenantId} and e.id = ${id}`);
  if (!e) throw notFound("This transaction");
  return {
    entry: e,
    lines: await tx.many(sql`
      select l.id, l.debit, l.credit, l.memo, l.bill_id, b.bill_no, a.id as account_id, a.code, a.name as account, a.category
      from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id left join bills b on b.tenant_id = l.tenant_id and b.id = l.bill_id
      where l.tenant_id = ${ctx.tenantId} and l.entry_id = ${id} order by l.line_no`),
    files: await tx.many(sql`select id, file_name, mime, size, created_by, created_at from attachments where tenant_id = ${ctx.tenantId} and entry_id = ${id} order by id`),
  };
}

// ---------- accounts, search, activity ----------

export async function accounts(tx: Tx, ctx: Ctx) {
  return tx.many(sql`
    select a.id, a.code, a.name, a.category, a.profile, a.system_key, a.status, a.description, coalesce(b.n, 0)::bigint as balance, coalesce(b.c, 0)::bigint as lines, coalesce(b.o, 0)::bigint as opening
    from accounts a left join (
      select l.account_id, sum(l.debit - l.credit) as n, count(*) as c, sum(l.debit - l.credit) filter (where e.type = 'opening') as o
      from journal_lines l join journal_entries e on e.tenant_id = l.tenant_id and e.id = l.entry_id where l.tenant_id = ${ctx.tenantId} group by l.account_id) b on b.account_id = a.id
    where a.tenant_id = ${ctx.tenantId} order by a.code`);
}

/** Every cash box, bank and wallet with what is in it */
export async function moneyAccounts(tx: Tx, ctx: Ctx) {
  return tx.many<{ id: number; code: string; name: string; profile: string; balance: number }>(sql`
    select a.id, a.code, a.name, a.profile, coalesce((select sum(l.debit - l.credit) from journal_lines l where l.tenant_id = a.tenant_id and l.account_id = a.id), 0)::bigint as balance
    from accounts a where a.tenant_id = ${ctx.tenantId} and a.profile in ('Cash', 'Bank / Wallet') and a.status = 'active' order by a.code`);
}

export async function search(tx: Tx, ctx: Ctx, q: string) {
  const p = like(q);
  const books = ctx.can("books.view");
  return {
    events: ctx.can("events.view") ? await tx.many(sql`select id, booking_ref, customer_name, event_type, event_date, status, hold_until from events where tenant_id = ${ctx.tenantId} and (customer_name ilike ${p} or booking_ref ilike ${p} or ${phoneLike(sql`customer_phone`, q)}) order by event_date desc limit 6`) : [],
    suppliers: books ? await tx.many(sql`select id, name, phone from suppliers where tenant_id = ${ctx.tenantId} and (name ilike ${p} or ${phoneLike(sql`phone`, q)}) order by name limit 5`) : [],
    bills: books ? await tx.many(sql`select b.id, b.bill_no, s.name as supplier, b.total from bills b join suppliers s on s.tenant_id = b.tenant_id and s.id = b.supplier_id where b.tenant_id = ${ctx.tenantId} and b.bill_no ilike ${p} order by b.id desc limit 5`) : [],
    entries: books ? await tx.many(sql`select id, number, narration, amount, entry_date, type from journal_entries where tenant_id = ${ctx.tenantId} and (number ilike ${p} or reference ilike ${p} or narration ilike ${p}) order by entry_date desc, id desc limit 6`) : [],
    accounts: books ? await tx.many(sql`select id, code, name from accounts where tenant_id = ${ctx.tenantId} and (name ilike ${p} or code like ${p}) order by code limit 5`) : [],
  };
}

export async function activity(tx: Tx, ctx: Ctx, f: { q: string; before?: number }) {
  const rows = await tx.many<{ id: number; at: string; user_name: string; role: string; action: string; summary: string; entity: string; entity_id: number | null }>(sql`
    select id, at, user_name, role, action, summary, entity, entity_id from audit_log where tenant_id = ${ctx.tenantId}
      and ${f.q ? sql`(user_name ilike ${like(f.q)} or action ilike ${like(f.q)} or summary ilike ${like(f.q)})` : sql`true`} and ${f.before ? sql`id < ${f.before}` : sql`true`} order by id desc limit ${PAGE + 1}`);
  return rows.length > PAGE ? { rows: rows.slice(0, PAGE), next: rows[PAGE - 1].id } : { rows, next: null };
}
