import { randomInt } from "node:crypto";
import { bsToISO, toBS, todayNepal } from "@/shared/dates";
import { roleCan } from "@/shared/permissions";
import type * as S from "@/shared/schemas";
import { hashPassword, sha256, startSession } from "./auth";
import { anonymous, sql, type Ctx, type Tx } from "./db";
import { AppError } from "./errors";
import { audit, ensureToday } from "./ledger";
import { createChart } from "./setup";

// How a venue comes to the service, and how people come to a venue.

/** Days a new venue can try everything. Set TRIAL_DAYS to change it; venues already here keep theirs. */
export const trialDays = () => {
  const n = Number(process.env.TRIAL_DAYS);
  return Number.isInteger(n) && n > 0 && n <= 365 ? n : 30;
};
export const signUpOpen = () => process.env.SIGNUP !== "closed";

/** The books of a new venue start with this Nepali month. It can be changed until something is posted. */
const firstDay = () => {
  const now = toBS(todayNepal());
  return bsToISO(now.year, now.month, 1);
};

/** What every new venue needs before its first page can open: its accounts, tax rates and months */
async function furnish(tx: Tx, tenantId: number, user: { id: number | null; name: string }, venue: string) {
  await tx.run(sql`select set_config('app.tenant_id', ${String(tenantId)}, true)`);
  if (await tx.maybe(sql`select 1 from accounts where tenant_id = ${tenantId} limit 1`)) return; // pressed twice
  const ctx: Ctx = { tenantId, userId: user.id, userName: user.name, role: "Owner", can: (p) => roleCan("Owner", p) };
  await createChart(tx, tenantId);
  await ensureToday(tx, ctx);
  await audit(tx, ctx, "Opened the venue", venue, "venue", tenantId);
}

const HAS_LOGIN = "This phone already has a login.";
const hasLogin = (more: string) => new AppError("HAS_LOGIN", `${HAS_LOGIN} ${more}`, 409, { fields: { phone: `${HAS_LOGIN} ${more}` } });

/** A new person with a new venue. `source` is where the request came from, only to stop somebody opening accounts by the hundred. */
export async function signUp(v: S.In<typeof S.signUp>, source: string, userAgent: string) {
  if (!signUpOpen()) throw new AppError("SIGNUP_CLOSED", "New accounts are opened by our team. Please call us.", 403);
  const allowed = await anonymous((tx) => tx.one<{ ok: boolean }>(sql`select app.signup_allowed(${sha256(`sign-up ${source}`)}) as ok`));
  if (!allowed.ok) throw new AppError("TOO_MANY", "Too many accounts were tried from this connection. Wait an hour and try again.", 429);
  const hash = await hashPassword(v.password);
  const made = await anonymous(async (tx) => {
    const r = await tx.maybe<{ user_id: number; tenant_id: number }>(sql`select * from app.auth_sign_up(${v.name}, ${v.phone}, ${hash}, ${v.venueName}, ${v.city}, ${v.vatRegistered}, ${firstDay()}, ${trialDays()})`);
    if (r) await furnish(tx, r.tenant_id, { id: r.user_id, name: v.name }, v.venueName);
    return r;
  });
  if (!made) throw hasLogin("Sign in with it, then choose “Add another venue” in the menu under your name.");
  return startSession(made.user_id, userAgent);
}

/** Another venue for somebody who is signed in. Their session moves to it. */
export async function openVenue(token: string, person: { id: number; name: string }, v: S.In<typeof S.openVenue>): Promise<{ id: number }> {
  return anonymous(async (tx) => {
    const r = await tx.one<{ id: number | null }>(sql`select app.auth_open_venue(${sha256(token)}, ${v.venueName}, ${v.city}, ${v.vatRegistered}, ${firstDay()}, ${trialDays()}) as id`);
    if (!r.id) throw new AppError("SIGNED_OUT", "Please sign in again.", 401);
    await furnish(tx, r.id, person, v.venueName);
    return { id: r.id };
  });
}

/** The same, done by the team for an owner on the phone. The password is shown once, to be read out. */
export async function openVenueFor(token: string, v: S.In<typeof S.openVenueFor>): Promise<{ id: number; password: string }> {
  const password = readable();
  const hash = await hashPassword(password);
  return anonymous(async (tx) => {
    const r = await tx.one<{ id: number | null }>(sql`select app.service_open_venue(${sha256(token)}, ${v.name}, ${v.phone}, ${hash}, ${v.venueName}, ${v.city}, ${v.vatRegistered}, ${firstDay()}, ${trialDays()}) as id`);
    if (!r.id) throw hasLogin("Its owner can add a venue after signing in, in the menu under their name.");
    await furnish(tx, r.id, { id: null, name: v.name }, v.venueName);
    return { id: r.id, password };
  });
}

/** Easy to read out over the phone: no 0/O, 1/l */
export const readable = () => Array.from({ length: 12 }, (_, i) => (i && i % 4 === 0 ? "-" : "") + "abcdefghjkmnpqrstuvwxyz23456789"[randomInt(31)]).join("");

// ---------- joining a venue with a code ----------

export const INVITE_DAYS = 7;
export const joinCode = () => String(randomInt(1e8)).padStart(8, "0");
export const codeHash = (code: string) => sha256(`join ${code}`);

export async function join(token: string, code: string) {
  const { said } = await anonymous((tx) => tx.one<{ said: string }>(sql`select app.auth_join(${sha256(token)}, ${codeHash(code)}) as said`));
  if (said === "joined") return;
  if (said === "signed out") throw new AppError("SIGNED_OUT", "Please sign in again.", 401);
  if (said === "locked") throw new AppError("LOCKED", "Too many wrong codes. Wait 15 minutes and try again.", 429);
  if (said === "own password") throw new AppError("OWN_PASSWORD", "Choose your own password first. The one you use now was given to you by another venue.", 409);
  const wrong = "This code does not work for your login. Check it, or ask the owner for a new one.";
  throw new AppError("BAD_CODE", wrong, 404, { fields: { code: wrong } });
}
