import { addDays, bsToISO, fiscalYearLabel, fiscalYearStart } from "@/shared/dates";
import type { AccountCategory, AccountProfile } from "@/shared/types";
import { sql, type Ctx, type Tx } from "@/server/core/db";
import { notFound } from "@/server/core/errors";
import { getAccount, todayFor } from "@/server/core/ledger";
import { cursor } from "@/server/core/lists";

// Every number here is added up from posted ledger lines at the moment of asking. Nothing is cached, so a report can never be stale.

interface Acc {
  id: number;
  code: string;
  name: string;
  category: AccountCategory;
  profile: AccountProfile;
}
type Row = Acc & { amount: number; previous: number };

// ---------- profit & loss ----------

/** Signed so income and expense are both positive when normal */
const plRows = (tx: Tx, ctx: Ctx, from: string, to: string, pFrom: string, pTo: string) =>
  tx.many<Row>(sql`
    select a.id, a.code, a.name, a.category, a.profile,
      coalesce(sum(case when a.category = 'Income' then l.credit - l.debit else l.debit - l.credit end) filter (where l.entry_date between ${from} and ${to}), 0)::bigint as amount,
      coalesce(sum(case when a.category = 'Income' then l.credit - l.debit else l.debit - l.credit end) filter (where l.entry_date between ${pFrom} and ${pTo}), 0)::bigint as previous
    from accounts a join journal_lines l on l.tenant_id = a.tenant_id and l.account_id = a.id
    where a.tenant_id = ${ctx.tenantId} and a.category in ('Income', 'Expense') and (l.entry_date between ${from} and ${to} or l.entry_date between ${pFrom} and ${pTo})
    group by a.id order by a.code`);

export const PL_GROUPS: { key: string; label: string; category: "Income" | "Expense"; profile: AccountProfile }[] = [
  { key: "event", label: "Event income", category: "Income", profile: "Event Income" },
  { key: "other_income", label: "Other income", category: "Income", profile: "Other Income" },
  { key: "purchase", label: "Food, drinks & fuel", category: "Expense", profile: "Credit Purchase Expense" },
  { key: "operating", label: "Running costs", category: "Expense", profile: "Operating Expense" },
  { key: "other_expense", label: "Other expenses", category: "Expense", profile: "Other Expense" },
];

export async function profitLoss(tx: Tx, ctx: Ctx, from: string, to: string, compareFrom: string, compareTo: string) {
  const rows = await plRows(tx, ctx, from, to, compareFrom, compareTo);
  const sum = (rs: Row[], k: "amount" | "previous") => rs.reduce((a, r) => a + r[k], 0);
  const groups = PL_GROUPS.map((g) => {
    const accounts = rows.filter((r) => r.profile === g.profile && (r.amount || r.previous));
    return { key: g.key, label: g.label, category: g.category, accounts, amount: sum(accounts, "amount"), previous: sum(accounts, "previous") };
  });
  const total = (c: "Income" | "Expense", k: "amount" | "previous") => sum(rows.filter((r) => r.category === c), k);
  const income = total("Income", "amount");
  const expense = total("Expense", "amount");
  const pIncome = total("Income", "previous");
  const pExpense = total("Expense", "previous");
  return { from, to, compareFrom, compareTo, groups, income, expense, net: income - expense, previous: { income: pIncome, expense: pExpense, net: pIncome - pExpense } };
}

// ---------- balance sheet & trial balance ----------

const balancesAt = (tx: Tx, ctx: Ctx, asOf: string) =>
  tx.many<Acc & { debit: number; credit: number }>(sql`
    select a.id, a.code, a.name, a.category, a.profile, coalesce(sum(l.debit), 0)::bigint as debit, coalesce(sum(l.credit), 0)::bigint as credit
    from accounts a join journal_lines l on l.tenant_id = a.tenant_id and l.account_id = a.id
    where a.tenant_id = ${ctx.tenantId} and l.entry_date <= ${asOf} group by a.id order by a.code`);

export async function trialBalance(tx: Tx, ctx: Ctx, asOf: string) {
  const rows = (await balancesAt(tx, ctx, asOf))
    .map((r) => ({ ...r, debit: Math.max(0, r.debit - r.credit), credit: Math.max(0, r.credit - r.debit) }))
    .filter((r) => r.debit || r.credit);
  return { asOf, rows, debit: rows.reduce((a, r) => a + r.debit, 0), credit: rows.reduce((a, r) => a + r.credit, 0) };
}

