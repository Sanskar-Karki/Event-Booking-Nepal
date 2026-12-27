import { rs } from "@/shared/money";
import type * as S from "@/shared/schemas";
import { sql, type Ctx, type Tx } from "@/server/core/db";
import { AppError, notFound } from "@/server/core/errors";
import { audit, getAccount, lineVat, moneyAccount, post, systemAccounts, type LineIn, type Posted } from "@/server/core/ledger";

export async function saveSupplier(tx: Tx, ctx: Ctx, v: S.In<typeof S.supplier>, id?: number): Promise<{ id: number }> {
  if (id) {
    const n = await tx.run(sql`update suppliers set name = ${v.name}, phone = ${v.phone}, pan = ${v.pan}, address = ${v.address} where tenant_id = ${ctx.tenantId} and id = ${id}`);
    if (!n) throw notFound("This supplier");
    await audit(tx, ctx, "Changed supplier", v.name, "supplier", id);
    return { id };
  }
  const s = await tx.one<{ id: number }>(sql`insert into suppliers (tenant_id, name, phone, pan, address) values (${ctx.tenantId}, ${v.name}, ${v.phone}, ${v.pan}, ${v.address}) returning id`);
  await audit(tx, ctx, "Added supplier", v.name, "supplier", s.id);
  return s;
}

const tenantPolicy = (tx: Tx, ctx: Ctx) => tx.one<{ vat_registered: boolean; purchase_policy: "expense" | "inventory" }>(sql`select vat_registered, purchase_policy from tenants where id = ${ctx.tenantId}`);

/** Goods or services received now, paid later. The cost is recorded here, once; paying the bill only clears the supplier. */
export async function createBill(tx: Tx, ctx: Ctx, v: S.In<typeof S.bill>): Promise<Posted & { billId: number; payment: Posted | null }> {
  let supplierId = v.supplierId;
  if (!supplierId) {
    const known = await tx.maybe<{ id: number }>(sql`select id from suppliers where tenant_id = ${ctx.tenantId} and lower(name) = lower(${v.supplier!.name})`);
    supplierId = known?.id ?? (await saveSupplier(tx, ctx, v.supplier!)).id;
  }
  const sup = await tx.maybe<{ name: string }>(sql`select name from suppliers where tenant_id = ${ctx.tenantId} and id = ${supplierId}`);
  if (!sup) throw notFound("This supplier");
  if (v.eventId && !(await tx.maybe(sql`select 1 from events where tenant_id = ${ctx.tenantId} and id = ${v.eventId}`))) throw notFound("This event");
  const policy = await tenantPolicy(tx, ctx);
  const acc = await systemAccounts(tx, ctx);

  const lines = [];
  for (const l of v.lines) {
    const a = await getAccount(tx, ctx, l.accountId);
    if (!v.opening && a.category !== "Expense" && a.profile !== "Inventory / Purchases" && a.profile !== "Other Asset") throw new AppError("NOT_EXPENSE", `${a.name} cannot be used on a supplier bill. Choose an expense or stock account.`);
    const vat = lineVat(l);
    // without VAT registration the tax cannot be claimed back, so it is simply part of the cost
    const reclaim = policy.vat_registered && !v.opening;
    lines.push({ ...l, net: reclaim ? l.net : l.net + vat, vat: reclaim ? vat : 0, rate: reclaim ? l.vatRateBp : 0, post: policy.purchase_policy === "inventory" && a.profile === "Credit Purchase Expense" ? acc.stock : a.id });
  }
  const net = lines.reduce((a, l) => a + l.net, 0);
  const vat = lines.reduce((a, l) => a + l.vat, 0);

  const b = await tx.one<{ id: number }>(sql`
    insert into bills (tenant_id, supplier_id, bill_no, bill_date, due_date, net, vat, notes, is_opening, created_by, event_id)
    values (${ctx.tenantId}, ${supplierId}, ${v.billNo}, ${v.billDate}, ${v.dueDate}, ${net}, ${vat}, ${v.notes}, ${v.opening}, ${ctx.userName}, ${v.eventId ?? null}) returning id`);
  for (const [i, l] of lines.entries())
    await tx.run(sql`insert into bill_lines (tenant_id, bill_id, line_no, account_id, description, qty, unit, net, vat_rate_bp, vat)
      values (${ctx.tenantId}, ${b.id}, ${i + 1}, ${l.accountId}, ${l.description}, ${l.qty ?? null}, ${l.unit}, ${l.net}, ${l.rate}, ${l.vat})`);

  // an opening bill belongs to the time before the books were opened: it is owed, but not this year's expense
  const tenant = v.opening ? await tx.one<{ d: string }>(sql`select books_open_date as d from tenants where id = ${ctx.tenantId}`) : null;
  const p = await post(tx, ctx, {
    type: "bill",
    date: tenant?.d ?? v.billDate,
    supplierId,
    payee: sup.name,
    reference: v.billNo,
    sourceKey: v.sourceKey,
    narration: `${v.opening ? "Unpaid bill brought forward" : "Bill"} from ${sup.name} – ${v.lines.map((l) => l.description).join(", ")}`.slice(0, 480),
    lines: [
      ...lines.map((l): LineIn => ({ account: v.opening ? acc.capital : l.post, debit: l.net, memo: l.description, eventId: v.opening ? null : (v.eventId ?? null) })),
      { account: acc.vat_input, debit: vat },
      { account: acc.payable, credit: net + vat, billId: b.id },
    ],
  });
  await audit(tx, ctx, "Entered bill", `${rs(net + vat)} from ${sup.name}, bill ${v.billNo}`, "entry", p.id);
  const payment = v.payNow
    ? await payBills(tx, ctx, { supplierId, accountId: v.payNow.accountId, date: v.billDate, reference: v.payNow.reference, allocations: [{ billId: b.id, amount: v.payNow.amount, tds: 0 }] })
    : null;
  return { ...p, billId: b.id, payment };
}

