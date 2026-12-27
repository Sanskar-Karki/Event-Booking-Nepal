import { sql, type Ctx, type Tx } from "./db";
import { AppError, notFound } from "./errors";

/**
 * Counts a printout of a receipt or voucher before it is printed. The first is the original; every later one
 * must say "Copy of original (n)", so a second copy can never pass as a fresh receipt.
 */
export async function logPrint(tx: Tx, ctx: Ctx, entryId: number): Promise<{ copy: number; prints: number }> {
  const e = await tx.maybe<{ id: number; event_id: number | null }>(sql`select id, event_id from journal_entries where tenant_id = ${ctx.tenantId} and id = ${entryId}`);
  if (!e) throw notFound("This transaction");
  // two people printing the same receipt at once take turns, so each gets its own copy number
  await tx.run(sql`select pg_advisory_xact_lock(hashtextextended(${`print_log:${e.id}`}, 0))`);
  // front desk and managers can print a customer's receipts, not the rest of the books
  if (!ctx.can("books.view") && !e.event_id) throw new AppError("FORBIDDEN", `Your role (${ctx.role}) cannot see this transaction.`, 403);
  const before = await tx.one<{ n: number }>(sql`select count(*)::int as n from print_log where tenant_id = ${ctx.tenantId} and entry_id = ${e.id}`);
  await tx.run(sql`insert into print_log (tenant_id, entry_id, printed_by_name) values (${ctx.tenantId}, ${e.id}, ${ctx.userName})`);
  return { copy: before.n, prints: before.n + 1 };
}
