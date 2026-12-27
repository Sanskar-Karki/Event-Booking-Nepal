import { rs } from "@/shared/money";
import type * as S from "@/shared/schemas";
import { sql, type Ctx, type Tx } from "@/server/core/db";
import { AppError, notFound } from "@/server/core/errors";
import { audit, getAccount, lineVat, moneyAccount, post, systemAccounts, type LineIn, type Posted } from "@/server/core/ledger";

/** Paid on the spot: electricity, fuel, wages, repairs */
export async function expense(tx: Tx, ctx: Ctx, v: S.In<typeof S.expense>): Promise<Posted> {
  const from = await moneyAccount(tx, ctx, v.accountId);
  const acc = await systemAccounts(tx, ctx);
  const { vat_registered } = await tx.one<{ vat_registered: boolean }>(sql`select vat_registered from tenants where id = ${ctx.tenantId}`);
  if (v.eventId && !(await tx.maybe(sql`select 1 from events where tenant_id = ${ctx.tenantId} and id = ${v.eventId}`))) throw notFound("This event");
  const lines: LineIn[] = [];
  let vat = 0;
  let total = 0;
  for (const l of v.lines) {
    const a = await getAccount(tx, ctx, l.accountId);
    if (a.category !== "Expense" && a.profile !== "Other Asset") throw new AppError("NOT_EXPENSE", `${a.name} is not an expense account.`);
    const t = lineVat(l);
    lines.push({ account: a.id, debit: vat_registered ? l.net : l.net + t, memo: l.description, eventId: v.eventId ?? null });
    if (vat_registered) vat += t;
    total += l.net + t;
  }
  if (v.tds >= total) throw new AppError("TDS_TOO_BIG", "Tax withheld must be less than the payment.");
  const what = v.lines.map((l) => l.description).join(", ");
  const p = await post(tx, ctx, {
    type: "expense",
    date: v.date,
    payee: v.payee,
    method: from.profile === "Cash" ? "Cash" : from.name,
    reference: v.reference,
    sourceKey: v.sourceKey,
    narration: `${what}${v.payee ? ` – ${v.payee}` : ""}`.slice(0, 480),
    lines: [...lines, { account: acc.vat_input, debit: vat }, { account: acc.tds, credit: v.tds, memo: "Tax withheld" }, { account: from.id, credit: total - v.tds }],
  });
  await audit(tx, ctx, "Recorded expense", `${rs(total)} – ${what} from ${from.name}`, "entry", p.id);
  return p;
}

/** Between the venue's own accounts: never income, never expense. A wallet or bank fee is the only cost. */
export async function transfer(tx: Tx, ctx: Ctx, v: S.In<typeof S.transfer>): Promise<Posted> {
  const from = await moneyAccount(tx, ctx, v.fromId);
  const to = await moneyAccount(tx, ctx, v.toId);
  const acc = await systemAccounts(tx, ctx);
  const p = await post(tx, ctx, {
    type: "transfer",
    date: v.date,
    reference: v.reference,
    sourceKey: v.sourceKey,
    narration: `Moved ${rs(v.amount)} from ${from.name} to ${to.name}${v.fee ? ` (fee ${rs(v.fee)})` : ""}`,
    lines: [
      { account: to.id, debit: v.amount - v.fee },
      { account: acc.bank_charges, debit: v.fee, memo: "Transfer fee" },
      { account: from.id, credit: v.amount },
    ],
  });
  await audit(tx, ctx, "Transferred money", `${rs(v.amount)} from ${from.name} to ${to.name}`, "entry", p.id);
  return p;
}

export async function balanceAt(tx: Tx, ctx: Ctx, accountId: number, date: string): Promise<number> {
  const r = await tx.one<{ b: number }>(sql`select coalesce(sum(debit - credit), 0)::bigint as b from journal_lines where tenant_id = ${ctx.tenantId} and account_id = ${accountId} and entry_date <= ${date}`);
  return r.b;
}

