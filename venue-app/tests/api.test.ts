import { beforeAll, describe, expect, it } from "vitest";
import { ago, balances, makeEvent, owner, R, venue, type Venue } from "./helpers";
import * as route from "@/app/api/v1/[...path]/route";
import { read, Tx } from "@/server/core/db";
import * as lists from "@/server/core/lists";
import { hashPassword } from "@/server/core/auth";
import { createVenue } from "../scripts/lib/new-venue";
import type { Role } from "@/shared/permissions";

const HOST = "books.test";
interface Opts { cookie?: string; bearer?: string; key?: string; site?: string | null; origin?: string }
async function call(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown, o: Opts = {}) {
  const headers: Record<string, string> = { host: HOST };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (o.cookie) headers.cookie = `mandap_session=${o.cookie}`;
  if (o.bearer) headers.authorization = `Bearer ${o.bearer}`;
  if (o.key) headers["idempotency-key"] = o.key;
  if (o.site !== null) headers["sec-fetch-site"] = o.site ?? "same-origin";
  if (o.origin) headers.origin = o.origin;
  const url = new URL(`https://${HOST}/api/v1/${path}`);
  const res = await route[method](new Request(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), { params: Promise.resolve({ path: url.pathname.split("/").slice(3) }) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, cookie: res.headers.get("set-cookie") };
}
async function login(v: Venue, role: Role = "Owner") {
  let phone = v.phone;
  if (role !== "Owner") {
    phone = `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
    const u = (await owner.query(`insert into users (name, phone, password_hash) values ($1, $2, $3) returning id`, [role, phone, await hashPassword("correct horse")])).rows[0].id;
    await owner.query(`insert into memberships values ($1, $2, $3)`, [v.id, u, role]);
  }
  const r = await call("POST", "session/sign-in", { login: phone, password: "correct horse" });
  expect(r.status).toBe(200);
  expect(r.cookie).toMatch(/HttpOnly/);
  expect(r.cookie).toMatch(/SameSite=Lax/);
  expect(r.cookie).toMatch(/Secure/);
  return r.cookie!.match(/mandap_session=([^;]+)/)![1];
}

let v: Venue;
let cookie: string;
beforeAll(async () => {
  v = await venue();
  cookie = await login(v);
});

describe("signing in", () => {
  it("needs a session for everything", async () => {
    for (const p of ["overview", "events", "entries", "reports/trial-balance", "venue", "session/me"]) expect((await call("GET", p)).status, p).toBe(401);
    expect((await call("GET", "overview", undefined, { cookie: "x".repeat(43) })).status).toBe(401);
  });
  it("gives the same answer for a wrong password and an unknown number, and slows down guessing", async () => {
    const x = await venue();
    const wrong = await call("POST", "session/sign-in", { login: x.phone, password: "wrong password" });
    const nobody = await call("POST", "session/sign-in", { login: "9800000000", password: "wrong password" });
    expect(wrong.status).toBe(401);
    expect(nobody.body).toEqual(wrong.body);
    let last = wrong;
    for (let i = 0; i < 12; i++) last = await call("POST", "session/sign-in", { login: x.phone, password: "wrong password" });
    expect(last.status).toBe(429);
  });
  it("signs out for real", async () => {
    const c = await login(v);
    await call("POST", "session/sign-out", {}, { cookie: c });
    expect((await call("GET", "session/me", undefined, { cookie: c })).status).toBe(401);
  });
  it("changes a password only with the old one, and signs out the other devices", async () => {
    const own = await venue();
    const here = await login(own);
    const there = await login(own);
    const ask = (body: object) => call("POST", "session/change-password", body, { cookie: here });
    expect((await ask({ current: "a wrong guess", next: "a better horse" })).status).toBe(400);
    expect((await ask({ current: "correct horse", next: "short" })).body.error.fields.next).toMatch(/8/);
    expect((await ask({ current: "correct horse", next: "a better horse" })).status).toBe(200);
    expect((await call("GET", "session/me", undefined, { cookie: here })).status).toBe(200);
    expect((await call("GET", "session/me", undefined, { cookie: there })).status).toBe(401);
    expect((await call("POST", "session/sign-in", { login: own.phone, password: "correct horse" })).status).toBe(401);
    expect((await call("POST", "session/sign-in", { login: own.phone, password: "a better horse" })).status).toBe(200);
    for (let i = 0; i < 8; i++) await ask({ current: `guess ${i}`, next: "a better horse" });
    expect((await ask({ current: "a better horse", next: "yet another horse" })).status).toBe(429);
  });
  it("lets an owner reset a forgotten password, but never for someone who also works elsewhere", async () => {
    const mine = await venue();
    const boss = await login(mine);
    const manager = await login(mine, "Manager");
    const staff = (await call("GET", "session/me", undefined, { cookie: manager })).body.user.id as number;
    const reset = (id: number, cookie: string) => call("POST", `staff/${id}/password`, { next: "fresh password" }, { cookie });
    expect((await reset(staff, manager)).status).toBe(403);
    expect((await reset(staff, boss)).status).toBe(200);
    expect((await call("GET", "session/me", undefined, { cookie: manager })).status).toBe(401);
    const other = await venue();
    await owner.query(`insert into memberships values ($1, $2, 'Manager')`, [other.id, staff]);
    expect((await reset(staff, boss)).body.error.code).toBe("OTHER_VENUE");
    expect((await reset(other.ctx.userId!, boss)).status).toBe(404);
    const partner = await venue();
    await owner.query(`insert into memberships values ($1, $2, 'Owner')`, [mine.id, partner.ctx.userId]);
    expect((await reset(partner.ctx.userId!, boss)).body.error.code).toBe("FELLOW_OWNER");
  });
  it("opens a new venue with empty, sound books that its owner can enter", async () => {
    const c = await owner.connect();
    const phone = `96${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
    try {
      const one = await createVenue(new Tx(c), { name: "Hotel Himal", city: "Butwal", ownerName: "Gita Rana", ownerPhone: phone, vat: true, opened: ago(5) });
      const two = await createVenue(new Tx(c), { name: "Hotel Himal", city: "Palpa", ownerName: "Gita Rana", ownerPhone: phone, vat: false, opened: ago(5) });
      expect(two.password).toBeNull(); // the same person, so the same login
      const r = await call("POST", "session/sign-in", { login: phone, password: one.password });
      const cookie = r.cookie!.match(/mandap_session=([^;]+)/)![1];
      expect((await call("GET", "session/me", undefined, { cookie })).body.venues).toHaveLength(2);
      expect((await call("GET", "overview", undefined, { cookie })).status).toBe(200);
      expect((await call("GET", "reports/health", undefined, { cookie })).body.ok).toBe(true);
      const cash = (await call("GET", "money-accounts", undefined, { cookie })).body[0].id;
      expect((await call("POST", "opening-balances", { balances: [{ accountId: cash, amount: R(50000) }] }, { cookie })).status).toBe(200);
      expect((await call("GET", "reports/balance-sheet", undefined, { cookie })).body.totalAssets).toBe(R(50000));
    } finally {
      c.release();
    }
  });
  it("does not let anyone switch into a venue they do not belong to", async () => {
    const other = await venue();
    const r = await call("POST", "session/switch-venue", { tenantId: other.id }, { cookie });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect((await call("GET", "session/me", undefined, { cookie })).body.tenantId).toBe(v.id);
  });
});

