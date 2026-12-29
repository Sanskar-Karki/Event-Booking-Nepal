import { formatBS } from "@/shared/dates";
import { sql, type Ctx, type Tx } from "../../core/db";
import { AppError } from "../../core/errors";
import { cancel, holdDay, lock, who } from "../../core/events";
import { audit } from "../../core/ledger";

// A hold keeps a date for a family that is still deciding. No money has been taken, so letting it go costs nobody
// anything, and whoever takes bookings may do it.

async function held(tx: Tx, ctx: Ctx, id: number) {
  const e = await lock(tx, ctx, id);
  if (e.status !== "tentative") throw new AppError("NOT_HELD", e.status === "cancelled" ? "This booking is cancelled." : "This booking is already confirmed.", 409);
  return e;
}

/** The family said yes without paying yet */
export async function confirmHold(tx: Tx, ctx: Ctx, id: number): Promise<{ id: number }> {
  const e = await held(tx, ctx, id);
  await tx.run(sql`update events set status = 'confirmed', hold_until = null, updated_at = now() where tenant_id = ${ctx.tenantId} and id = ${id}`);
  await audit(tx, ctx, "Confirmed booking", who(e), "event", id);
  return { id };
}

export async function extendHold(tx: Tx, ctx: Ctx, id: number, until: string): Promise<{ id: number }> {
  const e = await held(tx, ctx, id);
  await tx.run(sql`update events set hold_until = ${holdDay(ctx, until, e.event_date)}, updated_at = now() where tenant_id = ${ctx.tenantId} and id = ${id}`);
  await audit(tx, ctx, "Changed hold", `${who(e)}: until ${formatBS(until)}`, "event", id);
  return { id };
}

export async function releaseHold(tx: Tx, ctx: Ctx, id: number, reason: string): Promise<{ id: number }> {
  await held(tx, ctx, id);
  await cancel(tx, ctx, id, reason || "Hold released");
  return { id };
}