/** Profit from earlier fiscal years and this one is worked out from the dates, so there is no year-end entry to forget */
export async function balanceSheet(tx: Tx, ctx: Ctx, asOf: string) {
  const rows = await balancesAt(tx, ctx, asOf);
  const fy = fiscalYearStart(asOf);
  const fyStart = bsToISO(fy, 4, 1);
  const p = await tx.one<{ this_year: number; before: number }>(sql`
    select coalesce(sum(l.credit - l.debit) filter (where l.entry_date >= ${fyStart}), 0)::bigint as this_year, coalesce(sum(l.credit - l.debit) filter (where l.entry_date < ${fyStart}), 0)::bigint as before
    from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id
    where l.tenant_id = ${ctx.tenantId} and a.category in ('Income', 'Expense') and l.entry_date <= ${asOf}`);
  const group = (label: string, profiles: AccountProfile[], sign: 1 | -1) => {
    const accounts = rows.filter((r) => profiles.includes(r.profile)).map((r) => ({ id: r.id as number | null, code: r.code, name: r.name, amount: sign * (r.debit - r.credit) })).filter((r) => r.amount);
    return { label, accounts, amount: accounts.reduce((a, r) => a + r.amount, 0) };
  };
  const assets = [
    group("Cash, bank and wallets", ["Cash", "Bank / Wallet"], 1),
    group("Owed by customers", ["Customer Receivable"], 1),
    group("Stock", ["Inventory / Purchases"], 1),
    group("Tax and other assets", ["Tax Receivable", "Other Asset"], 1),
  ];
  const liabilities = [
    group("Customer advances", ["Customer Advance"], -1),
    group("Owed to suppliers", ["Supplier Payable"], -1),
    group("Tax to pay", ["Tax Payable"], -1),
    group("Loans and other", ["Other Liability"], -1),
  ];
  const equity = group("Owner's equity", ["Owner's Equity"], -1);
  if (p.before) equity.accounts.push({ id: null, code: "", name: "Profit kept from earlier years", amount: p.before });
  equity.accounts.push({ id: null, code: "", name: `Profit so far in ${fiscalYearLabel(fy)}`, amount: p.this_year });
  equity.amount += p.before + p.this_year;
  const sum = (g: { amount: number }[]) => g.reduce((a, x) => a + x.amount, 0);
  return { asOf, assets, liabilities, equity: [equity], totalAssets: sum(assets), totalLiabilities: sum(liabilities), totalEquity: equity.amount };
}

// ---------- cash flow ----------

export async function cashFlow(tx: Tx, ctx: Ctx, from: string, to: string) {
  const before = await tx.one<{ b: number }>(sql`select coalesce(sum(l.debit - l.credit), 0)::bigint as b from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id
    where l.tenant_id = ${ctx.tenantId} and a.profile in ('Cash', 'Bank / Wallet') and (l.entry_date < ${from} or exists (select 1 from journal_entries e where e.tenant_id = l.tenant_id and e.id = l.entry_id and e.type = 'opening' and e.entry_date between ${from} and ${to}))`);
  // a reversal is reported against what it reverses, so a corrected mistake nets to nothing
  const rows = await tx.many<{ type: string; amount: number; n: number }>(sql`
    select coalesce(o.type, e.type) as type, sum(l.debit - l.credit)::bigint as amount, count(distinct e.id) as n
    from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id join journal_entries e on e.tenant_id = l.tenant_id and e.id = l.entry_id
      left join journal_entries o on o.tenant_id = e.tenant_id and o.id = e.reversal_of
    where l.tenant_id = ${ctx.tenantId} and a.profile in ('Cash', 'Bank / Wallet') and l.entry_date between ${from} and ${to} and e.type <> 'opening'
    group by 1 having sum(l.debit - l.credit) <> 0 order by 2 desc`);
  const net = rows.reduce((a, r) => a + r.amount, 0);
  return { from, to, opening: before.b, rows, net, closing: before.b + net };
}

// ---------- account ledger ----------

