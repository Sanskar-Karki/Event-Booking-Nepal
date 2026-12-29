import { formatBS, toBS } from "@/shared/dates";
import { rs, split, taxOn } from "@/shared/money";
import type * as S from "@/shared/schemas";
import type { EventStatus } from "@/shared/types";
import { sql, type Ctx, type Tx } from "./db";
import { AppError, notFound } from "./errors";
import { claim, findPlace, placeText, type Place } from "./places";
import { reverse } from "./reverse";
import { audit, moneyAccount, post, systemAccounts, todayFor, type LineIn, type Posted } from "./ledger";

export interface EventRow {
  id: number;
  booking_ref: string;
  event_ref: string;
  customer_name: string;
  customer_phone: string;
  customer_pan: string;
  event_type: string;
  event_date: string;
  shift: string;
  hall: string;
  hall_id: number | null;
  guests: number;
  hold_until: string | null;
  hall_amount: number;
  catering_amount: number;
  service_amount: number;
  discount: number;
  taxable: number;
  vat_amount: number;
  total: number;
  status: EventStatus;
  recognition_no: number;
}

/** Locks the event so two people working on it at the same moment take turns */
export async function lock(tx: Tx, ctx: Ctx, id: number): Promise<EventRow> {
  const e = await tx.maybe<EventRow>(sql`select * from events where tenant_id = ${ctx.tenantId} and id = ${id} for update`);
  if (!e) throw notFound("This event");
  return e;
}

/** What we hold for the customer (advances) and what they owe (receivable), straight from the ledger */
export async function eventBalances(tx: Tx, ctx: Ctx, id: number) {
  return tx.one<{ advances: number; receivable: number }>(sql`
    select coalesce(sum(l.credit - l.debit) filter (where a.system_key = 'advances'), 0)::bigint as advances,
           coalesce(sum(l.debit - l.credit) filter (where a.system_key = 'receivable'), 0)::bigint as receivable
    from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id
    where l.tenant_id = ${ctx.tenantId} and l.event_id = ${id}`);
}

export const who = (e: Pick<EventRow, "customer_name" | "booking_ref">) => `${e.customer_name} (${e.booking_ref})`;

// ---------- create / edit ----------

async function vatFor(tx: Tx, ctx: Ctx, taxable: number, given?: number): Promise<number> {
  const t = await tx.one<{ vat_registered: boolean }>(sql`select vat_registered from tenants where id = ${ctx.tenantId}`);
  if (!t.vat_registered) return 0;
  if (given !== undefined) return given;
  const r = await tx.maybe<{ rate_bp: number }>(sql`select rate_bp from tax_rates where tenant_id = ${ctx.tenantId} and kind = 'vat' and is_default`);
  return taxOn(taxable, r?.rate_bp ?? 0);
}

const taxableOf = (v: S.In<typeof S.eventUpdate>) => {
  const n = v.hallAmount + v.cateringAmount + v.serviceAmount - v.discount;
  if (n < 0) throw new AppError("DISCOUNT_TOO_BIG", "The discount is larger than the price.");
  const services = v.services?.length ? v.services.reduce((a, s) => a + s.amount, 0) : v.serviceAmount;
  if (services !== v.serviceAmount) throw new AppError("SERVICES_SUM", `The services add up to ${rs(services)}, not ${rs(v.serviceAmount)}.`);
  return n;
};

/** The last day a date is kept for a family that is still deciding. From the next morning it is free again. */
export function holdDay(ctx: Ctx, until: string | null | undefined, eventDate: string): string | null {
  if (!until) return null;
  if (until < todayFor(ctx)) throw new AppError("HOLD_OVER", "The hold has to end today or later.");
  if (until >= eventDate) throw new AppError("HOLD_LATE", "The hold has to end before the day of the event.");
  return until;
}