/** Count the cash box and say what is in it; the difference is posted with the reason */
export async function cashCount(tx: Tx, ctx: Ctx, v: S.In<typeof S.cashCount>): Promise<(Posted & { difference: number }) | { id: null; number: null; difference: 0 }> {
  const a = await moneyAccount(tx, ctx, v.accountId);
  await tx.run(sql`select 1 from accounts where tenant_id = ${ctx.tenantId} and id = ${a.id} for update`); // two counts of one box take turns
  const diff = v.counted - (await balanceAt(tx, ctx, a.id, v.date));
  if (diff === 0) {
    await audit(tx, ctx, "Counted cash", `${a.name} matched at ${rs(v.counted)}`, "account", a.id);
    return { id: null, number: null, difference: 0 };
  }
  const acc = await systemAccounts(tx, ctx);
  const p = await post(tx, ctx, {
    type: "adjustment",
    date: v.date,
    narration: `${a.name} counted at ${rs(v.counted)}, ${rs(Math.abs(diff))} ${diff < 0 ? "short" : "over"} – ${v.reason}`,
    lines: diff < 0 ? [{ account: acc.other_expense, debit: -diff }, { account: a.id, credit: -diff }] : [{ account: a.id, debit: diff }, { account: acc.other_income, credit: diff }],
  });
  await audit(tx, ctx, "Adjusted balance", `${a.name} ${diff < 0 ? "short" : "over"} by ${rs(Math.abs(diff))} – ${v.reason}`, "entry", p.id);
  return { ...p, difference: diff };
}

/** For the accountant: anything the other screens do not cover */
export async function journal(tx: Tx, ctx: Ctx, v: S.In<typeof S.journal>): Promise<Posted> {
  for (const l of v.lines) if (l.debit && l.credit) throw new AppError("BOTH_SIDES", "Each line is either a debit or a credit, not both.");
  const d = v.lines.reduce((a, l) => a + l.debit, 0);
  const c = v.lines.reduce((a, l) => a + l.credit, 0);
  if (d !== c) throw new AppError("UNBALANCED", `Debits are ${rs(d)} and credits are ${rs(c)}. They must be equal.`);
  const acc = await systemAccounts(tx, ctx);
  if (v.lines.some((l) => l.accountId === acc.receivable || l.accountId === acc.advances || l.accountId === acc.payable))
    throw new AppError("CONTROL_ACCOUNT", "Customer and supplier balances are kept up to date from events and bills. Use those screens instead.");
  const p = await post(tx, ctx, { type: "journal", date: v.date, narration: v.narration, lines: v.lines.map((l) => ({ account: l.accountId, debit: l.debit, credit: l.credit, memo: l.memo })) });
  await audit(tx, ctx, "Posted journal", `${rs(d)} – ${v.narration}`, "entry", p.id);
  return p;
}

/** Paying VAT or withheld tax to the tax office. Input VAT already paid to suppliers is set off against VAT collected. */
export async function taxPayment(tx: Tx, ctx: Ctx, v: S.In<typeof S.taxPayment>): Promise<Posted> {
  const from = await moneyAccount(tx, ctx, v.accountId);
  const acc = await systemAccounts(tx, ctx);
  const vat = v.kind === "vat";
  const p = await post(tx, ctx, {
    type: "tax_payment",
    date: v.date,
    payee: "Inland Revenue Department",
    method: from.profile === "Cash" ? "Cash" : from.name,
    reference: v.reference,
    narration: vat ? "VAT paid to the tax office" : "Withheld tax (TDS) paid to the tax office",
    lines: [
      { account: vat ? acc.vat_output : acc.tds, debit: v.amount + (vat ? v.inputCredit : 0) },
      { account: acc.vat_input, credit: vat ? v.inputCredit : 0 },
      { account: from.id, credit: v.amount },
    ],
  });
  await audit(tx, ctx, "Paid tax", `${rs(v.amount)} ${vat ? "VAT" : "TDS"} from ${from.name}`, "entry", p.id);
  return p;
}

// Reversal lives in core; kept here too because the accounts screens and tests call it as money.reverse.
export { reverse, reversible } from "@/server/core/reverse";
