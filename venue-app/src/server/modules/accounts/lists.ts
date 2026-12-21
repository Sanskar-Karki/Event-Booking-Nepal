import { addDays } from "@/shared/dates";
import { and, empty, sql, type Ctx, type Tx } from "@/server/core/db";
import { notFound } from "@/server/core/errors";
import { todayFor } from "@/server/core/ledger";
import { cursor, like, page, PAGE } from "@/server/core/lists";
import { payables, receivables } from "./reports";

// ---------- suppliers and bills ----------

const billDue = sql`left join lateral (select coalesce(sum(l.credit - l.debit), 0)::bigint as due from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id and a.system_key = 'payable' where l.tenant_id = b.tenant_id and l.bill_id = b.id) d on true`;
const billCols = sql`b.id, b.supplier_id, s.name as supplier, b.bill_no, b.bill_date, b.due_date, b.net, b.vat, b.total, b.notes, b.is_opening, b.voided_at, b.created_by, d.due,
  (select string_agg(x.description, ', ' order by x.line_no) from bill_lines x where x.tenant_id = b.tenant_id and x.bill_id = b.id) as items`;
export interface BillRow {
  id: number;
  supplier_id: number;
  supplier: string;
  bill_no: string;
  bill_date: string;
  due_date: string;
  net: number;
  vat: number;
  total: number;
  notes: string;
  is_opening: boolean;
  voided_at: string | null;
  created_by: string;
  due: number;
  items: string;
}

export async function bills(tx: Tx, ctx: Ctx, f: { view: "open" | "all"; q: string; supplierId?: number; cursor?: string }) {
  const c = cursor(f.cursor);
  const where = and([
    sql`b.tenant_id = ${ctx.tenantId}`,
    f.view === "open" ? sql`d.due > 0` : sql`true`,
    f.supplierId ? sql`b.supplier_id = ${f.supplierId}` : sql`true`,
    f.q ? sql`(s.name ilike ${like(f.q)} or b.bill_no ilike ${like(f.q)} or exists (select 1 from bill_lines x where x.tenant_id = b.tenant_id and x.bill_id = b.id and x.description ilike ${like(f.q)}))` : sql`true`,
    c ? (f.view === "open" ? sql`(b.due_date, b.id) > (${c[0]}::date, ${c[1]}::bigint)` : sql`(b.bill_date, b.id) < (${c[0]}::date, ${c[1]}::bigint)`) : sql`true`,
  ]);
  const rows = await tx.many<BillRow>(sql`select ${billCols} from bills b join suppliers s on s.tenant_id = b.tenant_id and s.id = b.supplier_id ${billDue} where ${where}
    ${f.view === "open" ? sql`order by b.due_date, b.id` : sql`order by b.bill_date desc, b.id desc`} limit ${PAGE + 1}`);
  const today = todayFor(ctx);
  const totals = await tx.one<{ open: number; open_count: number; overdue: number; overdue_count: number; week: number; week_count: number }>(sql`
    select coalesce(sum(d.due), 0)::bigint as open, count(*) filter (where d.due > 0) as open_count,
      coalesce(sum(d.due) filter (where b.due_date < ${today}), 0)::bigint as overdue, count(*) filter (where d.due > 0 and b.due_date < ${today}) as overdue_count,
      coalesce(sum(d.due) filter (where b.due_date between ${today} and ${addDays(today, 7)}), 0)::bigint as week, count(*) filter (where d.due > 0 and b.due_date between ${today} and ${addDays(today, 7)}) as week_count
    from bills b ${billDue} where b.tenant_id = ${ctx.tenantId} ${f.supplierId ? sql`and b.supplier_id = ${f.supplierId}` : empty}`);
  return { ...page(rows, (r) => `${f.view === "open" ? r.due_date : r.bill_date}_${r.id}`), totals };
}