export async function createEvent(tx: Tx, ctx: Ctx, v: S.In<typeof S.eventCreate>): Promise<{ id: number }> {
  const vat = await vatFor(tx, ctx, taxableOf(v), v.vatAmount);
  const place = await findPlace(tx, ctx, v);
  await claim(tx, ctx, place, v.eventDate);
  const holdUntil = v.status === "tentative" ? holdDay(ctx, v.holdUntil, v.eventDate) : null;
  const bookingRef = v.bookingRef || (await tx.one<{ ref: string }>(sql`select app.next_booking_ref(${toBS(todayFor(ctx)).year}::integer) as ref`)).ref;
  const eventRef = v.eventRef || bookingRef;
  const e = await tx.one<{ id: number }>(sql`
    insert into events (tenant_id, booking_ref, event_ref, customer_name, customer_phone, customer_pan, event_type, event_date, shift, hall, hall_id, guests, hall_amount, catering_amount, service_amount, discount, vat_amount,
      menu, plate_rate, services, status, hold_until, notes)
    values (${ctx.tenantId}, ${bookingRef}, ${eventRef}, ${v.customerName}, ${v.customerPhone}, ${v.customerPan}, ${v.eventType}, ${v.eventDate}, ${place.shift}, ${place.hall}, ${place.hallId}, ${v.guests},
      ${v.hallAmount}, ${v.cateringAmount}, ${v.serviceAmount}, ${v.discount}, ${vat}, ${v.menu ?? ""}, ${v.plateRate ?? 0}, ${JSON.stringify(v.services ?? [])}, ${v.status}, ${holdUntil}, ${v.notes}) returning id`);
  await audit(tx, ctx, v.status === "tentative" ? "Held a date" : "Added booking", `${v.eventType} for ${v.customerName}: ${placeText(place, v.eventDate)}${holdUntil ? `, on hold until ${formatBS(holdUntil)}` : ""}`, "event", e.id);
  return e;
}

export async function updateEvent(tx: Tx, ctx: Ctx, id: number, v: S.In<typeof S.eventUpdate>): Promise<{ id: number }> {
  const e = await lock(tx, ctx, id);
  const taxable = taxableOf(v);
  const vat = await vatFor(tx, ctx, taxable, v.vatAmount);
  const moneyChanged = v.hallAmount !== e.hall_amount || v.cateringAmount !== e.catering_amount || v.serviceAmount !== e.service_amount || v.discount !== e.discount || vat !== e.vat_amount;
  if (e.status === "completed" && (moneyChanged || v.eventDate !== e.event_date))
    throw new AppError("EVENT_COMPLETED", "This event is completed, so its amount and date are fixed. Add an extra charge, give a credit note, or undo the completion.", 409);
  const total = taxable + vat;
  // a price that has been agreed can go up at the desk, but only someone who answers for the books can bring it down
  if (total < e.total && !ctx.can("events.manage")) throw new AppError("PRICE_DOWN", `The agreed price is ${rs(e.total)}. Only the owner, a manager or the accountant can lower it.`, 403);
  const before: Place = { hallId: e.hall_id, hall: e.hall, shift: e.shift };
  let place = await findPlace(tx, ctx, v);
  const moved = place.hall !== e.hall || place.shift !== e.shift || v.eventDate !== e.event_date || (!!v.hallId && v.hallId !== e.hall_id);
  if (!moved) place = before;
  else if (e.status !== "cancelled") await claim(tx, ctx, place, v.eventDate, id);
  await tx.run(sql`
    update events set customer_name = ${v.customerName}, customer_phone = ${v.customerPhone}, customer_pan = ${v.customerPan}, event_type = ${v.eventType}, event_date = ${v.eventDate}, shift = ${place.shift},
      hall = ${place.hall}, hall_id = ${place.hallId}, guests = ${v.guests}, hall_amount = ${v.hallAmount}, catering_amount = ${v.cateringAmount}, service_amount = ${v.serviceAmount}, discount = ${v.discount}, vat_amount = ${vat},
      menu = coalesce(${v.menu ?? null}, menu), plate_rate = coalesce(${v.plateRate ?? null}, plate_rate), services = coalesce(${v.services ? JSON.stringify(v.services) : null}, services), notes = ${v.notes}, updated_at = now()
    where tenant_id = ${ctx.tenantId} and id = ${id}`);
  const changes = [
    ...(moved ? [`${placeText(before, e.event_date)} → ${placeText(place, v.eventDate)}`] : []),
    ...(v.guests !== e.guests ? [`guests ${e.guests} → ${v.guests}`] : []),
    ...(total !== e.total ? [`agreed amount ${rs(e.total)} → ${rs(total)}`] : []),
  ];
  await audit(tx, ctx, moved ? "Moved booking" : "Changed booking", [who(e), changes.join("; ")].filter(Boolean).join(": "), "event", id, { before: e, after: v });
  return { id };
}

