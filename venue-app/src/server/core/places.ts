import { formatBS, formatBSShort } from "@/shared/dates";
import { halvesOf, readShift } from "@/shared/slots";
import { sql, type Ctx, type Tx } from "./db";
import { AppError, notFound } from "./errors";
import { audit, todayFor } from "./ledger";

/** Where and at what time of day an event is */
export interface Place {
  hallId: number | null;
  hall: string;
  shift: string;
}

/** A hall from the venue's list, by its number or its name. A name that is not on the list is kept as it was written. */
export async function findPlace(tx: Tx, ctx: Ctx, v: { hallId?: number | null; hall: string; shift: string }): Promise<Place> {
  const h = v.hallId
    ? await tx.maybe<{ id: number; name: string }>(sql`select id, name from halls where tenant_id = ${ctx.tenantId} and id = ${v.hallId}`)
    : v.hall
      ? await tx.maybe<{ id: number; name: string }>(sql`select id, name from halls where tenant_id = ${ctx.tenantId} and lower(name) = lower(${v.hall})`)
      : null;
  if (v.hallId && !h) throw notFound("This hall");
  return { hallId: h?.id ?? null, hall: h?.name ?? v.hall, shift: readShift(v.shift) };
}

/** "Crystal Hall, evening of 28 Magh 2083" */
export const placeText = (p: Place, date: string) => {
  const time = p.shift && p.shift !== "Whole day" ? `${p.shift.toLowerCase()} of ${formatBS(date)}` : formatBS(date);
  return p.hall ? `${p.hall}, ${time}` : time;
};

/**
 * Makes sure the hall is free for that time, and says who has it when it is not. A hold that has ended gives way.
 * The database refuses a second booking on its own too, for two people who save at the same moment.
 */
export async function claim(tx: Tx, ctx: Ctx, p: Place, date: string, except = 0): Promise<void> {
  if (!p.hallId) return;
  const halves = halvesOf(p.shift);
  const [from, to] = [halves.includes("Morning") ? 0 : 1, halves.includes("Evening") ? 2 : 1];
  const others = await tx.many<{ id: number; booking_ref: string; customer_name: string; status: string; hold_until: string | null }>(sql`
    select id, booking_ref, customer_name, status, hold_until from events
    where tenant_id = ${ctx.tenantId} and hall_id = ${p.hallId} and event_date = ${date} and status <> 'cancelled' and id <> ${except} and slot && int4range(${from}::int, ${to}::int)
    order by status = 'tentative', slot for update`);
  for (const o of others) {
    const who = `${o.customer_name} (${o.booking_ref})`;
    if (o.status !== "tentative") throw new AppError("HALL_TAKEN", `${placeText(p, date)} is already booked by ${who}. Choose another hall, time or date.`, 409, { eventId: o.id });
    if (!o.hold_until || o.hold_until >= todayFor(ctx))
      throw new AppError("HALL_HELD", `${placeText(p, date)} is on hold for ${who}${o.hold_until ? ` until ${formatBSShort(o.hold_until)}` : ""}. Release the hold first, or choose another hall, time or date.`, 409, { eventId: o.id });
    await tx.run(sql`update events set status = 'cancelled', updated_at = now() where tenant_id = ${ctx.tenantId} and id = ${o.id}`);
    await audit(tx, ctx, "Hold ended", `${who} had ${placeText(p, date)} on hold until ${formatBSShort(o.hold_until)}`, "event", o.id);
  }
}
