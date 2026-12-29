import { PROFILE_CATEGORY, debitNormal, type AccountCategory, type AccountProfile, type SystemKey } from "@/shared/types";
import { formatBS } from "@/shared/dates";
import { rs } from "@/shared/money";
import type * as S from "@/shared/schemas";
import { sql, type Ctx, type Tx } from "./db";
import { AppError, notFound } from "./errors";
import { audit, ensurePeriod, ensureToday, post, systemAccounts, todayFor, type LineIn, type Posted } from "./ledger";

type Row = [code: string, name: string, profile: AccountProfile, key: SystemKey | null, description: string];

/** What a new venue starts with. Everything can be renamed; more can be added. */
export const DEFAULT_CHART: Row[] = [
  ["1001", "Main Cash", "Cash", "cash", "Physical money at the counter"],
  ["1002", "Petty Cash", "Cash", null, "Small cash box for daily buying"],
  ["1101", "Bank Account", "Bank / Wallet", "bank", "Business current account"],
  ["1102", "eSewa Wallet", "Bank / Wallet", null, "Business eSewa merchant wallet"],
  ["1103", "Khalti Wallet", "Bank / Wallet", null, "Business Khalti merchant wallet"],
  ["1201", "Customer Receivable", "Customer Receivable", "receivable", "Unpaid balance of completed events"],
  ["1301", "Kitchen Stock", "Inventory / Purchases", "stock", "Food and store stock, when purchases are tracked as stock"],
  ["1401", "VAT Receivable", "Tax Receivable", "vat_input", "VAT paid on supplier bills, set off against VAT collected"],
  ["1501", "Furniture & Equipment", "Other Asset", null, "Things that last for years: chairs, generator, kitchen equipment"],
  ["2001", "Customer Advances", "Customer Advance", "advances", "Money taken before an event is completed. Owed back until then, so not income"],
  ["2101", "Supplier Bills Payable", "Supplier Payable", "payable", "Supplier bills entered but not yet paid"],
  ["2201", "VAT Payable", "Tax Payable", "vat_output", "VAT collected on completed events"],
  ["2202", "TDS Payable", "Tax Payable", "tds", "Tax withheld from suppliers, to be paid to the tax office"],
  ["2301", "Loans", "Other Liability", null, "Bank or family loans to the business"],
  ["3001", "Owner's Capital", "Owner's Equity", "capital", "Owner's investment and opening balances"],
  ["3002", "Owner's Drawings", "Owner's Equity", null, "Money the owner takes out for personal use"],
  ["4001", "Hall Rental Income", "Event Income", "income_hall", "Hall rental part of completed events"],
  ["4002", "Catering Income", "Event Income", "income_catering", "Food part of completed events"],
  ["4003", "Service Income", "Event Income", "income_service", "DJ, decoration, photography and other services"],
  ["4101", "Event Income Reversals", "Event Income", "income_reversal", "Credit notes given after an event. Reduces income"],
  ["4901", "Other Income", "Other Income", "other_income", "Interest, scrap sales, cash found over"],
  ["4902", "Cancellation Income", "Other Income", "cancellation", "Advances kept when a customer cancels"],
  ["5001", "Food & Ingredients", "Credit Purchase Expense", null, "Rice, dal, oil, vegetables, meat, dairy"],
  ["5002", "Beverages", "Credit Purchase Expense", null, "Soft drinks, water, juices"],
  ["5003", "LPG & Fuel", "Credit Purchase Expense", null, "Gas cylinders, generator diesel"],
  ["5101", "Electricity & Water", "Operating Expense", null, "NEA bill, water tanker, KUKL"],
  ["5102", "Cleaning Supplies", "Operating Expense", null, "Detergent, phenyl, garbage bags"],
  ["5103", "Daily Supplies", "Operating Expense", null, "Small daily buying paid in cash"],
  ["5104", "Repairs & Maintenance", "Operating Expense", null, "Plumber, electrician, small fixes"],
  ["5105", "Daily Wages", "Operating Expense", null, "Waiters and helpers paid per event"],
  ["5106", "Transport & Fuel", "Operating Expense", null, "Delivery van fuel, taxi"],
  ["5107", "Bank & Wallet Charges", "Operating Expense", "bank_charges", "Transfer fees, wallet settlement fees"],
  ["5108", "Salaries", "Operating Expense", null, "Monthly staff salaries"],
  ["5109", "Rent", "Operating Expense", null, "Land or building rent"],
  ["5110", "Decoration & Services", "Operating Expense", null, "Flowers, decorators, DJ, photographers hired for an event"],
  ["5901", "Other Expense", "Other Expense", "other_expense", "Anything that fits nowhere else; cash found short"],
  ["5902", "Bad Debts", "Other Expense", "bad_debts", "Customer dues that will never be collected"],
];

export async function createChart(tx: Tx, tenantId: number, names: Partial<Record<SystemKey, string>> = {}) {
  for (const [code, name, profile, key, description] of DEFAULT_CHART)
    await tx.run(sql`insert into accounts (tenant_id, code, name, category, profile, system_key, description) values (${tenantId}, ${code}, ${(key && names[key]) ?? name}, ${PROFILE_CATEGORY[profile]}, ${profile}, ${key}, ${description})`);
  // Starting list only. The venue's accountant confirms or changes these in Settings.
  for (const [kind, name, bp, def] of [["vat", "VAT 13%", 1300, true], ["vat", "VAT 5%", 500, false], ["vat", "No VAT", 0, false]] as const)
    await tx.run(sql`insert into tax_rates (tenant_id, kind, name, rate_bp, is_default) values (${tenantId}, ${kind}, ${name}, ${bp}, ${def})`);
}