/** For the booking system: the same booking number can be sent any number of times */
export async function syncEvent(tx: Tx, ctx: Ctx, v: S.In<typeof S.eventSync>): Promise<{ id: number; created: boolean }> {
  const old = await tx.maybe<{ id: number }>(sql`select id from events where tenant_id = ${ctx.tenantId} and booking_ref = ${v.bookingRef} for update`);
  if (!old) return { ...(await createEvent(tx, ctx, v)), created: true };
  await updateEvent(tx, ctx, old.id, v);
  return { id: old.id, created: false };
}

// ---------- money in ----------

/**
 * Before completion the money is held for the customer (a liability). After completion it pays off what they owe;
 * anything above that is held as their credit. It is never income by itself.
 */
export async function collect(tx: Tx, ctx: Ctx, id: number, v: S.In<typeof S.collect>): Promise<Posted> {
  const e = await lock(tx, ctx, id);
  if (e.status === "cancelled") throw new AppError("EVENT_CANCELLED", "This event is cancelled. Reinstate it before taking money.", 409);
  const acc = await systemAccounts(tx, ctx);
  const bal = await eventBalances(tx, ctx, id);
  const room = e.status === "completed" ? bal.receivable : e.total - bal.advances;
  if (v.amount > room && !v.allowOver)
    throw new AppError("OVER_TOTAL", room > 0 ? `Only ${rs(room)} is left to collect for this event.` : "This event is already fully paid.", 409, { room });
  const into = v.opening ? null : await moneyAccount(tx, ctx, v.accountId);
  const toReceivable = e.status === "completed" ? Math.min(v.amount, bal.receivable) : 0;
  const label = e.status === "completed" ? "Final payment" : bal.advances === 0 ? "Advance" : "Additional payment";
  const method = v.method || (into ? (into.profile === "Cash" ? "Cash" : into.name) : "Opening");
  const p = await post(tx, ctx, {
    type: "collection",
    date: v.date,
    eventId: id,
    payee: e.customer_name,
    method,
    reference: v.reference,
    billBookNo: v.billBookNo,
    sourceKey: v.sourceKey,
    narration: v.opening ? `Advance already held for ${e.customer_name} when the books were opened` : `${label} from ${e.customer_name}${v.note ? ` – ${v.note}` : ""}`,
    lines: [
      { account: into?.id ?? acc.capital, debit: v.amount },
      { account: acc.receivable, credit: toReceivable, eventId: id },
      { account: acc.advances, credit: v.amount - toReceivable, eventId: id },
    ],
  });
  // money on the table is what confirms a date that was only on hold
  if (e.status === "tentative") await tx.run(sql`update events set status = 'confirmed', hold_until = null, updated_at = now() where tenant_id = ${ctx.tenantId} and id = ${id}`);
  await audit(tx, ctx, "Took payment", `${rs(v.amount)} from ${who(e)} into ${into?.name ?? "opening balance"}`, "entry", p.id);
  return p;
}

// ---------- completion: income counts from here, once ----------

