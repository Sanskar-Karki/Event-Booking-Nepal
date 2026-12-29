import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { roleCan, type Role } from "@/shared/permissions";
import { plainPhone } from "@/shared/phone";
import { anonymous, sql, type Ctx } from "./db";
import { AppError } from "./errors";

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const PARAMS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const SESSION_DAYS = 14;
export const COOKIE = "mandap_session";

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  return `s1$${salt.toString("base64")}$${(await scryptAsync(pw.normalize("NFKC"), salt, 32, PARAMS)).toString("base64")}`;
}
async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [, salt, hash] = stored.split("$");
  const want = Buffer.from(hash, "base64");
  const got = await scryptAsync(pw.normalize("NFKC"), Buffer.from(salt, "base64"), want.length, PARAMS);
  return timingSafeEqual(want, got);
}
// Checked when the login does not exist, so response time does not reveal who has an account
const DUMMY = `s1$${Buffer.alloc(16).toString("base64")}$${Buffer.alloc(32).toString("base64")}`;

/** People type their phone in many ways; an email address stays as it is */
const loginName = (s: string) => (s.includes("@") ? s.trim() : plainPhone(s));

export async function signIn(login: string, password: string, userAgent: string): Promise<{ token: string; maxAge: number }> {
  const id = loginName(login);
  const u = await anonymous((tx) => tx.maybe<{ id: number; password_hash: string; locked: boolean }>(sql`select * from app.auth_user(${id})`));
  if (u?.locked) throw new AppError("LOCKED", "Too many wrong attempts. Wait 15 minutes and try again.", 429);
  const ok = (await verifyPassword(password, u?.password_hash ?? DUMMY)) && !!u;
  await anonymous((tx) => tx.run(sql`select app.auth_record_attempt(${id}, ${ok})`));
  if (!ok) throw new AppError("BAD_LOGIN", "That phone/email and password do not match.", 401);
  return startSession(u.id, userAgent);
}

/** Which of these phones have a login: for the sample ones on the sign-in page */
export const known = (phones: string[]) =>
  anonymous(async (tx) => {
    const found: string[] = [];
    for (const p of phones) if (await tx.maybe(sql`select id from app.auth_user(${p})`)) found.push(p);
    return found;
  });

/** Opens the venue the person was at last. Somebody without a venue is signed in too, and sees the page that asks for one. */
export async function startSession(userId: number, userAgent: string): Promise<{ token: string; maxAge: number }> {
  const token = randomBytes(32).toString("base64url");
  await anonymous((tx) => tx.run(sql`select app.auth_start_session(${userId}, ${sha256(token)}, ${userAgent}, ${SESSION_DAYS})`));
  return { token, maxAge: SESSION_DAYS * 86400 };
}

export const signOut = (token: string) => anonymous((tx) => tx.run(sql`select app.auth_end_session(${sha256(token)})`));

export async function sessionCtx(token: string | undefined): Promise<Ctx | null> {
  if (!token) return null;
  const s = await anonymous((tx) => tx.maybe<{ user_id: number; name: string; tenant_id: number; role: Role; open: boolean }>(sql`select * from app.auth_session(${sha256(token)})`));
  return s && { tenantId: s.tenant_id, userId: s.user_id, userName: s.name, role: s.role, can: (p) => roleCan(s.role, p), readOnly: !s.open };
}

export interface Person {
  id: number;
  name: string;
  phone: string;
  /** Somebody else chose their password */
  passwordGiven: boolean;
  /** On the team that runs the service */
  service: boolean;
}
/** Who is signed in, whether or not they are at a venue */
export async function person(token: string | undefined): Promise<Person | null> {
  if (!token) return null;
  const p = await anonymous((tx) => tx.maybe<{ user_id: number; name: string; phone: string; password_given: boolean; service: boolean }>(sql`select * from app.auth_person(${sha256(token)})`));
  return p && { id: p.user_id, name: p.name, phone: p.phone, passwordGiven: p.password_given, service: p.service };
}

/** Wrong guesses count towards the same lock as signing in, so an open screen cannot be used to guess the password */
export async function changePassword(token: string, current: string, next: string) {
  const s = await person(token);
  if (!s) throw new AppError("SIGNED_OUT", "Please sign in.", 401);
  const u = await anonymous((tx) => tx.one<{ password_hash: string; locked: boolean }>(sql`select * from app.auth_user(${s.phone})`));
  if (u.locked) throw new AppError("LOCKED", "Too many wrong attempts. Wait 15 minutes and try again.", 429);
  const ok = await verifyPassword(current, u.password_hash);
  await anonymous((tx) => tx.run(sql`select app.auth_record_attempt(${s.phone}, ${ok})`));
  const wrong = "That is not the password you use now.";
  if (!ok) throw new AppError("BAD_PASSWORD", wrong, 400, { fields: { current: wrong } });
  const hash = await hashPassword(next);
  await anonymous((tx) => tx.run(sql`select app.auth_set_password(${sha256(token)}, ${hash})`));
}

export const venues = (token: string) =>
  anonymous((tx) => tx.many<{ id: number; name: string; city: string; role: Role }>(sql`select * from app.auth_venues(${sha256(token)})`));

export async function switchVenue(token: string, tenantId: number) {
  const r = await anonymous((tx) => tx.one<{ ok: boolean }>(sql`select app.auth_switch_venue(${sha256(token)}, ${tenantId}) as ok`));
  if (!r.ok) throw new AppError("FORBIDDEN", "You do not work at that venue.", 403);
}

// ---------- keys for other systems (the booking system) ----------

/** A connected system may sync events and payments. It cannot read the books, reverse anything or change settings. */
const API_CAN = new Set(["bookings.view", "bookings.add", "events.view", "events.manage", "money.collect", "refunds"]);

export const newApiKey = () => `mk_${randomBytes(24).toString("base64url")}`;

export async function apiKeyCtx(key: string): Promise<Ctx | null> {
  if (!key.startsWith("mk_")) return null;
  const k = await anonymous((tx) => tx.maybe<{ key_id: number; tenant_id: number; name: string; open: boolean }>(sql`select * from app.auth_api_key(${sha256(key)})`));
  return k && { tenantId: k.tenant_id, userId: null, userName: k.name, role: "Manager", can: (p) => API_CAN.has(p), readOnly: !k.open };
}