/** One payment can settle several bills, fully or in part. Never touches the expense again. */
export async function payBills(tx: Tx, ctx: Ctx, v: S.In<typeof S.billPayment>): Promise<Posted> {
  const ids = [...new Set(v.allocations.map((a) => a.billId))].sort((a, b) => a - b);
  if (ids.length !== v.allocations.length) throw new AppError("SAME_BILL_TWICE", "The same bill is listed twice.");
  const locked = await tx.many<{ id: number; bill_no: string; supplier_id: number; name: string }>(sql`
    select b.id, b.bill_no, b.supplier_id, s.name from bills b join suppliers s on s.tenant_id = b.tenant_id and s.id = b.supplier_id
    where b.tenant_id = ${ctx.tenantId} and b.id = any(${ids}::bigint[]) and b.voided_at is null order by b.id for update of b`);
  if (locked.length !== ids.length) throw notFound("One of these bills");
  if (locked.some((b) => b.supplier_id !== v.supplierId)) throw new AppError("WRONG_SUPPLIER", "These bills belong to different suppliers. Pay one supplier at a time.");
  const due = new Map(
    (await tx.many<{ bill_id: number; due: number }>(sql`
      select l.bill_id, sum(l.credit - l.debit)::bigint as due from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id
      where l.tenant_id = ${ctx.tenantId} and l.bill_id = any(${ids}::bigint[]) and a.system_key = 'payable' group by l.bill_id`)).map((r) => [r.bill_id, r.due]),
  );
  for (const a of v.allocations) {
    const left = due.get(a.billId) ?? 0;
    const no = locked.find((b) => b.id === a.billId)!.bill_no;
    if (a.amount > left) throw new AppError("OVERPAID_BILL", left > 0 ? `Only ${rs(left)} is left to pay on bill ${no}.` : `Bill ${no} is already paid.`, 409, { billId: a.billId, left });
  }
  const from = await moneyAccount(tx, ctx, v.accountId);
  const acc = await systemAccounts(tx, ctx);
  const total = v.allocations.reduce((a, x) => a + x.amount, 0);
  const tds = v.allocations.reduce((a, x) => a + x.tds, 0);
  const name = locked[0].name;
  const nos = locked.map((b) => b.bill_no).join(", ");
  const p = await post(tx, ctx, {
    type: "bill_payment",
    date: v.date,
    supplierId: v.supplierId,
    payee: name,
    method: from.profile === "Cash" ? "Cash" : from.name,
    reference: v.reference,
    sourceKey: v.sourceKey,
    narration: `Paid ${name} for ${locked.length === 1 ? "bill" : "bills"} ${nos}`.slice(0, 480),
    lines: [
      ...v.allocations.map((a): LineIn => ({ account: acc.payable, debit: a.amount, billId: a.billId })),
      { account: acc.tds, credit: tds, memo: "Tax withheld from supplier" },
      { account: from.id, credit: total - tds },
    ],
  });
  await audit(tx, ctx, "Paid supplier", `${rs(total - tds)} to ${name} from ${from.name} (${nos})`, "entry", p.id);
  return p;
}