export async function ledger(tx: Tx, ctx: Ctx, accountId: number, from: string, to: string) {
  const account = await getAccount(tx, ctx, accountId);
  const sign = account.category === "Asset" || account.category === "Expense" ? 1 : -1;
  const o = await tx.one<{ b: number }>(sql`select coalesce(sum(debit - credit), 0)::bigint as b from journal_lines where tenant_id = ${ctx.tenantId} and account_id = ${accountId} and entry_date < ${from}`);
  const rows = await tx.many<{ entry_id: number; number: string; type: string; entry_date: string; narration: string; payee: string; reference: string; debit: number; credit: number; running: number; memo: string }>(sql`
    select e.id as entry_id, e.number, e.type, e.entry_date, e.narration, e.payee, e.reference, l.debit, l.credit, l.memo,
      (sum(l.debit - l.credit) over (order by l.entry_date, l.entry_id, l.line_no))::bigint as running
    from journal_lines l join journal_entries e on e.tenant_id = l.tenant_id and e.id = l.entry_id
    where l.tenant_id = ${ctx.tenantId} and l.account_id = ${accountId} and l.entry_date between ${from} and ${to}
    order by l.entry_date, l.entry_id, l.line_no limit 5000`);
  const list = rows.map((r) => ({ ...r, balance: sign * (o.b + r.running) }));
  return { account, from, to, opening: sign * o.b, rows: list, debit: rows.reduce((a, r) => a + r.debit, 0), credit: rows.reduce((a, r) => a + r.credit, 0), closing: list.at(-1)?.balance ?? sign * o.b };
}

// ---------- who owes whom ----------

const bucket = (days: number) => (days <= 0 ? 0 : days <= 30 ? 1 : days <= 60 ? 2 : days <= 90 ? 3 : 4);
export const BUCKETS = ["Not due", "1–30 days", "31–60 days", "61–90 days", "Over 90 days"];

export async function receivables(tx: Tx, ctx: Ctx) {
  const today = todayFor(ctx);
  const rows = await tx.many<{ id: number; booking_ref: string; customer_name: string; customer_phone: string; event_type: string; event_date: string; due: number; days: number }>(sql`
    select e.id, e.booking_ref, e.customer_name, e.customer_phone, e.event_type, e.event_date, sum(l.debit - l.credit)::bigint as due, (${today}::date - e.event_date) as days
    from events e join journal_lines l on l.tenant_id = e.tenant_id and l.event_id = e.id join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id and a.system_key = 'receivable'
    where e.tenant_id = ${ctx.tenantId} group by e.id having sum(l.debit - l.credit) > 0 order by e.event_date`);
  return age(rows);
}
export async function payables(tx: Tx, ctx: Ctx) {
  const today = todayFor(ctx);
  const rows = await tx.many<{ id: number; bill_no: string; supplier_id: number; supplier: string; bill_date: string; due_date: string; due: number; days: number }>(sql`
    select b.id, b.bill_no, b.supplier_id, s.name as supplier, b.bill_date, b.due_date, sum(l.credit - l.debit)::bigint as due, (${today}::date - b.due_date) as days
    from bills b join suppliers s on s.tenant_id = b.tenant_id and s.id = b.supplier_id join journal_lines l on l.tenant_id = b.tenant_id and l.bill_id = b.id join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id and a.system_key = 'payable'
    where b.tenant_id = ${ctx.tenantId} group by b.id, s.name having sum(l.credit - l.debit) > 0 order by b.due_date`);
  return age(rows);
}
function age<T extends { due: number; days: number }>(rows: T[]) {
  const totals = BUCKETS.map(() => 0);
  const list = rows.map((r) => {
    const b = bucket(r.days);
    totals[b] += r.due;
    return { ...r, bucket: b };
  });
  return { rows: list, buckets: BUCKETS.map((label, i) => ({ label, amount: totals[i] })), total: totals.reduce((a, b) => a + b, 0) };
}

// ---------- VAT ----------

