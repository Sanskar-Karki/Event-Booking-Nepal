import type * as S from "@/shared/schemas";
import { sql, type Ctx, type Tx } from "../../core/db";
import { AppError, notFound } from "../../core/errors";
import { audit } from "../../core/ledger";

// What the venue sells: its halls, its menus and its services, and the rules it books by.

export interface HallRow {
  id: number;
  name: string;
  kind: string;
  /** 0 when the venue has not written it down */
  capacity: number;
  morning: number;
  evening: number;
  whole_day: number;
  active: boolean;
}

/** The kitchen sees which hall and how big, not what it costs */
const prices = (ctx: Ctx) => (ctx.can("events.view") ? sql`h.morning, h.evening, h.whole_day` : sql`0::bigint as morning, 0::bigint as evening, 0::bigint as whole_day`);

export const halls = (tx: Tx, ctx: Ctx) => tx.many<HallRow>(sql`select h.id, h.name, h.kind, h.capacity, ${prices(ctx)}, h.active from halls h where h.tenant_id = ${ctx.tenantId} order by h.active desc, h.sort, h.id`);

/** Halls to draw for a stretch of days: the ones on sale, and any other that still has a booking in it */
export const hallsFor = (tx: Tx, ctx: Ctx, from: string, to: string) =>
  tx.many<HallRow>(sql`select h.id, h.name, h.kind, h.capacity, ${prices(ctx)}, h.active from halls h where h.tenant_id = ${ctx.tenantId}
    and (h.active or exists (select 1 from events e where e.tenant_id = h.tenant_id and e.hall_id = h.id and e.event_date between ${from} and ${to} and e.status <> 'cancelled')) order by h.sort, h.id`);

export async function saveHall(tx: Tx, ctx: Ctx, v: S.In<typeof S.hall>, id?: number): Promise<{ id: number }> {
  if (id) {
    const old = await tx.maybe<{ name: string }>(sql`select name from halls where tenant_id = ${ctx.tenantId} and id = ${id} for update`);
    if (!old) throw notFound("This hall");
    await tx.run(sql`update halls set name = ${v.name}, kind = ${v.kind}, capacity = ${v.capacity}, morning = ${v.morning}, evening = ${v.evening}, whole_day = ${v.wholeDay}, active = ${v.active} where tenant_id = ${ctx.tenantId} and id = ${id}`);
    if (old.name !== v.name) await tx.run(sql`update events set hall = ${v.name} where tenant_id = ${ctx.tenantId} and hall_id = ${id}`);
    await audit(tx, ctx, "Changed hall", old.name === v.name ? v.name : `${old.name} → ${v.name}`, "hall", id, v);
    return { id };
  }
  const h = await tx.one<{ id: number }>(sql`insert into halls (tenant_id, name, kind, capacity, morning, evening, whole_day, active, sort)
    values (${ctx.tenantId}, ${v.name}, ${v.kind}, ${v.capacity}, ${v.morning}, ${v.evening}, ${v.wholeDay}, ${v.active}, (select coalesce(max(sort), 0) + 1 from halls where tenant_id = ${ctx.tenantId})) returning id`);
  // bookings that already named this hall now take it on the calendar; where two ask for the same time, the first one has it
  await tx.run(sql`update events e set hall_id = ${h.id}, hall = ${v.name} where e.tenant_id = ${ctx.tenantId} and e.hall_id is null and lower(trim(e.hall)) = lower(${v.name})
    and not exists (select 1 from events o where o.tenant_id = e.tenant_id and o.hall_id is null and lower(trim(o.hall)) = lower(${v.name}) and o.event_date = e.event_date and o.status <> 'cancelled' and o.slot && e.slot and o.id < e.id)`);
  await audit(tx, ctx, "Added hall", v.name, "hall", h.id, v);
  return h;
}

/** The order the halls are listed in, on the calendar and everywhere else */
export async function orderHalls(tx: Tx, ctx: Ctx, ids: number[]): Promise<{ ok: true }> {
  await tx.run(sql`update halls h set sort = o.n from unnest(${ids}::bigint[]) with ordinality as o (id, n) where h.tenant_id = ${ctx.tenantId} and h.id = o.id`);
  return { ok: true };
}

// ---------- price list ----------

export interface PriceRow {
  id: number;
  kind: "menu" | "service";
  name: string;
  /** A menu: for one guest. A service: for the event */
  price: number;
  details: string;
  active: boolean;
}

export const priceList = (tx: Tx, ctx: Ctx) => tx.many<PriceRow>(sql`select id, kind, name, price, details, active from price_items where tenant_id = ${ctx.tenantId} order by kind, active desc, case kind when 'menu' then price end, sort, id`);

export async function savePrice(tx: Tx, ctx: Ctx, v: S.In<typeof S.priceItem>, id?: number): Promise<{ id: number }> {
  if (v.kind === "menu" && v.price <= 0) throw new AppError("NO_PRICE", "Enter the price for one guest.");
  const r = id
    ? await tx.maybe<{ id: number }>(sql`update price_items set name = ${v.name}, price = ${v.price}, details = ${v.details}, active = ${v.active} where tenant_id = ${ctx.tenantId} and id = ${id} and kind = ${v.kind} returning id`)
    : await tx.one<{ id: number }>(sql`insert into price_items (tenant_id, kind, name, price, details, active, sort)
        values (${ctx.tenantId}, ${v.kind}, ${v.name}, ${v.price}, ${v.details}, ${v.active}, (select coalesce(max(sort), 0) + 1 from price_items where tenant_id = ${ctx.tenantId})) returning id`);
  if (!r) throw notFound(v.kind === "menu" ? "This menu" : "This service");
  await audit(tx, ctx, `${id ? "Changed" : "Added"} ${v.kind}`, v.name, "price_item", r.id, v);
  return r;
}

// ---------- the rules ----------

export interface BookingRules {
  wedding_extra_bp: number;
  advance_bp: number;
  hold_days: number;
}
export const rules = (tx: Tx, ctx: Ctx) => tx.one<BookingRules>(sql`select wedding_extra_bp, advance_bp, hold_days from tenants where id = ${ctx.tenantId}`);

export async function saveRules(tx: Tx, ctx: Ctx, v: S.In<typeof S.bookingRules>): Promise<{ ok: true }> {
  await tx.run(sql`update tenants set wedding_extra_bp = ${v.weddingExtraBp}, advance_bp = ${v.advanceBp}, hold_days = ${v.holdDays} where id = ${ctx.tenantId}`);
  await audit(tx, ctx, "Changed booking rules", `Wedding dates +${v.weddingExtraBp / 100}%, advance ${v.advanceBp / 100}%, holds ${v.holdDays} days`, "venue", ctx.tenantId, v);
  return { ok: true };
}
