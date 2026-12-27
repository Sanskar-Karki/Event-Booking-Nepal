import type { EntryType, SystemKey } from "@/shared/types";
import { fiscalMonths, fiscalYearStart, todayNepal } from "@/shared/dates";
import { rs, taxOn } from "@/shared/money";
import { sql, type Ctx, type Tx } from "./db";
import { AppError } from "./errors";

export interface LineIn {
  account: number;
  debit?: number;
  credit?: number;
  eventId?: number | null;
  billId?: number | null;
  supplierId?: number | null;
  memo?: string;
}
export interface EntryIn {
  type: EntryType;
  date: string;
  narration: string;
  reference?: string;
  /** The VAT bill number from the venue's own bill book, kept with the entry */
  billBookNo?: string;
  method?: string;
  payee?: string;
  eventId?: number | null;
  supplierId?: number | null;
  reversalOf?: number;
  sourceKey?: string;
  lines: LineIn[];
}
export interface Posted {
  id: number;
  number: string;
}

/**
 * The only place in the app that writes to the ledger. The database numbers the voucher, finds the month,
 * and refuses anything unbalanced, dated into a closed month, or that over-pays a bill or a customer.
 */
export async function post(tx: Tx, ctx: Ctx, e: EntryIn): Promise<Posted> {
  const lines = e.lines.filter((l) => (l.debit ?? 0) !== 0 || (l.credit ?? 0) !== 0);
  const debit = lines.reduce((a, l) => a + (l.debit ?? 0), 0);
  const credit = lines.reduce((a, l) => a + (l.credit ?? 0), 0);
  if (debit !== credit || lines.length < 2) throw new AppError("UNBALANCED", "Debits and credits must be equal.");
  await ensurePeriod(tx, ctx, e.date);
  const entry = await tx.one<Posted>(sql`
    insert into journal_entries (tenant_id, number, type, entry_date, period_id, amount, narration, reference, bill_book_no, method, payee, event_id, supplier_id, reversal_of, source_key, created_by, created_by_name, created_at)
    values (${ctx.tenantId}, '', ${e.type}, ${e.date}, 0, ${debit}, ${e.narration}, ${e.reference ?? ""}, ${e.billBookNo ?? ""}, ${e.method ?? ""}, ${e.payee ?? ""}, ${e.eventId ?? null}, ${e.supplierId ?? null},
      ${e.reversalOf ?? null}, ${e.sourceKey ?? null}, ${ctx.userId}, ${ctx.userName}, coalesce(${ctx.clock ?? null}::timestamptz, now()))
    returning id, number`);
  const col = <K extends keyof LineIn>(k: K) => lines.map((l) => l[k] ?? null);
  await tx.run(sql`
    insert into journal_lines (tenant_id, entry_id, line_no, entry_date, account_id, debit, credit, event_id, supplier_id, bill_id, memo)
    select ${ctx.tenantId}, ${entry.id}, n, ${e.date}, a, coalesce(d, 0), coalesce(c, 0), coalesce(ev, ${e.eventId ?? null}), s, b, coalesce(m, '')
    from unnest(${col("account")}::bigint[], ${col("debit")}::bigint[], ${col("credit")}::bigint[], ${col("eventId")}::bigint[], ${col("supplierId")}::bigint[], ${col("billId")}::bigint[], ${col("memo")}::text[])
      with ordinality as t (a, d, c, ev, s, b, m, n)`);
  return entry;
}

/** Creates the twelve BS months of a fiscal year the first time something is dated into it */
export async function ensurePeriod(tx: Tx, ctx: Ctx, date: string): Promise<void> {
  if (await tx.maybe(sql`select 1 from periods where tenant_id = ${ctx.tenantId} and ${date}::date between start_date and end_date`)) return;
  const t = await tx.one<{ opened: string }>(sql`select books_open_date as opened from tenants where id = ${ctx.tenantId}`);
  const year = fiscalYearStart(date);
  if (year < fiscalYearStart(t.opened) || year > fiscalYearStart(todayNepal())) return; // the database explains why
  for (const m of fiscalMonths(year)) {
    if (m.end < t.opened) continue;
    await tx.run(sql`insert into periods (tenant_id, key, label, fiscal_year, start_date, end_date) values (${ctx.tenantId}, ${m.key}, ${m.label}, ${m.fiscalYear}, ${m.start}, ${m.end}) on conflict do nothing`);
  }
}

// ---------- accounts ----------

export interface AccountRow {
  id: number;
  code: string;
  name: string;
  category: "Asset" | "Liability" | "Income" | "Expense";
  profile: string;
  system_key: SystemKey | null;
  status: "active" | "inactive";
}

/** Accounts used by automatic postings, by role rather than by name, so they can be renamed freely */
export async function systemAccounts(tx: Tx, ctx: Ctx): Promise<Record<SystemKey, number>> {
  const rows = await tx.many<{ system_key: SystemKey; id: number }>(sql`select system_key, id from accounts where tenant_id = ${ctx.tenantId} and system_key is not null`);
  return Object.fromEntries(rows.map((r) => [r.system_key, r.id])) as Record<SystemKey, number>;
}

export async function getAccount(tx: Tx, ctx: Ctx, id: number): Promise<AccountRow> {
  const a = await tx.maybe<AccountRow>(sql`select id, code, name, category, profile, system_key, status from accounts where tenant_id = ${ctx.tenantId} and id = ${id}`);
  if (!a) throw new AppError("NO_ACCOUNT", "Choose an account.");
  return a;
}

/** Cash, bank or wallet: the only accounts money can be paid from or into */
export async function moneyAccount(tx: Tx, ctx: Ctx, id: number): Promise<AccountRow> {
  const a = await getAccount(tx, ctx, id);
  if (a.profile !== "Cash" && a.profile !== "Bank / Wallet") throw new AppError("NOT_MONEY", `${a.name} is not a cash, bank or wallet account.`);
  return a;
}

/** Suppliers round VAT in their own way, so the printed amount is accepted when it is within a rupee of the rate */
export function lineVat(l: { net: number; vatRateBp: number; vat?: number; description: string }): number {
  const exact = taxOn(l.net, l.vatRateBp);
  if (l.vat === undefined) return exact;
  if (Math.abs(l.vat - exact) > 100) throw new AppError("VAT_MISMATCH", `VAT on “${l.description}” should be about ${rs(exact)}, not ${rs(l.vat)}. Check the amount or the rate.`);
  return l.vat;
}

// ---------- activity log ----------

export async function audit(tx: Tx, ctx: Ctx, action: string, summary: string, entity = "", entityId: number | null = null, detail: unknown = null) {
  await tx.run(sql`insert into audit_log (tenant_id, user_id, user_name, role, action, summary, entity, entity_id, detail, at)
    values (${ctx.tenantId}, ${ctx.userId}, ${ctx.userName}, ${ctx.role}, ${action}, ${summary}, ${entity}, ${entityId}, ${detail === null ? null : JSON.stringify(detail)}, coalesce(${ctx.clock ?? null}::timestamptz, now()))`);
}

export const todayFor = (ctx: Ctx) => ctx.clock?.slice(0, 10) ?? todayNepal();
/** Makes sure the BS month for today exists, so the first save of the day can post */
export const ensureToday = (tx: Tx, ctx: Ctx) => ensurePeriod(tx, ctx, todayFor(ctx));