export async function vat(tx: Tx, ctx: Ctx, from: string, to: string) {
  // bill_book_no: the VAT bill from the venue's own bill book. Given at completion, or else on the latest receipt
  const sales = await tx.many<{ id: number; kind: string; number: string; doc_date: string; buyer_name: string; buyer_pan: string; taxable: number; vat: number; total: number; entry_id: number; event_id: number; bill_book_no: string }>(sql`
    select d.id, d.kind, d.number, d.doc_date, d.buyer_name, d.buyer_pan, d.taxable, d.vat, d.total, d.entry_id, d.event_id,
      coalesce(nullif(d.bill_book_no, ''), case when d.kind = 'invoice' and exists (select 1 from journal_entries ie where ie.tenant_id = d.tenant_id and ie.id = d.entry_id and ie.type = 'event_income') then (
        select j.bill_book_no from journal_entries j where j.tenant_id = d.tenant_id and j.event_id = d.event_id and j.type = 'collection' and j.bill_book_no <> ''
          and not exists (select 1 from journal_entries r where r.tenant_id = j.tenant_id and r.reversal_of = j.id) order by j.id desc limit 1) end, '') as bill_book_no
    from sales_documents d where d.tenant_id = ${ctx.tenantId} and d.doc_date between ${from} and ${to} order by d.doc_date, d.id`);
  const purchases = await tx.many<{ entry_id: number; number: string; type: string; entry_date: string; payee: string; pan: string; reference: string; value: number; vat: number }>(sql`
    select e.id as entry_id, e.number, e.type, e.entry_date, e.payee, coalesce(s.pan, '') as pan, e.reference,
      sum(case when a.category = 'Expense' or a.profile in ('Inventory / Purchases', 'Other Asset') then l.debit - l.credit else 0 end)::bigint as value,
      sum(case when a.system_key = 'vat_input' then l.debit - l.credit else 0 end)::bigint as vat
    from journal_entries e join journal_lines l on l.tenant_id = e.tenant_id and l.entry_id = e.id join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id
      left join suppliers s on s.tenant_id = e.tenant_id and s.id = e.supplier_id
    where e.tenant_id = ${ctx.tenantId} and e.entry_date between ${from} and ${to} and e.type in ('bill', 'expense', 'reversal')
    group by e.id, s.pan having sum(case when a.system_key = 'vat_input' then l.debit - l.credit else 0 end) <> 0 order by e.entry_date, e.id`);
  const sign = (k: string) => (k === "invoice" ? 1 : -1);
  const output = sales.reduce((a, s) => a + sign(s.kind) * s.vat, 0);
  const input = purchases.reduce((a, p) => a + p.vat, 0);
  const bal = await tx.one<{ output: number; input: number; tds: number }>(sql`
    select coalesce(sum(l.credit - l.debit) filter (where a.system_key = 'vat_output'), 0)::bigint as output, coalesce(sum(l.debit - l.credit) filter (where a.system_key = 'vat_input'), 0)::bigint as input,
      coalesce(sum(l.credit - l.debit) filter (where a.system_key = 'tds'), 0)::bigint as tds
    from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id where l.tenant_id = ${ctx.tenantId}`);
  return { from, to, sales, purchases, output, input, net: output - input, taxableSales: sales.reduce((a, s) => a + sign(s.kind) * s.taxable, 0), purchaseValue: purchases.reduce((a, p) => a + p.value, 0), unpaid: bal };
}

// ---------- the desk: cash check by staff, profit per event ----------

/**
 * Money each person took on one day, by the account it went into, to count the drawer against.
 * Customer payments only; a payment that was later reversed is left out.
 */