export async function saveAccount(tx: Tx, ctx: Ctx, v: S.In<typeof S.account> & { status?: "active" | "inactive" }, id?: number): Promise<{ id: number }> {
  const category = PROFILE_CATEGORY[v.profile];
  if (id) {
    const a = await tx.maybe<{ name: string; status: string }>(sql`select name, status from accounts where tenant_id = ${ctx.tenantId} and id = ${id} for update`);
    if (!a) throw notFound("This account");
    if (v.status === "inactive" && a.status === "active") {
      const b = await tx.one<{ b: number }>(sql`select coalesce(sum(debit - credit), 0)::bigint as b from journal_lines where tenant_id = ${ctx.tenantId} and account_id = ${id}`);
      if (b.b !== 0 && (category === "Asset" || category === "Liability")) throw new AppError("HAS_BALANCE", `${a.name} still holds ${rs(Math.abs(b.b))}. Move the balance to another account first.`, 409);
    }
    await tx.run(sql`update accounts set code = ${v.code}, name = ${v.name}, profile = ${v.profile}, category = ${category}, description = ${v.description}, status = ${v.status ?? "active"} where tenant_id = ${ctx.tenantId} and id = ${id}`);
    await audit(tx, ctx, "Changed account", a.name === v.name ? v.name : `${a.name} → ${v.name}`, "account", id);
    return { id };
  }
  const singles: AccountProfile[] = ["Customer Receivable", "Customer Advance", "Supplier Payable"];
  if (singles.includes(v.profile)) throw new AppError("CONTROL_ACCOUNT", `There is one ${v.profile} account, and it is kept up to date automatically.`);
  const a = await tx.one<{ id: number }>(sql`insert into accounts (tenant_id, code, name, category, profile, description) values (${ctx.tenantId}, ${v.code}, ${v.name}, ${category}, ${v.profile}, ${v.description}) returning id`);
  await audit(tx, ctx, "Added account", `${v.name} (${v.profile})`, "account", a.id);
  return a;
}

/** Moves the first day of the books. Possible until the first entry; the database refuses it afterwards. */
export async function setBooksOpen(tx: Tx, ctx: Ctx, day: string): Promise<{ ok: true }> {
  if (day > todayFor(ctx)) throw new AppError("FUTURE_DATE", "The books cannot start in the future.", 422, { fields: { date: "The books cannot start in the future" } });
  if (await tx.maybe(sql`select 1 from journal_entries where tenant_id = ${ctx.tenantId} limit 1`)) throw new AppError("BOOKS_STARTED", "The first day can no longer change, because the books already have entries.", 409);
  await tx.run(sql`select app.set_books_open(${day})`);
  await ensurePeriod(tx, ctx, day);
  await ensureToday(tx, ctx);
  await audit(tx, ctx, "Changed the first day of the books", formatBS(day), "venue", ctx.tenantId);
  return { ok: true };
}

/**
 * Sets what each account held on the day the books opened. Can be corrected until the first month is closed:
 * only the difference is posted, so every change stays visible.
 */
export async function setOpening(tx: Tx, ctx: Ctx, v: S.In<typeof S.opening>): Promise<Posted | { id: null; number: null }> {
  await tx.run(sql`select 1 from tenants where id = ${ctx.tenantId} for update`);
  const acc = await systemAccounts(tx, ctx);
  const { d } = await tx.one<{ d: string }>(sql`select books_open_date as d from tenants where id = ${ctx.tenantId}`);
  const now = new Map(
    (await tx.many<{ account_id: number; b: number }>(sql`select l.account_id, sum(l.debit - l.credit)::bigint as b from journal_lines l join journal_entries e on e.tenant_id = l.tenant_id and e.id = l.entry_id
      where l.tenant_id = ${ctx.tenantId} and e.type = 'opening' group by l.account_id`)).map((r) => [r.account_id, r.b]),
  );
  const cats = new Map((await tx.many<{ id: number; category: AccountCategory }>(sql`select id, category from accounts where tenant_id = ${ctx.tenantId}`)).map((a) => [a.id, a.category]));
  const lines: LineIn[] = [];
  let net = 0;
  for (const b of v.balances) {
    const cat = cats.get(b.accountId);
    if (!cat) throw notFound("An account");
    if ([acc.receivable, acc.advances, acc.payable].includes(b.accountId)) throw new AppError("CONTROL_ACCOUNT", "Enter unpaid supplier bills and customer advances one by one, so each can be settled later.");
    if (b.accountId === acc.capital) continue; // always the balancing figure
    if (cat === "Income" || cat === "Expense") throw new AppError("OPENING_PL", "Opening balances are only for what you own and owe. Income and expense start at zero.");
    const delta = (debitNormal(cat) ? b.amount : -b.amount) - (now.get(b.accountId) ?? 0);
    if (!delta) continue;
    lines.push(delta > 0 ? { account: b.accountId, debit: delta } : { account: b.accountId, credit: -delta });
    net += delta;
  }
  if (!lines.length) return { id: null, number: null };
  if (net) lines.push(net > 0 ? { account: acc.capital, credit: net } : { account: acc.capital, debit: -net });
  const first = !now.size;
  const p = await post(tx, ctx, { type: "opening", date: d, reference: "Opening", narration: first ? "Opening balances when the books were started" : "Correction to opening balances", lines });
  await audit(tx, ctx, first ? "Set opening balances" : "Changed opening balances", `${lines.length} accounts`, "entry", p.id);
  return p;
}