describe("protection", () => {
  const expense = () => ({ date: ago(1), accountId: v.acc("Main Cash"), lines: [{ accountId: v.acc("Daily Supplies"), description: "Ice", net: R(100) }] });
  it("refuses changes sent from another website", async () => {
    expect((await call("POST", "expenses", expense(), { cookie, site: "cross-site" })).status).toBe(403);
    expect((await call("POST", "expenses", expense(), { cookie, site: "same-site" })).status).toBe(403);
    expect((await call("POST", "expenses", expense(), { cookie, site: null })).status).toBe(403);
    expect((await call("POST", "expenses", expense(), { cookie, site: null, origin: "https://evil.test" })).status).toBe(403);
    expect((await call("POST", "expenses", expense(), { cookie, site: null, origin: `https://${HOST}` })).status).toBe(200);
  });
  it("applies roles on the server, not only in the menu", async () => {
    const desk = await login(v, "Front desk");
    const manager = await login(v, "Manager");
    const acct = await login(v, "Accountant");
    const e = await makeEvent(v);
    expect((await call("POST", `events/${e.id}/collections`, { amount: R(10), accountId: v.acc("Main Cash"), date: ago(1) }, { cookie: desk })).status).toBe(200);
    for (const p of ["entries", "bills", "reports/profit-loss?from=2026-01-01&to=2026-12-01", "reports/balance-sheet", "activity", "staff"]) expect((await call("GET", p, undefined, { cookie: desk })).status, p).toBe(403);
    expect((await call("GET", "money-accounts", undefined, { cookie: desk })).body[0].balance).toBeUndefined();
    expect((await call("GET", "overview", undefined, { cookie: desk })).body.money).toBeUndefined();
    expect((await call("POST", "journals", { date: ago(1), narration: "x", lines: [] }, { cookie: manager })).status).toBe(403);
    expect((await call("PUT", "venue", {}, { cookie: acct })).status).toBe(403);
    const kitchen = await login(v, "Kitchen");
    expect((await call("GET", "overview", undefined, { cookie: kitchen })).status).toBe(403);
  });
  it("never shows another venue's records, even by guessing numbers", async () => {
    const other = await venue();
    const e = await makeEvent(other);
    expect((await call("GET", `events/${e.id}`, undefined, { cookie })).status).toBe(404);
    expect((await call("POST", `events/${e.id}/cancel`, { reason: "steal" }, { cookie })).status).toBe(404);
  });
});

