import { rs } from "@/shared/money";
import type * as S from "@/shared/schemas";
import type { EntryType } from "@/shared/types";
import { sql, type Ctx, type Tx } from "./db";
import { AppError, notFound } from "./errors";
import { eventBalances } from "./events";
import { audit, post, systemAccounts, todayFor, type LineIn, type Posted } from "./ledger";

// Undoing a mistake. Core, because every module that takes or pays money needs it.
const REVERSIBLE: EntryType[] = ["collection", "refund", "bill", "bill_payment", "expense", "transfer", "adjustment", "journal", "tax_payment", "forfeit", "write_off"];
export const reversible = (t: EntryType) => REVERSIBLE.includes(t);

const WHY_NOT: Partial<Record<EntryType, string>> = {
  event_income: "Open the event and use “Undo completion” instead.",
  income_undo: "Mark the event completed again instead.",
  credit_note: "Add an extra charge on the event instead.",
  extra_charge: "Give a credit note on the event instead.",
  opening: "Edit the opening balances in Accounts instead.",
  reversal: "A reversal cannot be reversed. Record the correct transaction again.",
};

/** The original stays exactly as it was. A mirror entry is posted, linked to it, with who and why. */
export async function reverse(tx: Tx, ctx: Ctx, entryId: number, v: S.In<typeof S.reverse>): Promise<Posted> {
  const e = await tx.maybe<{ id: number; number: string; type: EntryType; amount: number; event_id: number | null; supplier_id: number | null; payee: string; narration: string; entry_date: string }>(
    sql`select * from journal_entries where tenant_id = ${ctx.tenantId} and id = ${entryId}`,
  );
  if (!e) throw notFound("This transaction");
  if (!reversible(e.type)) throw new AppError("NOT_REVERSIBLE", WHY_NOT[e.type] ?? "This transaction cannot be reversed.", 409);
  if (await tx.maybe(sql`select 1 from journal_entries where tenant_id = ${ctx.tenantId} and reversal_of = ${e.id}`)) throw new AppError("ALREADY_REVERSED", `${e.number} was already reversed.`, 409);

  type L = { account_id: number; system_key: string | null; debit: number; credit: number; event_id: number | null; supplier_id: number | null; bill_id: number | null; memo: string };
  const lines = await tx.many<L>(sql`select l.account_id, a.system_key, l.debit, l.credit, l.event_id, l.supplier_id, l.bill_id, l.memo from journal_lines l
    join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id where l.tenant_id = ${ctx.tenantId} and l.entry_id = ${e.id} order by l.line_no`);
  const billIds = lines.filter((l) => l.bill_id).map((l) => l.bill_id!);

  if (e.type === "bill") {
    await tx.run(sql`select 1 from bills where tenant_id = ${ctx.tenantId} and id = any(${billIds}::bigint[]) for update`);
    const paid = await tx.one<{ n: number }>(sql`select coalesce(sum(debit), 0)::bigint - coalesce(sum(credit) filter (where entry_id <> ${e.id}), 0)::bigint as n from journal_lines where tenant_id = ${ctx.tenantId} and bill_id = any(${billIds}::bigint[])`);
    if (paid.n > 0) throw new AppError("BILL_HAS_PAYMENTS", "Payments were made against this bill. Reverse those first, then the bill.", 409);
  }

  let mirror: LineIn[] = lines.map((l) => ({ account: l.account_id, debit: l.credit, credit: l.debit, eventId: l.event_id, supplierId: l.supplier_id, billId: l.bill_id, memo: l.memo }));

  if (e.event_id) {
    const ev = (await tx.one<{ status: string }>(sql`select status from events where tenant_id = ${ctx.tenantId} and id = ${e.event_id} for update`)).status;
    const bal = await eventBalances(tx, ctx, e.event_id);
    if (e.type === "collection") {
      // The payment may have been applied to the event since it was taken. Take it out of what we still hold
      // for the customer first; on a completed event the rest becomes money they owe again.
      const acc = await systemAccounts(tx, ctx);
      const fromHeld = Math.min(bal.advances, e.amount);
      if (fromHeld < e.amount && ev !== "completed") throw new AppError("MONEY_GONE", "Part of this payment was already refunded or kept. Reverse that first.", 409);
      mirror = [
        { account: acc.advances, debit: fromHeld, eventId: e.event_id },
        { account: acc.receivable, debit: e.amount - fromHeld, eventId: e.event_id },
        ...mirror.filter((l) => l.credit),
      ];
    }
    if (e.type === "forfeit" && ev !== "cancelled") throw new AppError("NOT_CANCELLED", "The event is no longer cancelled.", 409);
  }

  const p = await post(tx, ctx, {
    type: "reversal",
    date: v.date ?? todayFor(ctx),
    eventId: e.event_id,
    supplierId: e.supplier_id,
    payee: e.payee,
    reference: e.number,
    reversalOf: e.id,
    narration: `Reversal of ${e.number} – ${v.reason}`,
    lines: mirror,
  });
  if (e.type === "bill") await tx.run(sql`update bills set voided_at = now() where tenant_id = ${ctx.tenantId} and id = any(${billIds}::bigint[])`);
  await audit(tx, ctx, "Reversed transaction", `${e.number} (${rs(e.amount)}) – ${v.reason}`, "entry", e.id, { reversal: p.number });
  return p;
}