export async function complete(tx: Tx, ctx: Ctx, id: number, v: S.In<typeof S.complete>): Promise<Posted & { already: boolean }> {
  const e = await lock(tx, ctx, id);
  const key = (n: number) => `event:${id}:income:${n}`;
  if (e.status === "completed") {
    // a retry, or someone else got here first: hand back the original posting
    const done = await tx.one<Posted>(sql`select id, number from journal_entries where tenant_id = ${ctx.tenantId} and source_key = ${key(e.recognition_no)}`);
    return { ...done, already: true };
  }
  if (e.status === "cancelled") throw new AppError("EVENT_CANCELLED", "This event is cancelled.", 409);
  if (e.event_date > todayFor(ctx)) throw new AppError("EVENT_NOT_OVER", `This event is on ${formatBS(e.event_date)}. Mark it completed after it happens.`);
  if (e.total <= 0) throw new AppError("NO_AMOUNT", "Enter the agreed amount first.");
  const acc = await systemAccounts(tx, ctx);
  const { advances } = await eventBalances(tx, ctx, id);
  const applied = Math.min(advances, e.total);
  const [hall, catering, service] = split(e.taxable, [e.hall_amount, e.catering_amount, e.service_amount]);
  const date = v.date ?? e.event_date;
  const n = e.recognition_no + 1;
  const p = await post(tx, ctx, {
    type: "event_income",
    date,
    eventId: id,
    payee: e.customer_name,
    reference: e.booking_ref,
    billBookNo: v.billBookNo,
    sourceKey: key(n),
    narration: `${e.event_type} for ${e.customer_name} completed`,
    lines: [
      { account: acc.advances, debit: applied },
      { account: acc.receivable, debit: e.total - applied },
      { account: acc.income_hall, credit: hall },
      { account: acc.income_catering, credit: catering },
      { account: acc.income_service, credit: service },
      { account: acc.vat_output, credit: e.vat_amount },
    ],
  });
  await salesDocument(tx, ctx, "invoice", p, date, e, e.taxable, e.vat_amount, "", v.billBookNo);
  await tx.run(sql`update events set status = 'completed', hold_until = null, recognition_no = ${n}, updated_at = now() where tenant_id = ${ctx.tenantId} and id = ${id}`);
  await audit(tx, ctx, "Completed event", `${who(e)}: ${rs(e.taxable)} counted as income, ${rs(e.total - applied)} still to collect`, "event", id);
  return { ...p, already: false };
}

async function salesDocument(tx: Tx, ctx: Ctx, kind: "invoice" | "credit_note", p: Posted, date: string, e: EventRow, taxable: number, vat: number, reason: string, billBookNo = "") {
  await tx.run(sql`insert into sales_documents (tenant_id, kind, number, doc_date, event_id, entry_id, buyer_name, buyer_pan, taxable, vat, reason, bill_book_no)
    values (${ctx.tenantId}, ${kind}, ${p.number}, ${date}, ${e.id}, ${p.id}, ${e.customer_name}, ${e.customer_pan}, ${taxable}, ${vat}, ${reason}, ${billBookNo})`);
}

/** Invoices minus credit notes so far */
const invoiced = (tx: Tx, ctx: Ctx, id: number) =>
  tx.one<{ taxable: number; vat: number }>(sql`
    select coalesce(sum(case kind when 'invoice' then taxable else -taxable end), 0)::bigint as taxable, coalesce(sum(case kind when 'invoice' then vat else -vat end), 0)::bigint as vat
    from sales_documents where tenant_id = ${ctx.tenantId} and event_id = ${id}`);

function mustBeCompleted(e: EventRow) {
  if (e.status !== "completed") throw new AppError("NOT_COMPLETED", "The event is not completed yet, so just edit its agreed amount.", 409);
}

/** Something billed after the event: extra plates, overtime, damage */
export async function extraCharge(tx: Tx, ctx: Ctx, id: number, v: S.In<typeof S.extraCharge>): Promise<Posted> {
  const e = await lock(tx, ctx, id);
  mustBeCompleted(e);
  const acc = await systemAccounts(tx, ctx);
  const vat = await vatFor(tx, ctx, v.amount);
  const total = v.amount + vat;
  const credit = Math.min((await eventBalances(tx, ctx, id)).advances, total);
  const p = await post(tx, ctx, {
    type: "extra_charge",
    date: v.date,
    eventId: id,
    payee: e.customer_name,
    reference: e.booking_ref,
    sourceKey: v.sourceKey,
    narration: `Extra charge to ${e.customer_name} – ${v.description}`,
    lines: [
      { account: acc.advances, debit: credit },
      { account: acc.receivable, debit: total - credit },
      { account: acc[`income_${v.part}`], credit: v.amount },
      { account: acc.vat_output, credit: vat },
    ],
  });
  await salesDocument(tx, ctx, "invoice", p, v.date, e, v.amount, vat, v.description);
  await audit(tx, ctx, "Added extra charge", `${rs(total)} to ${who(e)} – ${v.description}`, "entry", p.id);
  return p;
}