describe("safe retries", () => {
  it("the same request sent again (or five times at once) posts once and returns the same voucher", async () => {
    const body = { date: ago(1), accountId: v.acc("Petty Cash"), lines: [{ accountId: v.acc("Cleaning Supplies"), description: "Phenyl", net: R(77) }] };
    const key = `retry-${Math.random()}`;
    const all = await Promise.all(Array.from({ length: 5 }, () => call("POST", "expenses", body, { cookie, key })));
    expect(all.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(new Set(all.map((r) => r.body.number)).size).toBe(1);
    expect((await balances(v))["Cleaning Supplies"]).toBe(R(77));
    body.lines[0].net = R(78);
    expect((await call("POST", "expenses", body, { cookie, key })).status).toBe(409);
  });
  it("a refused request leaves nothing behind, so it can be fixed and sent again", async () => {
    const key = `fix-${Math.random()}`;
    const e = await makeEvent(v);
    const body = { amount: R(9999999), accountId: v.acc("Main Cash"), date: ago(1) };
    expect((await call("POST", `events/${e.id}/collections`, body, { cookie, key })).status).toBe(409);
    expect((await call("POST", `events/${e.id}/collections`, { ...body, amount: R(5) }, { cookie, key })).status).toBe(200);
  });
});

describe("answers a person can understand", () => {
  it("explains what is wrong, per field", async () => {
    const r = await call("POST", "expenses", { date: ago(1), accountId: v.acc("Main Cash"), lines: [{ accountId: v.acc("Daily Supplies"), description: "", net: -5 }] }, { cookie });
    expect(r.status).toBe(422);
    expect(Object.keys(r.body.error.fields).length).toBeGreaterThan(0);
    const on = async (date: string) => (await call("POST", "expenses", { date, accountId: v.acc("Main Cash"), lines: [{ accountId: v.acc("Daily Supplies"), description: "Ice", net: 5 }] }, { cookie })).body.error.message;
    expect(await on(ago(-3))).toMatch(/future/i);
    expect(await on("2099-01-01")).toBe("Check the year");
  });
  it("never leaks a raw database error", async () => {
    for (const p of ["entries?cursor=%27;drop", "entries?q=%25%5C%27", "entries/99999999999999999999", "reports/ledger/1?from=2026-13-45&to=x", "events?view=__proto__", "bills?supplier=1e9"]) {
      const r = await call("GET", p, undefined, { cookie });
      expect(r.status, p).toBeLessThan(500);
    }
  });
});

describe("the booking system's connection", () => {
  it("can send events and payments with a key, but cannot read the books", async () => {
    const made = await call("POST", "api-keys", { name: "Booking system" }, { cookie });
    const bearer = made.body.key as string;
    expect(JSON.stringify((await call("GET", "api-keys", undefined, { cookie })).body)).not.toContain(bearer);
    const ev = { bookingRef: "BK-9001", customerName: "Hari Karki", eventType: "Bratabandha", eventDate: ago(3), hallAmount: R(50000), cateringAmount: 0, serviceAmount: 0 };
    const a = await call("POST", "events/sync", ev, { bearer, site: null });
    const b = await call("POST", "events/sync", ev, { bearer, site: null });
    expect(a.body).toMatchObject({ created: true });
    expect(b.body).toEqual({ id: a.body.id, created: false });
    const pay = { amount: R(1000), accountId: v.acc("Main Cash"), date: ago(3), sourceKey: "booking-payment-1" };
    expect((await call("POST", `events/${a.body.id}/collections`, pay, { bearer, site: null })).status).toBe(200);
    expect((await call("POST", `events/${a.body.id}/collections`, pay, { bearer, site: null })).status).toBe(409);
    for (const p of ["entries", "reports/balance-sheet", "staff", "venue", "search?q=ha"]) expect((await call("GET", p, undefined, { bearer, site: null })).status, p).toBe(403);
    await call("DELETE", `api-keys/${made.body.id}`, {}, { cookie });
    expect((await call("POST", "events/sync", ev, { bearer, site: null })).status).toBe(401);
  });
});

it("every screen's read works on a venue with data, and on an empty one", async () => {
  const empty = await venue();
  const c2 = await login(empty);
  const id = (await read(v.ctx, (tx) => lists.entries(tx, v.ctx, { limit: 1 }))).rows[0].id;
  const reads = ["overview", "events", "events?view=waiting&q=si", "suppliers", "bills", "bills?view=all&q=ka", "entries?type=expense,bill&from=2026-01-01", "money-accounts", `reports/ledger/${empty.acc("Main Cash")}?from=2026-07-17&to=2026-12-01`, "reports/profit-loss?from=2026-07-17&to=2026-12-01", "reports/balance-sheet", "reports/trial-balance", "reports/cash-flow?from=2026-07-17&to=2026-12-01", "reports/receivables", "reports/payables", "reports/vat?from=2026-07-17&to=2026-12-01", `reports/ledger/${v.acc("Main Cash")}?from=2026-07-17&to=2026-12-01`, "reports/health", "periods", "accounts", "search?q=sita", "activity", "venue", "staff", "api-keys", `entries/${id}`];
  for (const [who, c] of [["data", cookie], ["empty", c2]] as const) {
    await call("GET", "session/me", undefined, { cookie: c }); // creates this year's months
    for (const p of reads) {
      const r = await call("GET", p, undefined, { cookie: c });
      const others = who === "empty" && p === `entries/${id}` || (who === "empty" && p.startsWith(`reports/ledger/${v.acc("Main Cash")}?`));
      const mine = who === "data" && p.startsWith(`reports/ledger/${empty.acc("Main Cash")}?`);
      expect(r.status, `${who} ${p} ${JSON.stringify(r.body).slice(0, 200)}`).toBe(others || mine ? r.status : 200);
      if (others || mine) expect(r.status, p).toBeGreaterThanOrEqual(400);
    }
  }
});