export async function bill(tx: Tx, ctx: Ctx, id: number) {
  const b = await tx.maybe<BillRow>(sql`select ${billCols} from bills b join suppliers s on s.tenant_id = b.tenant_id and s.id = b.supplier_id ${billDue} where b.tenant_id = ${ctx.tenantId} and b.id = ${id}`);
  if (!b) throw notFound("This bill");
  return {
    bill: b,
    lines: await tx.many(sql`select x.id, x.description, x.qty, x.unit, x.net, x.vat, x.vat_rate_bp, a.name as account from bill_lines x join accounts a on a.tenant_id = x.tenant_id and a.id = x.account_id where x.tenant_id = ${ctx.tenantId} and x.bill_id = ${id} order by x.line_no`),
    history: await tx.many(sql`select e.id, e.number, e.type, e.entry_date, e.method, e.reference, e.created_by_name, sum(l.credit - l.debit)::bigint as change,
        exists (select 1 from journal_entries r where r.tenant_id = e.tenant_id and r.reversal_of = e.id) as reversed
      from journal_lines l join journal_entries e on e.tenant_id = l.tenant_id and e.id = l.entry_id where l.tenant_id = ${ctx.tenantId} and l.bill_id = ${id} group by e.id order by e.entry_date, e.id`),
  };
}

export async function suppliers(tx: Tx, ctx: Ctx) {
  return tx.many<{ id: number; name: string; phone: string; pan: string; address: string; due: number; overdue: number; bills: number; billed: number; last_bill: string | null }>(sql`
    select s.id, s.name, s.phone, s.pan, s.address, coalesce(sum(d.due), 0)::bigint as due, coalesce(sum(d.due) filter (where b.due_date < ${todayFor(ctx)}), 0)::bigint as overdue,
      count(b.id) filter (where b.voided_at is null) as bills, coalesce(sum(b.total) filter (where b.voided_at is null), 0)::bigint as billed, max(b.bill_date) filter (where b.voided_at is null) as last_bill
    from suppliers s left join bills b on b.tenant_id = s.tenant_id and b.supplier_id = s.id ${billDue}
    where s.tenant_id = ${ctx.tenantId} group by s.id order by 6 desc, s.name`);
}

export async function supplier(tx: Tx, ctx: Ctx, id: number) {
  const s = (await suppliers(tx, ctx)).find((x) => x.id === id);
  if (!s) throw notFound("This supplier");
  const rows = await tx.many<{ entry_id: number; number: string; type: string; entry_date: string; narration: string; reference: string; change: number; running: number }>(sql`
    select e.id as entry_id, e.number, e.type, e.entry_date, e.narration, e.reference, sum(l.credit - l.debit)::bigint as change, (sum(sum(l.credit - l.debit)) over (order by e.entry_date, e.id))::bigint as running
    from journal_lines l join journal_entries e on e.tenant_id = l.tenant_id and e.id = l.entry_id join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id and a.system_key = 'payable'
    where l.tenant_id = ${ctx.tenantId} and l.supplier_id = ${id} group by e.id order by e.entry_date desc, e.id desc`);
  return { supplier: s, statement: rows };
}

// ---------- integrity ----------

/** Re-adds everything from scratch and compares the control accounts with the events and bills behind them */
export async function health(tx: Tx, ctx: Ctx) {
  const t = ctx.tenantId;
  const r = await tx.one<{ diff: number; unbalanced: number; payable: number; receivable: number; gaps: number; entries: number }>(sql`
    select (select coalesce(sum(debit - credit), 0)::bigint from journal_lines where tenant_id = ${t}) as diff,
      (select count(*) from (select entry_id from journal_lines where tenant_id = ${t} group by entry_id having sum(debit) <> sum(credit)) x) as unbalanced,
      (select coalesce(sum(l.credit - l.debit), 0)::bigint from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id where l.tenant_id = ${t} and a.system_key = 'payable') as payable,
      (select coalesce(sum(l.debit - l.credit), 0)::bigint from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id where l.tenant_id = ${t} and a.system_key = 'receivable') as receivable,
      (select count(*) from voucher_counters c where c.tenant_id = ${t} and c.series <> 'EVENT' and c.last_no <> (select count(*) from journal_entries e where e.tenant_id = c.tenant_id and e.number like c.series || '-' || substr(c.fiscal_year, 3, 2) || substr(c.fiscal_year, 6, 2) || '-%')) as gaps,
      (select count(*) from journal_entries where tenant_id = ${t}) as entries`);
  const bills = await payables(tx, ctx);
  const dues = await receivables(tx, ctx);
  const checks = [
    { title: "Total debits equal total credits", ok: r.diff === 0 },
    { title: "Every transaction balances on its own", ok: r.unbalanced === 0 },
    { title: "Supplier balance equals the unpaid bills", ok: r.payable === bills.total },
    { title: "Customer dues equal the unpaid events", ok: r.receivable === dues.total },
    { title: "Voucher numbers have no gaps", ok: r.gaps === 0 },
  ];
  return { ok: checks.every((c) => c.ok), entries: r.entries, checks };
}