/** A reduction after the event: complaint, agreed discount, refund. Income and its VAT both come down. */
export async function creditNote(tx: Tx, ctx: Ctx, id: number, v: S.In<typeof S.creditNote>): Promise<Posted & { refund: Posted | null; credit: number }> {
  const e = await lock(tx, ctx, id);
  mustBeCompleted(e);
  const inv = await invoiced(tx, ctx, id);
  const max = inv.taxable + inv.vat;
  if (v.amount > max) throw new AppError("OVER_INVOICE", `The event was billed ${rs(max)} in total. The credit note cannot be more than that.`);
  const acc = await systemAccounts(tx, ctx);
  const vat = v.amount === max ? inv.vat : Math.round((v.amount * inv.vat) / max);
  const { receivable } = await eventBalances(tx, ctx, id);
  const offDue = Math.min(receivable, v.amount);
  const credit = v.amount - offDue;
  const p = await post(tx, ctx, {
    type: "credit_note",
    date: v.date,
    eventId: id,
    payee: e.customer_name,
    reference: v.reference || e.booking_ref,
    sourceKey: v.sourceKey,
    narration: `Credit note to ${e.customer_name} – ${v.reason}`,
    lines: [
      { account: acc.income_reversal, debit: v.amount - vat },
      { account: acc.vat_output, debit: vat },
      { account: acc.receivable, credit: offDue },
      { account: acc.advances, credit },
    ],
  });
  await salesDocument(tx, ctx, "credit_note", p, v.date, e, v.amount - vat, vat, v.reason);
  await audit(tx, ctx, "Gave credit note", `${rs(v.amount)} to ${who(e)} – ${v.reason}`, "entry", p.id);
  const refund = credit && v.refundFrom ? await payBack(tx, ctx, e, { amount: credit, accountId: v.refundFrom, date: v.date, reason: v.reason, reference: v.reference }) : null;
  return { ...p, refund, credit };
}

/** Marked completed by mistake: takes the income back and holds every rupee collected as an advance again */
export async function undoComplete(tx: Tx, ctx: Ctx, id: number, v: S.In<typeof S.eventReason>): Promise<Posted> {
  const e = await lock(tx, ctx, id);
  if (e.status !== "completed") throw new AppError("NOT_COMPLETED", "This event is not completed.", 409);
  const writeOff = await tx.maybe<{ number: string }>(sql`select w.number from journal_entries w where w.tenant_id = ${ctx.tenantId} and w.event_id = ${id} and w.type = 'write_off'
    and not exists (select 1 from journal_entries r where r.tenant_id = w.tenant_id and r.reversal_of = w.id)`);
  if (writeOff) throw new AppError("HAS_WRITE_OFF", `Reverse the write-off ${writeOff.number} first.`, 409);
  const acc = await systemAccounts(tx, ctx);
  // whatever this event has put into income and VAT so far, including later credit notes and extra charges
  const nets = await tx.many<{ account: number; net: number }>(sql`
    select l.account_id as account, sum(l.credit - l.debit)::bigint as net from journal_lines l join accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id
    where l.tenant_id = ${ctx.tenantId} and l.event_id = ${id} and a.system_key in ('income_hall', 'income_catering', 'income_service', 'income_reversal', 'vat_output')
    group by l.account_id having sum(l.credit - l.debit) <> 0 order by l.account_id`);
  const total = nets.reduce((a, n) => a + n.net, 0);
  const { receivable } = await eventBalances(tx, ctx, id);
  const inv = await invoiced(tx, ctx, id);
  const date = v.date ?? todayFor(ctx);
  const lines: LineIn[] = nets.map((n) => (n.net > 0 ? { account: n.account, debit: n.net } : { account: n.account, credit: -n.net }));
  const p = await post(tx, ctx, {
    type: "income_undo",
    date,
    eventId: id,
    payee: e.customer_name,
    reference: e.booking_ref,
    sourceKey: `event:${id}:undo:${e.recognition_no}`,
    narration: `Completion of ${e.event_type} for ${e.customer_name} undone – ${v.reason}`,
    lines: [...lines, { account: acc.receivable, credit: receivable }, { account: acc.advances, credit: total - receivable }],
  });
  await salesDocument(tx, ctx, "credit_note", p, date, e, inv.taxable, inv.vat, v.reason);
  await tx.run(sql`update events set status = 'confirmed', updated_at = now() where tenant_id = ${ctx.tenantId} and id = ${id}`);
  await audit(tx, ctx, "Undid completion", `${who(e)} – ${v.reason}`, "event", id);
  return p;
}