export async function takings(tx: Tx, ctx: Ctx, date: string) {
  const rows = await tx.many<{ staff: string; account_id: number; account: string; profile: string; amount: number; receipts: number }>(sql`
    select j.created_by_name as staff, a.id as account_id, a.name as account, a.profile, sum(l.debit)::bigint as amount, count(distinct j.id)::int as receipts
    from journal_entries j join journal_lines l on l.tenant_id = j.tenant_id and l.entry_id = j.id join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id
    where j.tenant_id = ${ctx.tenantId} and j.type = 'collection' and j.entry_date = ${date} and l.debit > 0 and a.profile in ('Cash', 'Bank / Wallet')
      and not exists (select 1 from journal_entries r where r.tenant_id = j.tenant_id and r.reversal_of = j.id)
    group by j.created_by_name, a.id order by a.profile = 'Cash' desc, a.code`);
  const accounts = [...new Map(rows.map((r) => [r.account_id, { id: r.account_id, name: r.account, profile: r.profile }])).values()];
  const staff = [...new Set(rows.map((r) => r.staff))].sort().map((name) => {
    const mine = rows.filter((r) => r.staff === name);
    return {
      name,
      byAccount: Object.fromEntries(mine.map((r) => [r.account_id, r.amount])) as Record<number, number>,
      cash: mine.filter((r) => r.profile === "Cash").reduce((a, r) => a + r.amount, 0),
      total: mine.reduce((a, r) => a + r.amount, 0),
    };
  });
  const receipts = await tx.one<{ n: number }>(sql`select count(*)::int as n from journal_entries j where j.tenant_id = ${ctx.tenantId} and j.type = 'collection' and j.entry_date = ${date} and exists (select 1 from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id where l.tenant_id = j.tenant_id and l.entry_id = j.id and l.debit > 0 and a.profile in ('Cash', 'Bank / Wallet')) and not exists (select 1 from journal_entries r where r.tenant_id = j.tenant_id and r.reversal_of = j.id)`);
  return { date, accounts, staff, receipts: receipts.n, cash: staff.reduce((a, s) => a + s.cash, 0), total: staff.reduce((a, s) => a + s.total, 0) };
}

/**
 * What each completed event really earned: its income without VAT, after extra charges and credit notes,
 * less the bills and expenses entered for it (stock bought for it too, where kitchen stock is tracked), and any due written off.
 */
export async function eventProfit(tx: Tx, ctx: Ctx, from: string, to: string) {
  const rows = await tx.many<{ id: number; booking_ref: string; customer_name: string; event_type: string; event_date: string; hall: string; guests: number; income: number; costs: number; food: number; profit: number }>(sql`
    select e.id, e.booking_ref, e.customer_name, e.event_type, e.event_date, e.hall, e.guests, m.income, m.costs, m.food, m.income - m.costs as profit
    from events e cross join lateral (
      select coalesce(sum(l.credit - l.debit) filter (where a.category = 'Income'), 0)::bigint as income,
        coalesce(sum(l.debit - l.credit) filter (where a.category = 'Expense' or a.profile = 'Inventory / Purchases'), 0)::bigint as costs,
        coalesce(sum(l.debit - l.credit) filter (where a.profile in ('Credit Purchase Expense', 'Inventory / Purchases')), 0)::bigint as food
      from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id where l.tenant_id = e.tenant_id and l.event_id = e.id) m
    where e.tenant_id = ${ctx.tenantId} and e.status = 'completed' and e.event_date between ${from} and ${to} order by e.event_date, e.id`);
  const sum = (k: "income" | "costs" | "food" | "profit") => rows.reduce((a, r) => a + r[k], 0);
  return { from, to, rows, income: sum("income"), costs: sum("costs"), food: sum("food"), profit: sum("profit"), withCosts: rows.filter((r) => r.costs > 0).length };
}

// ---------- the Accounts page ----------

/** Balances now, and this month beside the whole of last month */
export async function accountsOverview(tx: Tx, ctx: Ctx) {
  const month = await periodFor(tx, ctx, todayFor(ctx));
  const end = addDays(month.start_date, -1);
  const before = await tx.maybe<{ id: number; key: string; label: string; status: string; start_date: string; end_date: string }>(sql`select id, key, label, status, start_date, end_date from periods where tenant_id = ${ctx.tenantId} and end_date = ${end}`);
  const held = await tx.one<{ advances: number; due: number }>(sql`
    select coalesce(sum(l.credit - l.debit) filter (where a.system_key = 'advances'), 0)::bigint as advances, coalesce(sum(l.debit - l.credit) filter (where a.system_key = 'receivable'), 0)::bigint as due
    from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id where l.tenant_id = ${ctx.tenantId} and a.system_key in ('advances', 'receivable')`);
  const vat = (from: string, to: string) => tx.one<{ v: number }>(sql`select coalesce(sum(case kind when 'invoice' then vat else -vat end), 0)::bigint as v from sales_documents where tenant_id = ${ctx.tenantId} and doc_date between ${from} and ${to}`).then((r) => r.v);
  return {
    ...held,
    month: { ...month, vat: await vat(month.start_date, month.end_date) },
    before: before && { ...before, vat: await vat(before.start_date, before.end_date) },
    pl: await profitLoss(tx, ctx, month.start_date, month.end_date, before?.start_date ?? end, before?.end_date ?? end),
  };
}

