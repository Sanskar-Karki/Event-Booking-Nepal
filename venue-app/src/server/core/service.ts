import { formatBS, todayNepal } from "@/shared/dates";
import { rs } from "@/shared/money";
import type * as S from "@/shared/schemas";
import { hashPassword, sha256 } from "./auth";
import { anonymous, sql } from "./db";
import { AppError, notFound } from "./errors";
import { readable } from "./signup";

// The pages of the team that runs the service: which venues there are, and until when each one is paid for.
// Every query is a database function that checks the session first and gives back no customer's name and no amount from the books.

export interface ServiceVenue {
  id: number;
  name: string;
  city: string;
  phone: string;
  created_at: string;
  plan: "trial" | "paid";
  plan_until: string | null;
  paused_at: string | null;
  open: boolean;
  owner_name: string | null;
  owner_phone: string | null;
  people: number;
  bookings: number;
  entries: number;
  last_entry: string | null;
}

export const venueList = async (token: string) => ({ today: todayNepal(), venues: await anonymous((tx) => tx.many<ServiceVenue>(sql`select * from app.service_venues(${sha256(token)})`)) });

export async function venue(token: string, id: number) {
  const t = sha256(token);
  return anonymous(async (tx) => {
    const v = await tx.maybe<ServiceVenue>(sql`select * from app.service_venues(${t}, ${id})`);
    if (!v) throw notFound("This venue");
    return {
      today: todayNepal(),
      venue: v,
      people: await tx.many<{ id: number; name: string; phone: string; role: string; last_seen: string | null }>(sql`select * from app.service_people(${t}, ${id})`),
      payments: await tx.many<{ id: number; paid_on: string; amount: number; covers_until: string; note: string; created_by_name: string }>(sql`select * from app.service_payments(${t}, ${id})`),
      history: await tx.many<{ id: number; at: string; user_name: string; action: string; summary: string }>(sql`select * from app.service_history(${t}, ${id})`),
    };
  });
}

const until = (day: string | null) => (day ? `until ${formatBS(day)}` : "without an end");

export async function setPlan(token: string, id: number, v: S.In<typeof S.plan>) {
  const r = await anonymous((tx) => tx.one<{ ok: boolean }>(sql`select app.service_set_plan(${sha256(token)}, ${id}, ${v.kind}, ${v.until}, ${`${v.kind === "trial" ? "Trial" : "Paid"} ${until(v.until)}`}) as ok`));
  if (!r.ok) throw notFound("This venue");
}

export async function addPayment(token: string, id: number, v: S.In<typeof S.planPayment>) {
  if (v.paidOn > todayNepal()) throw new AppError("FUTURE_DATE", "The date is in the future.", 422, { fields: { paidOn: "This day has not come yet" } });
  const r = await anonymous((tx) => tx.one<{ id: number | null }>(sql`select app.service_pay(${sha256(token)}, ${id}, ${v.paidOn}, ${v.amount}, ${v.until}, ${v.note}, ${`${rs(v.amount)} on ${formatBS(v.paidOn)}, ${until(v.until)}`}) as id`));
  if (!r.id) throw notFound("This venue");
}

export async function removePayment(token: string, id: number) {
  const r = await anonymous((tx) => tx.one<{ id: number | null }>(sql`select app.service_unpay(${sha256(token)}, ${id}, ${"Entered by mistake"}) as id`));
  if (!r.id) throw notFound("This payment");
}

export async function pause(token: string, id: number, v: S.In<typeof S.pause>) {
  const r = await anonymous((tx) => tx.one<{ ok: boolean }>(sql`select app.service_pause(${sha256(token)}, ${id}, ${v.paused}, ${v.reason || (v.paused ? "New entries stopped" : "New entries are possible again")}) as ok`));
  if (!r.ok) throw new AppError("NO_CHANGE", v.paused ? "This venue is paused already." : "This venue is not paused.", 409);
}

/** For an owner who forgot theirs and has called. Shown once, to be read out to them. */
export async function ownerPassword(token: string, id: number, userId: number): Promise<{ name: string; password: string }> {
  const password = readable();
  const hash = await hashPassword(password);
  const r = await anonymous((tx) => tx.one<{ name: string | null }>(sql`select app.service_set_password(${sha256(token)}, ${id}, ${userId}, ${hash}) as name`));
  if (!r.name) throw new AppError("NOT_OWNER", "Only an owner gets a new password here. Staff get theirs from the owner.", 409);
  return { name: r.name, password };
}