// ---------- cancellation, refunds, write-offs ----------

export async function cancel(tx: Tx, ctx: Ctx, id: number, reason: string): Promise<{ held: number }> {
  const e = await lock(tx, ctx, id);
  const { advances } = await eventBalances(tx, ctx, id);
  if (e.status === "cancelled") return { held: advances };
  if (e.status === "completed") throw new AppError("EVENT_COMPLETED", "This event is completed. Undo the completion first, then cancel.", 409);
  await tx.run(sql`update events set status = 'cancelled', updated_at = now() where tenant_id = ${ctx.tenantId} and id = ${id}`);
  await audit(tx, ctx, "Cancelled booking", `${who(e)} – ${reason}${advances ? `. ${rs(advances)} still held` : ""}`, "event", id);
  return { held: advances };
}

/**
 * Cancel as the front desk does it: one step, one reason. What the venue's terms give back is refunded, and the rest
 * of the advance is kept as a cancellation fee (or stays held, with keepRest off, for a family moving to a new date).
 * Built from the same cancel, refund and keep steps, so the books come out exactly as if they were done one by one.
 */
export async function cancelAndSettle(tx: Tx, ctx: Ctx, id: number, v: S.In<typeof S.cancelSettle>): Promise<{ held: number; refund: Posted | null; kept: Posted | null }> {
  const { held } = await cancel(tx, ctx, id, v.reason);
  if (v.refund > held) throw new AppError("OVER_HELD", `We hold ${rs(held)} for this customer. The refund cannot be more.`, 409, { held });
  const e = await lock(tx, ctx, id);
  const refund = v.refund > 0 ? await payBack(tx, ctx, e, { amount: v.refund, accountId: v.accountId!, date: v.date, reason: `Cancelled – ${v.reason}`, reference: v.reference, sourceKey: v.sourceKey && `${v.sourceKey}:refund` }) : null;
  const rest = held - v.refund;
  const kept = rest > 0 && v.keepRest ? await forfeit(tx, ctx, id, { amount: rest, date: v.date, reason: `Cancellation fee – ${v.reason}` }) : null;
  return { held, refund, kept };
}

export async function reinstate(tx: Tx, ctx: Ctx, id: number, reason: string): Promise<{ id: number }> {
  const e = await lock(tx, ctx, id);
  if (e.status !== "cancelled") throw new AppError("NOT_CANCELLED", "This event is not cancelled.", 409);
  // the hall may have been given to someone else since
  await claim(tx, ctx, { hallId: e.hall_id, hall: e.hall, shift: e.shift }, e.event_date, id);
  // an advance kept as a cancellation charge belongs to the customer again, so it counts towards the bill
  const kept = await tx.many<{ id: number }>(sql`select id from journal_entries j where tenant_id = ${ctx.tenantId} and event_id = ${id} and type = 'forfeit' and not exists (select 1 from journal_entries r where r.tenant_id = j.tenant_id and r.reversal_of = j.id) order by id`);
  for (const k of kept) await reverse(tx, ctx, k.id, { reason: `Event brought back – ${reason}` });
  await tx.run(sql`update events set status = 'confirmed', hold_until = null, updated_at = now() where tenant_id = ${ctx.tenantId} and id = ${id}`);
  await audit(tx, ctx, "Brought back booking", `${who(e)} – ${reason}`, "event", id);
  return { id };
}

