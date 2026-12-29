import { beforeAll, describe, expect, it } from "vitest";
import { ago, balances, makeEvent, owner, R, venue, type Venue } from "./helpers";
import { call, HOST, login } from "./api";
import { read, Tx } from "@/server/core/db";
import * as lists from "@/server/core/lists";
import { createVenue } from "../scripts/lib/new-venue";
import { dial } from "@/shared/phone";

let v: Venue;
let cookie: string;
beforeAll(async () => {
  v = await venue();
  cookie = await login(v);
});

describe("finding a family", () => {
  it("by phone, however the number was written down or is typed now", async () => {
    const own = await venue();
    const me = await login(own);
    const as = async (p: string) => (await call("GET", p, undefined, { cookie: me })).body;
    const dashes = await makeEvent(own, { customerName: "Sita Shrestha", customerPhone: "985-1234567" });
    const two = await makeEvent(own, { customerName: "Hari Rai", customerPhone: "+977 9803000111 / 9841000999" });
    for (const [q, id] of [["9851234567", dashes.id], ["985 1234567", dashes.id], ["+977 985-1234567", dashes.id], ["९८५१२३४५६७", dashes.id], ["12345", dashes.id], ["9841000999", two.id], ["980-3000111", two.id]] as const) {
      const at = encodeURIComponent(q);
      expect((await as(`search?q=${at}`)).events.map((e: { id: number }) => e.id), q).toEqual([id]);
      expect((await as(`events?q=${at}`)).rows.map((e: { id: number }) => e.id), q).toEqual([id]);
      expect((await as(`customers?q=${at}`)).map((c: { name: string }) => c.name), q).toEqual([id === two.id ? "Hari Rai" : "Sita Shrestha"]);
    }
    // marks alone are no number, so they do not bring up everybody
    for (const q of ["--", "( )", "+977 1111111"]) expect((await as(`events?q=${encodeURIComponent(q)}`)).rows, q).toEqual([]);
  });
  it("keeps a number typed on a Nepali keyboard as one that can be dialled", async () => {
    const e = await call("POST", "events", { customerName: "Maya Rai", customerPhone: "९८४१-०००१११", eventType: "Wedding", eventDate: ago(-40), hallAmount: R(100) }, { cookie });
    expect((await call("GET", `events/${e.body.id}`, undefined, { cookie })).body.event.customer_phone).toBe("9841-000111");
    expect(["9841000999 / 9803000111", "+977 985-1012345", "९८५१०१२३४५"].map(dial)).toEqual(["tel:9841000999", "tel:+9779851012345", "tel:9851012345"]);
  });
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
    for (const p of ["overview", "events", `events/${e.id}`, "money-accounts", "price-list", "search?q=sita"]) {
      const r = await call("GET", p, undefined, { cookie: kitchen });
      if (p.startsWith("search")) expect(r.body.events, p).toEqual([]);
      else expect(r.status, p).toBe(403);
    }
    expect((await call("GET", `calendar?from=${ago(30)}&to=${ago(0)}`, undefined, { cookie: kitchen })).status).toBe(200);
    // the front desk takes bookings; what they cost and who may be let go is decided by others
    const b = { customerName: "Maya Rai", eventType: "Wedding", eventDate: ago(-30), hallAmount: R(100) };
    expect((await call("POST", "events", b, { cookie: kitchen })).status).toBe(403);
    const made = await call("POST", "events", { ...b, status: "tentative", holdUntil: ago(-2) }, { cookie: desk });
    expect(made.status).toBe(200);
    expect((await call("POST", `events/${made.body.id}/release`, {}, { cookie: desk })).status).toBe(200);
    expect((await call("POST", `events/${e.id}/cancel`, { reason: "just because" }, { cookie: desk })).status).toBe(403);
    for (const c of [desk, manager]) expect((await call("POST", "halls", { name: "New Hall" }, { cookie: c })).status).toBe(403);
  });
  it("lets the front desk see what customers paid in any month, never what the venue earned", async () => {
    const x = await venue();
    const [boss, desk] = [await login(x), await login(x, "Front desk")];
    const e = await makeEvent(x, { eventDate: ago(2) });
    const pay = (rupees: number, date: string, account = "Main Cash") => call("POST", `events/${e.id}/collections`, { amount: R(rupees), accountId: x.acc(account), date }, { cookie: desk });
    await pay(1000, ago(80));
    await pay(2000, ago(40), "eSewa Wallet");
    const twice = await pay(700, ago(40));
    expect((await call("POST", `entries/${twice.body.id}/reverse`, { reason: "typed twice" }, { cookie: boss })).status).toBe(200);
    expect((await call("POST", `events/${e.id}/complete`, {}, { cookie: boss })).status).toBe(200);
    await call("POST", "expenses", { date: ago(40), accountId: x.acc("Main Cash"), lines: [{ accountId: x.acc("Daily Supplies"), description: "Ice", net: R(5) }] }, { cookie: boss });

    // the months to choose from, with their money taken out
    const months = async (cookie: string) => (await call("GET", "periods", undefined, { cookie })).body as { label: string; status: string; income: number; expense: number; entries: number; history: unknown[] }[];
    const [all, seen] = [await months(boss), await months(desk)];
    expect(all.reduce((a, m) => a + m.income, 0)).toBe(R(500000));
    expect(seen.map((m) => [m.label, m.status])).toEqual(all.map((m) => [m.label, m.status]));
    for (const m of seen) expect(m).toMatchObject({ income: 0, expense: 0, entries: 0, history: [] });

    // receipts of a period, with their total; the reversed one is listed but not counted
    const received = (q: string) => call("GET", `money/received?${q}`, undefined, { cookie: desk });
    const some = (await received(`from=${ago(60)}&to=${ago(30)}`)).body;
    expect(some.totals).toMatchObject({ total: R(2000), n: 1 });
    expect(some.rows.every((r: { type: string }) => r.type === "collection")).toBe(true);
    expect(some.rows).toHaveLength(2);
    // a search looks through every month, so it has no total
    const found = (await received("q=Sita")).body;
    expect(found.totals).toBeNull();
    expect(found.rows).toHaveLength(3);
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
  it("says which box holds a name or number that is already used", async () => {
    const twice = async (path: string, body: object, box: string, second = body) => {
      expect((await call("POST", path, body, { cookie })).status, path).toBe(200);
      const r = await call("POST", path, second, { cookie });
      expect(r.status, path).toBe(409);
      expect(Object.keys(r.body.error.fields ?? {}), path).toEqual([box]);
      expect(r.body.error.fields[box], path).toBe(r.body.error.message);
    };
    await twice("suppliers", { name: "Annapurna Flowers" }, "name", { name: "annapurna flowers" });
    await twice("accounts", { name: "Garden maintenance", code: "5801", profile: "Operating Expense" }, "name", { name: "Garden Maintenance", code: "5802", profile: "Operating Expense" } as never);
    await twice("accounts", { name: "Swimming pool", code: "5803", profile: "Operating Expense" }, "code", { name: "Tennis court", code: "5803", profile: "Operating Expense" } as never);
    await twice("halls", { name: "Rooftop" }, "name");
    await twice("price-list", { kind: "service", name: "Stage", price: 0 }, "name");
    await twice("staff", { name: "Gita Lama", phone: `95${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`, role: "Kitchen", password: "a long password" }, "phone");
    const bill = { supplier: { name: "Kalimati Traders" }, billNo: "K-1", billDate: ago(3), dueDate: ago(-10), lines: [{ accountId: v.acc("Food & Ingredients"), description: "Rice", net: R(100) }] };
    await twice("bills", bill, "billNo");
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

it("Home names the holds that ran out or end by tomorrow, so the family gets a call", async () => {
  const x = await venue();
  const c = await login(x);
  await call("GET", "session/me", undefined, { cookie: c }); // creates this year's months
  const soon = (n: number) => ago(-n);
  await makeEvent(x, { customerName: "Ends tomorrow", status: "tentative", eventDate: soon(20), holdUntil: soon(1) });
  await makeEvent(x, { customerName: "Has time", status: "tentative", eventDate: soon(20), holdUntil: soon(2) });
  await makeEvent(x, { customerName: "Booked", eventDate: soon(20) });
  expect((await call("GET", "overview", undefined, { cookie: c })).body.holds.map((e: { customer_name: string }) => e.customer_name)).toEqual(["Ends tomorrow"]);
});

it("every screen's read works on a venue with data, and on an empty one", async () => {
  const empty = await venue();
  const c2 = await login(empty);
  const id = (await read(v.ctx, (tx) => lists.entries(tx, v.ctx, { limit: 1 }))).rows[0].id;
  const reads = ["overview", "money", `money/received?from=${ago(60)}&to=${ago(0)}`, "money/received?q=sita", "books/overview", `books/journal?from=${ago(60)}&to=${ago(0)}`, "reports/takings", `reports/event-profit?from=${ago(60)}&to=${ago(0)}`, `calendar?from=${ago(20)}&to=${ago(-40)}`, "halls", "price-list", "customers?q=si", "events?view=held", "events", "events?view=waiting&q=si", "suppliers", "bills", "bills?view=all&q=ka", "entries?type=expense,bill&from=2026-01-01", "money-accounts", `reports/ledger/${empty.acc("Main Cash")}?from=2026-07-17&to=2026-12-01`, "reports/profit-loss?from=2026-07-17&to=2026-12-01", "reports/balance-sheet", "reports/trial-balance", "reports/cash-flow?from=2026-07-17&to=2026-12-01", "reports/receivables", "reports/payables", "reports/vat?from=2026-07-17&to=2026-12-01", `reports/ledger/${v.acc("Main Cash")}?from=2026-07-17&to=2026-12-01`, "reports/health", "periods", "accounts", "search?q=sita", "activity", "venue", "staff", "api-keys", `entries/${id}`];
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
