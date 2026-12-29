import { createHash } from "node:crypto";
import type { z } from "zod";
import type { Permission } from "@/shared/permissions";
import { read, sql, write, type Ctx, type Tx } from "./db";
import { AppError, fromPg } from "./errors";
import { apiKeyCtx, COOKIE, person, sessionCtx } from "./auth";
import { planOf, whyClosed } from "./plan";

type Params = Record<string, string>;
export type Query = URLSearchParams;
type Result = Promise<unknown>;

interface Route {
  method: string;
  pattern: string[];
  perm: Permission | null; // null = any signed-in person
  schema: z.ZodType | null;
  run: (tx: Tx, ctx: Ctx, input: never, params: Params) => Result;
  /** Also when the venue's time is over: a printout, or taking somebody's access away */
  always?: boolean;
}
const routes: Route[] = [];

/** A read. Runs in a read-only transaction, so it cannot change anything even by mistake. */
export function get(path: string, perm: Permission | null, run: (tx: Tx, ctx: Ctx, q: Query, p: Params) => Result) {
  routes.push({ method: "GET", pattern: path.split("/").filter(Boolean), perm, schema: null, run: run as Route["run"] });
}
/** A change. All of it is saved, or none of it. Refused once the venue's trial or paid time is over, unless it is `always` allowed. */
export function change<S extends z.ZodType>(method: "POST" | "PUT" | "DELETE", path: string, perm: Permission, schema: S, run: (tx: Tx, ctx: Ctx, v: z.output<S>, p: Params) => Result, opts: { always?: boolean } = {}) {
  routes.push({ method, pattern: path.split("/").filter(Boolean), perm, schema, run: run as Route["run"], ...opts });
}

function find(method: string, parts: string[]): { route: Route; params: Params } | "method" | null {
  let other = false;
  for (const route of routes) {
    if (route.pattern.length !== parts.length) continue;
    const params: Params = {};
    const hit = route.pattern.every((s, i) => (s[0] === ":" ? ((params[s.slice(1)] = parts[i]), /^\d{1,15}$/.test(parts[i])) : s === parts[i]));
    if (!hit) continue;
    if (route.method === method) return { route, params };
    other = true;
  }
  return other ? "method" : null;
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });

export function cookie(req: Request, name = COOKIE): string | undefined {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
}

/** Another website must not be able to make a signed-in browser post into the books */
export function assertSameSite(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  if (site ? site === "same-origin" : hostOf(req.headers.get("origin")) === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"))) return;
  throw new AppError("CROSS_SITE", "This request came from another website.", 403);
}
/** Where a request comes from, as the hosting's proxy or the server itself wrote it down */
export const address = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
const hostOf = (u: string | null) => {
  try {
    return u ? new URL(u).host : null;
  } catch {
    return null;
  }
};

export async function body(req: Request): Promise<unknown> {
  const text = await req.text();
  if (text.length > 8_000_000) throw new AppError("TOO_LARGE", "That file is too large.", 413);
  if (!text) return {};
  if (!req.headers.get("content-type")?.includes("application/json")) throw new AppError("BAD_REQUEST", "Send JSON.", 415);
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError("BAD_REQUEST", "The request could not be read.", 400);
  }
}

export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const fields = Object.fromEntries(r.error.issues.map((i) => [i.path.join("."), i.message]));
  throw new AppError("INVALID", r.error.issues[0].message, 422, { fields });
}

/**
 * Safe retries. The caller sends the same Idempotency-Key when it repeats a request (double click, lost connection).
 * The key is saved in the same transaction as the posting, so either both exist or neither does.
 */
async function once(tx: Tx, ctx: Ctx, key: string | null, fingerprint: string, run: () => Result): Promise<unknown> {
  if (!key) return run();
  if (key.length < 8 || key.length > 200) throw new AppError("BAD_REQUEST", "Idempotency-Key must be 8 to 200 characters.", 400);
  const hash = createHash("sha256").update(fingerprint).digest("hex");
  const fresh = await tx.run(sql`insert into idempotency_keys (tenant_id, key, request_hash) values (${ctx.tenantId}, ${key}, ${hash}) on conflict do nothing`);
  if (!fresh) {
    const old = await tx.one<{ request_hash: string; response: unknown }>(sql`select request_hash, response from idempotency_keys where tenant_id = ${ctx.tenantId} and key = ${key}`);
    if (old.request_hash !== hash) throw new AppError("KEY_REUSED", "An earlier try at this was already saved, with different details. Check the list before saving again.", 409);
    return old.response;
  }
  const out = (await run()) ?? null;
  await tx.run(sql`update idempotency_keys set response = ${JSON.stringify(out)} where tenant_id = ${ctx.tenantId} and key = ${key}`);
  return out;
}

export async function failure(e: unknown): Promise<Response> {
  const a = e instanceof AppError ? e : fromPg(e);
  if (a) return json({ error: { code: a.code, message: a.message, ...a.detail } }, a.status);
  const ref = Math.random().toString(36).slice(2, 8);
  console.error(`[api ${ref}]`, e);
  return json({ error: { code: "SERVER", message: `Something went wrong and nothing was saved. Try again; if it repeats, quote ${ref}.` } }, 500);
}

export async function dispatch(req: Request, parts: string[]): Promise<Response> {
  try {
    const hit = find(req.method, parts);
    if (hit === null) return json({ error: { code: "NOT_FOUND", message: "No such address." } }, 404);
    if (hit === "method") return json({ error: { code: "METHOD", message: "Method not allowed." } }, 405);
    const bearer = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
    const ctx = bearer ? await apiKeyCtx(bearer) : await sessionCtx(cookie(req));
    if (!ctx) {
      if (!bearer && (await person(cookie(req)))) return json({ error: { code: "NO_VENUE", message: "You are not at a venue at the moment." } }, 403);
      return json({ error: { code: "SIGNED_OUT", message: "Please sign in again." } }, 401);
    }
    // One browser, two tabs: after switching venue in one of them, the other must not save into the wrong books
    const seen = req.headers.get("x-venue");
    if (!bearer && seen && seen !== String(ctx.tenantId)) throw new AppError("VENUE_CHANGED", "Another venue is open in this browser now. Nothing was saved.", 409);
    const { route, params } = hit;
    if (bearer ? route.perm === null || !ctx.can(route.perm) : route.perm && !ctx.can(route.perm)) return json({ error: { code: "FORBIDDEN", message: `Your role (${bearer ? "connected system" : ctx.role}) cannot do this. Ask the owner if you need access.` } }, 403);
    const run = route.run as (tx: Tx, ctx: Ctx, input: unknown, p: Params) => Result;
    if (req.method === "GET") {
      const out = await read(ctx, (tx) => run(tx, ctx, new URL(req.url).searchParams, params));
      return out instanceof Response ? out : json(out);
    }
    if (!bearer) assertSameSite(req);
    if (ctx.readOnly && !route.always) throw new AppError("READ_ONLY", `${whyClosed(await read(ctx, (tx) => planOf(tx, ctx)))}, so nothing new can be saved. Everything can still be read, printed and downloaded.`, 403);
    const input = parse(route.schema!, await body(req));
    // requests that carry or return a secret are never remembered
    const key = parts[0] === "api-keys" || parts[0] === "staff" ? null : req.headers.get("idempotency-key");
    const out = await write(ctx, (tx) => once(tx, ctx, key, `${req.method} ${parts.join("/")} ${JSON.stringify(input)}`, () => run(tx, ctx, input, params)));
    return json(out ?? { ok: true });
  } catch (e) {
    return failure(e);
  }
}