const JOURNAL_PAGE = 100;
/** Every entry with its debit and credit lines, oldest first. The totals cover the whole period, not only this page. */
export async function journal(tx: Tx, ctx: Ctx, f: { from: string; to: string; cursor?: string }) {
  const c = cursor(f.cursor);
  const found = await tx.many<{ id: number; number: string; type: string; entry_date: string; narration: string; event_id: number | null; reversal_of: number | null }>(sql`
    select id, number, type, entry_date, narration, event_id, reversal_of from journal_entries
    where tenant_id = ${ctx.tenantId} and entry_date between ${f.from} and ${f.to} and ${c ? sql`(entry_date, id) > (${c[0]}::date, ${c[1]}::bigint)` : sql`true`}
    order by entry_date, id limit ${JOURNAL_PAGE + 1}`);
  const entries = found.slice(0, JOURNAL_PAGE);
  const lines = await tx.many<{ entry_id: number; line_no: number; account_id: number; account: string; debit: number; credit: number }>(sql`
    select l.entry_id, l.line_no, a.id as account_id, a.name as account, l.debit, l.credit from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id
    where l.tenant_id = ${ctx.tenantId} and l.entry_id = any(${entries.map((e) => e.id)}::bigint[]) order by l.entry_id, l.line_no`);
  const totals = await tx.one<{ entries: number; debit: number; credit: number }>(sql`
    select count(distinct entry_id)::int as entries, coalesce(sum(debit), 0)::bigint as debit, coalesce(sum(credit), 0)::bigint as credit from journal_lines where tenant_id = ${ctx.tenantId} and entry_date between ${f.from} and ${f.to}`);
  const last = entries.at(-1);
  return { rows: entries.map((e) => ({ ...e, lines: lines.filter((l) => l.entry_id === e.id) })), totals, next: found.length > JOURNAL_PAGE && last ? `${last.entry_date}_${last.id}` : null };
}

// ---------- home ----------

export async function trend(tx: Tx, ctx: Ctx, months = 12) {
  return (
    await tx.many<{ key: string; label: string; start_date: string; end_date: string; income: number; expense: number }>(sql`
      select p.key, p.label, p.start_date, p.end_date,
        coalesce(sum(l.credit - l.debit) filter (where a.category = 'Income'), 0)::bigint as income, coalesce(sum(l.debit - l.credit) filter (where a.category = 'Expense'), 0)::bigint as expense
      from periods p left join journal_lines l on l.tenant_id = p.tenant_id and l.entry_date between p.start_date and p.end_date left join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id and a.category in ('Income', 'Expense')
      where p.tenant_id = ${ctx.tenantId} and p.start_date <= ${todayFor(ctx)} group by p.id order by p.start_date desc limit ${months}`)
  ).reverse();
}

/** Cash, bank and wallets together at the end of each of the last `days` days */
export async function cashTrend(tx: Tx, ctx: Ctx, days = 60) {
  const to = todayFor(ctx);
  const { opened } = await tx.one<{ opened: string }>(sql`select books_open_date as opened from tenants where id = ${ctx.tenantId}`);
  const first = addDays(to, -days + 1);
  const from = opened > first ? opened : first;
  return tx.many<{ d: string; balance: number }>(sql`
    with moves as (select l.entry_date as d, sum(l.debit - l.credit) as m from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id where l.tenant_id = ${ctx.tenantId} and a.profile in ('Cash', 'Bank / Wallet') group by 1)
    select g::date as d, coalesce((select sum(m) from moves where moves.d <= g::date), 0)::bigint as balance from generate_series(${from}::date, ${to}::date, interval '1 day') g order by 1`);
}

export async function periodFor(tx: Tx, ctx: Ctx, date: string) {
  const p = await tx.maybe<{ id: number; key: string; label: string; status: string; start_date: string; end_date: string }>(sql`select id, key, label, status, start_date, end_date from periods where tenant_id = ${ctx.tenantId} and ${date}::date between start_date and end_date`);
  if (!p) throw notFound("The accounting month");
  return p;
}
