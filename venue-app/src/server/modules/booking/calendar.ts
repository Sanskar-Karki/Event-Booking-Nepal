import { daysBetween, formatBS } from "@/shared/dates";
import type * as S from "@/shared/schemas";
import { empty, sql, type Ctx, type Tx } from "../../core/db";
import { AppError } from "../../core/errors";
import { audit, todayFor } from "../../core/ledger";
import { eventMoney, like, phoneLike } from "../../core/lists";
import { hallsFor, rules, type HallRow } from "./halls";

// The register: which hall is taken, when, by whom. The kitchen reads it too, so prices and phone numbers
// are only sent to people who may see what customers owe.

export interface CalendarBooking {
  id: number;
  booking_ref: string;
  customer_name: string;
  customer_phone: string;
  event_type: string;
  event_date: string;
  shift: string;
  hall_id: number | null;
  hall: string;
  guests: number;
  status: "tentative" | "confirmed" | "completed";
  hold_until: string | null;
  menu: string;
  /** Whether the food comes from the venue. The menu may still be open */
  food: boolean;
  services: string[];
  notes: string;
  total: number;
  /** What the family still has to pay */
  due: number;
}
export interface CalendarDay {
  day: string;
  wedding: boolean;
  note: string;
}
export interface CalendarData {
  today: string;
  from: string;
  to: string;
  halls: HallRow[];
  bookings: CalendarBooking[];
  days: CalendarDay[];
  /** For the kitchen: what is in each menu that is booked */
  menus: { name: string; details: string }[];
  weddingExtraBp: number;
}

export async function calendar(tx: Tx, ctx: Ctx, from: string, to: string): Promise<CalendarData> {
  if (daysBetween(from, to) > 100) throw new AppError("INVALID", "Ask for at most 100 days at a time.", 400);
  const money = ctx.can("events.view");
  const bookings = await tx.many<CalendarBooking>(sql`
      select e.id, e.booking_ref, e.customer_name, ${money ? sql`e.customer_phone` : sql`''`} as customer_phone, e.event_type, e.event_date, e.shift, e.hall_id, e.hall, e.guests, e.status, e.hold_until, e.menu, (e.catering_amount > 0 or e.menu <> '') as food, e.notes,
        array(select s ->> 'name' from jsonb_array_elements(e.services) s) as services,
        ${money ? sql`e.total, (case e.status when 'completed' then m.receivable when 'confirmed' then greatest(e.total - m.advances, 0) else e.total end)::bigint` : sql`0::bigint as total, 0::bigint`} as due
      from events e ${money ? eventMoney : empty} left join halls h on h.tenant_id = e.tenant_id and h.id = e.hall_id
      where e.tenant_id = ${ctx.tenantId} and e.event_date between ${from} and ${to} and e.status <> 'cancelled'
      order by e.event_date, e.slot, h.sort, e.id`);
  return {
    today: todayFor(ctx),
    from,
    to,
    halls: await hallsFor(tx, ctx, from, to),
    bookings,
    menus: money ? [] : await tx.many<{ name: string; details: string }>(sql`select name, details from price_items where tenant_id = ${ctx.tenantId} and kind = 'menu' and details <> '' and name = any(${[...new Set(bookings.map((b) => b.menu))]}::text[])`),
    days: await tx.many<CalendarDay>(sql`select day, wedding, note from calendar_days where tenant_id = ${ctx.tenantId} and day between ${from} and ${to} and (wedding or note <> '') order by day`),
    weddingExtraBp: money ? (await rules(tx, ctx)).wedding_extra_bp : 0,
  };
}

/** Marks a wedding date, or writes a note on a day */
export async function markDay(tx: Tx, ctx: Ctx, v: S.In<typeof S.calendarDay>): Promise<{ ok: true }> {
  await tx.run(sql`insert into calendar_days (tenant_id, day, wedding, note) values (${ctx.tenantId}, ${v.day}, ${v.wedding}, ${v.note}) on conflict (tenant_id, day) do update set wedding = excluded.wedding, note = excluded.note`);
  await audit(tx, ctx, "Marked a day", `${formatBS(v.day)}: ${[v.wedding ? "wedding date" : "", v.note].filter(Boolean).join(", ") || "mark removed"}`, "calendar_day", null, v);
  return { ok: true };
}

export interface CustomerHit {
  name: string;
  phone: string;
  pan: string;
  /** How many bookings they have made here */
  n: number;
  last_date: string;
  last_type: string;
}

/** Families who have booked before, so their name and number are typed once */
export function customers(tx: Tx, ctx: Ctx, q: string): Promise<CustomerHit[]> {
  return tx.many<CustomerHit>(sql`
    select customer_name as name, customer_phone as phone, customer_pan as pan, n, event_date as last_date, event_type as last_type from (
      select distinct on (who) customer_name, customer_phone, customer_pan, event_date, event_type, count(*) over (partition by who) as n
      from (select *, coalesce(nullif(regexp_replace(customer_phone, '\\D', '', 'g'), ''), lower(customer_name)) as who from events where tenant_id = ${ctx.tenantId}) e
      where customer_name ilike ${like(q)} or ${phoneLike(sql`customer_phone`, q)} order by who, event_date desc) x
    order by lower(customer_name) like lower(${q}) || '%' desc, event_date desc limit 5`);
}