export async function refund(tx: Tx, ctx: Ctx, id: number, v: S.In<typeof S.refund>): Promise<Posted> {
  return payBack(tx, ctx, await lock(tx, ctx, id), v);
}

async function payBack(tx: Tx, ctx: Ctx, e: EventRow, v: Omit<S.In<typeof S.refund>, "reference"> & { reference?: string }): Promise<Posted> {
  const { advances } = await eventBalances(tx, ctx, e.id);
  if (v.amount > advances)
    throw new AppError(
      "OVER_HELD",
      e.status === "completed" ? "The event is completed, so this money is already income. Give a credit note instead; it can pay the refund too." : `We hold ${rs(advances)} for this customer. The refund cannot be more.`,
      409,
      { held: advances },
    );
  const from = await moneyAccount(tx, ctx, v.accountId);
  const acc = await systemAccounts(tx, ctx);
  const p = await post(tx, ctx, {
    type: "refund",
    date: v.date,
    eventId: e.id,
    payee: e.customer_name,
    method: from.profile === "Cash" ? "Cash" : from.name,
    reference: v.reference,
    sourceKey: v.sourceKey,
    narration: `Refund to ${e.customer_name} – ${v.reason}`,
    lines: [{ account: acc.advances, debit: v.amount }, { account: from.id, credit: v.amount }],
  });
  await audit(tx, ctx, "Refunded customer", `${rs(v.amount)} to ${who(e)} from ${from.name} – ${v.reason}`, "entry", p.id);
  return p;
}

/** Cancelled event: the part of the advance the venue keeps becomes income */
export async function forfeit(tx: Tx, ctx: Ctx, id: number, v: S.In<typeof S.eventAmountReason>): Promise<Posted> {
  const e = await lock(tx, ctx, id);
  if (e.status !== "cancelled") throw new AppError("NOT_CANCELLED", "An advance can only be kept after the event is cancelled.", 409);
  const { advances } = await eventBalances(tx, ctx, id);
  if (v.amount > advances) throw new AppError("OVER_HELD", `We hold ${rs(advances)} for this customer.`, 409, { held: advances });
  const acc = await systemAccounts(tx, ctx);
  const p = await post(tx, ctx, {
    type: "forfeit",
    date: v.date,
    eventId: id,
    payee: e.customer_name,
    reference: e.booking_ref,
    narration: `Advance kept from ${e.customer_name} – ${v.reason}`,
    lines: [{ account: acc.advances, debit: v.amount }, { account: acc.cancellation, credit: v.amount }],
  });
  await audit(tx, ctx, "Kept advance", `${rs(v.amount)} from ${who(e)} – ${v.reason}`, "entry", p.id);
  return p;
}

/** The customer will never pay: the due becomes a loss */
export async function writeOff(tx: Tx, ctx: Ctx, id: number, v: S.In<typeof S.eventAmountReason>): Promise<Posted> {
  const e = await lock(tx, ctx, id);
  const { receivable } = await eventBalances(tx, ctx, id);
  if (v.amount > receivable) throw new AppError("OVER_DUE", `The customer owes ${rs(receivable)}.`, 409);
  const acc = await systemAccounts(tx, ctx);
  const p = await post(tx, ctx, {
    type: "write_off",
    date: v.date,
    eventId: id,
    payee: e.customer_name,
    reference: e.booking_ref,
    narration: `Due from ${e.customer_name} written off – ${v.reason}`,
    lines: [{ account: acc.bad_debts, debit: v.amount }, { account: acc.receivable, credit: v.amount }],
  });
  await audit(tx, ctx, "Wrote off due", `${rs(v.amount)} from ${who(e)} – ${v.reason}`, "entry", p.id);
  return p;
}
