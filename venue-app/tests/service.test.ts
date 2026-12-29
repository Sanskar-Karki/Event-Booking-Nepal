import { beforeAll, describe, expect, it } from "vitest";
import { ago, makeEvent, owner, R, today, venue } from "./helpers";
import { call, login, newPerson, newPhone, signIn, tokenOf } from "./api";
import { toBS } from "@/shared/dates";

// One service, many venues: opening an account, the trial and what comes after it, joining with a code, and the team.

let from = 0;
/** Every test signs up from its own address, so the limit for one connection is only met where it is tested */
const signUp = (over: Record<string, unknown> = {}, address = `10.1.${++from >> 8}.${from & 255}`) =>
  call("POST", "session/sign-up", { name: "Gita Rana", phone: newPhone("98"), password: "a good horse", venueName: "Hotel Himal", city: "Butwal", ...over }, { from: address });

describe("opening an account", () => {
  it("gives a new owner a venue of their own, ready to use", async () => {
    const r = await signUp({ phone: "+977 984-1234001" });
    expect(r.status).toBe(200);
    const cookie = tokenOf(r);
    const me = (await call("GET", "session/me", undefined, { cookie })).body;
    expect(me.user).toMatchObject({ name: "Gita Rana", role: "Owner" });
    expect(me.venues).toHaveLength(1);
    expect(me.venues[0]).toMatchObject({ name: "Hotel Himal", city: "Butwal" });
    expect(me.plan).toMatchObject({ kind: "trial", until: ago(-30), paused: false, open: true });
    expect(me.service).toBe(false);
    // nothing in it but what every venue starts with, and it works at once
    expect((await call("GET", "events", undefined, { cookie })).body.rows).toEqual([]);
    expect((await call("GET", "reports/health", undefined, { cookie })).body.ok).toBe(true);
    const info = (await call("GET", "venue", undefined, { cookie })).body.venue;
    expect(toBS(info.books_open_date)).toEqual({ ...toBS(today), day: 1 });
    expect((await call("POST", "halls", { name: "Grand Hall", capacity: 400, evening: R(150000) }, { cookie })).status).toBe(200);
    expect((await call("POST", "events", { customerName: "Maya Rai", eventType: "Wedding", eventDate: ago(-20), hall: "Grand Hall", shift: "Evening", hallAmount: R(150000) }, { cookie })).status).toBe(200);
    // the phone signs in however it is typed
    for (const login of ["9841234001", "984 1234 001", "+9779841234001"]) expect((await call("POST", "session/sign-in", { login, password: "a good horse" })).status, login).toBe(200);
  });
  it("says which box is wrong, and refuses passwords anybody would guess", async () => {
    const r = await signUp({ name: "", phone: "12", password: "short", venueName: "", city: "" });
    expect(r.status).toBe(422);
    expect(Object.keys(r.body.error.fields).sort()).toEqual(["city", "name", "password", "phone", "venueName"]);
    expect((await signUp({ phone: "", password: "" })).body.error.fields.password).toMatch(/8 characters/);
    for (const password of ["12345678", "aaaaaaaa", "Password1"]) expect((await signUp({ password })).body.error.fields.password, password).toMatch(/guess/);
    expect((await signUp({ phone: "9841234002", password: "984-1234002" })).body.error.fields.password).toMatch(/phone/);
  });
  it("never touches a login that is there already", async () => {
    const v = await venue();
    const r = await signUp({ phone: v.phone });
    expect(r.status).toBe(409);
    expect(r.body.error.fields.phone).toMatch(/already has a login/);
    expect(r.cookie).toBeNull();
    expect((await call("GET", "session/me", undefined, { cookie: await login(v) })).body.venues).toHaveLength(1);
  });
  it("slows down one connection that opens accounts by the dozen", async () => {
    const tries = [];
    for (let i = 0; i < 12; i++) tries.push((await signUp({ phone: "9841234003", password: "a good horse" }, "10.9.9.9")).status);
    expect(tries[0]).toBe(200);
    expect(tries.slice(1, 10).every((s) => s === 409)).toBe(true);
    expect(tries.slice(10)).toEqual([429, 429]);
    expect((await signUp({}, "10.9.9.8")).status).toBe(200);
  });
  it("can be closed, and the trial can have another length", async () => {
    try {
      process.env.SIGNUP = "closed";
      expect((await signUp()).status).toBe(403);
      delete process.env.SIGNUP;
      process.env.TRIAL_DAYS = "14";
      const cookie = tokenOf(await signUp());
      expect((await call("GET", "session/me", undefined, { cookie })).body.plan.until).toBe(ago(-14));
    } finally {
      delete process.env.SIGNUP;
      delete process.env.TRIAL_DAYS;
    }
  });
  it("lets an owner open another venue with the same login, three on trial at most, and signs them in where they were last", async () => {
    const v = await venue();
    const cookie = await login(v);
    const open = (venueName: string) => call("POST", "session/open-venue", { venueName, city: "Palpa" }, { cookie });
    const twice = await Promise.all([open("Second Hall"), open("Second Hall")]);
    expect(twice.map((r) => r.status)).toEqual([200, 200]);
    let me = (await call("GET", "session/me", undefined, { cookie })).body;
    expect(me.venues.map((x: { name: string }) => x.name)).toEqual([expect.any(String), "Second Hall"]); // pressed twice, opened once
    expect(me.tenantId).toBe(me.venues[1].id);
    expect((await call("GET", "accounts", undefined, { cookie })).body).toHaveLength(37);
    expect((await open("Third Hall")).status).toBe(200);
    expect((await open("Fourth Hall")).status).toBe(200);
    expect((await open("Fifth Hall")).body.error.code).toBe("TRIALS");
    await call("POST", "session/switch-venue", { tenantId: me.venues[1].id }, { cookie });
    me = (await call("GET", "session/me", undefined, { cookie: await login(v) })).body;
    expect(me.tenantId).toBe(me.venues[1].id);
    expect((await call("POST", "session/open-venue", { venueName: "Nobody's", city: "Palpa" })).status).toBe(401);
  });
  it("lets the first day of the books move until something is entered", async () => {
    const cookie = tokenOf(await signUp());
    const move = (date: string) => call("PUT", "books-open", { date }, { cookie });
    expect((await move(ago(-1))).body.error.fields.date).toMatch(/future/);
    expect((await move(ago(200))).status).toBe(200);
    expect((await call("GET", "venue", undefined, { cookie })).body.venue).toMatchObject({ books_open_date: ago(200), books_started: false });
    const months = async () => (await call("GET", "periods", undefined, { cookie })).body as { start_date: string; end_date: string }[];
    const covers = async (d: string) => (await months()).some((m) => m.start_date <= d && m.end_date >= d);
    expect(await covers(ago(200))).toBe(true);
    expect(await covers(today)).toBe(true);
    // a later day takes the months before it away again
    expect((await move(ago(3))).status).toBe(200);
    expect(await covers(ago(200))).toBe(false);
    const cash = (await call("GET", "money-accounts", undefined, { cookie })).body[0].id;
    expect((await call("POST", "opening-balances", { balances: [{ accountId: cash, amount: R(5000) }] }, { cookie })).status).toBe(200);
    expect((await call("GET", "venue", undefined, { cookie })).body.venue.books_started).toBe(true);
    expect((await move(ago(50))).body.error.code).toBe("BOOKS_STARTED");
  });
});

describe("when the trial or the paid time is over", () => {
  const until = (id: number, day: string | null, plan = "trial") => owner.query("update tenants set plan = $2, plan_until = $3 where id = $1", [id, plan, day]);
  it("everything can still be read and printed, nothing new can be saved", async () => {
    const v = await venue();
    const [cookie, desk] = [await login(v), await login(v, "Front desk")];
    const e = await makeEvent(v, { eventDate: ago(-10) });
    const pay = (c = cookie) => call("POST", `events/${e.id}/collections`, { amount: R(100), accountId: v.acc("Main Cash"), date: today }, { cookie: c });
    await until(v.id, today);
    const paid = await pay();
    expect(paid.status).toBe(200); // the last day still counts
    await until(v.id, ago(1));
    for (const c of [cookie, desk]) {
      const r = await pay(c);
      expect(r.status).toBe(403);
      expect(r.body.error).toMatchObject({ code: "READ_ONLY", message: expect.stringMatching(/^The trial ended on .*, so nothing new can be saved\./) });
    }
    for (const p of ["overview", "events", `events/${e.id}`, "money", `reports/profit-loss?from=${ago(60)}&to=${today}`, "venue", "plan"]) expect((await call("GET", p, undefined, { cookie })).status, p).toBe(200);
    expect((await call("POST", `entries/${paid.body.id}/prints`, {}, { cookie })).status).toBe(200);
    // taking somebody's access away must never have to wait for a payment
    const staff = (await call("GET", "staff", undefined, { cookie })).body.find((p: { role: string }) => p.role === "Front desk").id;
    expect((await call("DELETE", `staff/${staff}`, {}, { cookie })).status).toBe(200);
    const me = (await call("GET", "session/me", undefined, { cookie })).body;
    expect(me.plan).toMatchObject({ until: ago(1), open: false });
    await until(v.id, null, "paid");
    expect((await pay()).status).toBe(200);
  });
  it("holds for a connected system as well", async () => {
    const v = await venue();
    const { key } = (await call("POST", "api-keys", { name: "Our website" }, { cookie: await login(v) })).body;
    const send = () => call("POST", "events/sync", { bookingRef: "WEB-1", customerName: "Maya Rai", eventType: "Wedding", eventDate: ago(-9) }, { bearer: key });
    expect((await send()).status).toBe(200);
    await owner.query("update tenants set paused_at = now() where id = $1", [v.id]);
    expect((await send()).body.error.message).toMatch(/^This venue is paused/);
    expect((await call("GET", "events", undefined, { bearer: key })).status).toBe(200);
  });
  it("cannot be put off by the venue itself", async () => {
    const v = await venue();
    await until(v.id, ago(1));
    const { write, sql } = await import("@/server/core/db");
    for (const q of [sql`update tenants set plan_until = null where id = ${v.id}`, sql`update tenants set paused_at = null where id = ${v.id}`, sql`insert into plan_payments (tenant_id, paid_on, amount, covers_until, created_by_name) values (${v.id}, ${today}, 1, ${ago(-90)}, 'me')`])
      await expect(write(v.ctx, (tx) => tx.run(q))).rejects.toMatchObject({ code: "42501" });
  });
});

describe("coming to another venue", () => {
  const invite = (cookie: string, phone: string, role = "Manager") => call("POST", "staff", { name: "Ram as we know him", phone, role, password: "first password" }, { cookie });
  it("needs the code from its owner, not only the right phone number", async () => {
    const v = await venue();
    const boss = await login(v);
    const ram = await newPerson("Ram Thapa");
    const his = await signIn(ram.phone); // signed in, but at no venue
    expect((await call("GET", "session/me", undefined, { cookie: his })).status).toBe(401);
    expect((await call("GET", "events", undefined, { cookie: his })).body.error.code).toBe("NO_VENUE");

    const r = await invite(boss, ram.phone);
    expect(r.body).toMatchObject({ invited: true, code: expect.stringMatching(/^\d{8}$/) });
    expect((await call("GET", "staff", undefined, { cookie: boss })).body).toHaveLength(1); // not there yet
    const [waiting] = (await call("GET", "invitations", undefined, { cookie: boss })).body;
    expect(waiting).toMatchObject({ name: "Ram as we know him", phone: ram.phone, role: "Manager", over: false });
    expect(JSON.stringify(waiting)).not.toContain("Thapa"); // the owner does not learn whose login it is

    const join = (code: string, cookie = his) => call("POST", "session/join", { code }, { cookie });
    // the code is only good for the login it was made for
    const somebody = await signIn((await newPerson("Somebody Else")).phone);
    expect((await join(r.body.code, somebody)).body.error.code).toBe("BAD_CODE");
    expect((await join("00000000")).status).toBe(404);
    expect((await join("12")).body.error.fields.code).toMatch(/8 digits/);
    expect((await join(`${r.body.code.slice(0, 4)} ${r.body.code.slice(4)}`)).status).toBe(200);
    const me = (await call("GET", "session/me", undefined, { cookie: his })).body;
    expect(me).toMatchObject({ tenantId: v.id, user: { name: "Ram Thapa", role: "Manager" } });
    expect((await join(r.body.code)).body.error.code).toBe("BAD_CODE"); // once only
    expect((await call("GET", "invitations", undefined, { cookie: boss })).body).toEqual([]);
    expect((await call("GET", "activity", undefined, { cookie: boss })).body.rows[0]).toMatchObject({ action: "Joined", user_name: "Ram Thapa" });
    expect((await invite(boss, ram.phone)).body.error.fields.phone).toMatch(/already works here/);
  });
  it("stops somebody who guesses codes, forgets old ones, and an owner can take one back", async () => {
    const v = await venue();
    const boss = await login(v);
    const p = await newPerson("Sita Rai");
    const hers = await signIn(p.phone);
    const join = (code: string) => call("POST", "session/join", { code }, { cookie: hers });
    const first = (await invite(boss, p.phone)).body.code as string;
    const second = (await invite(boss, p.phone, "Front desk")).body.code as string;
    expect((await call("GET", "invitations", undefined, { cookie: boss })).body).toHaveLength(1);
    expect((await join(first)).status).toBe(404); // a new code replaces the one before
    await owner.query("update invitations set expires_at = now() - interval '1 minute' where tenant_id = $1", [v.id]);
    expect((await join(second)).status).toBe(404);
    const third = (await invite(boss, p.phone)).body.code as string;
    const [i] = (await call("GET", "invitations", undefined, { cookie: boss })).body;
    const other = await login(await venue());
    // lost the code: a new one for the same invitation, and the lost one is worth nothing
    expect((await call("POST", `invitations/${i.id}/code`, {}, { cookie: other })).status).toBe(404);
    const again = await call("POST", `invitations/${i.id}/code`, {}, { cookie: boss });
    expect(again.body).toMatchObject({ invited: true, phone: p.phone, role: "Manager", code: expect.stringMatching(/^\d{8}$/), days: 7 });
    expect(again.body.code).not.toBe(third);
    expect((await join(third)).status).toBe(404);
    const now = (await call("GET", "invitations", undefined, { cookie: boss })).body;
    expect(now).toHaveLength(1);
    expect((await call("DELETE", `invitations/${now[0].id}`, {}, { cookie: other })).status).toBe(404);
    expect((await call("DELETE", `invitations/${now[0].id}`, {}, { cookie: boss })).status).toBe(200);
    expect((await join(again.body.code)).status).toBe(404);
    const last = (await invite(boss, p.phone)).body.code as string;
    for (let n = 0; n < 5; n++) await join(`0000000${n}`);
    expect((await join(last)).status).toBe(429);
  });
  it("asks for a password of one's own first, when another owner chose the one in use", async () => {
    const [a, b] = [await venue(), await venue()];
    const [bossA, bossB] = [await login(a), await login(b)];
    const phone = newPhone();
    expect((await invite(bossA, phone, "Front desk")).body).toEqual({ invited: false }); // a new phone gets its login at once
    const his = await signIn(phone, "first password");
    const { code } = (await invite(bossB, phone)).body;
    const join = () => call("POST", "session/join", { code }, { cookie: his });
    expect((await join()).body.error.code).toBe("OWN_PASSWORD"); // or the first owner could read the second venue's books
    expect((await call("POST", "session/change-password", { current: "first password", next: "my own words" }, { cookie: his })).status).toBe(200);
    expect((await join()).status).toBe(200);
    expect((await call("GET", "session/me", undefined, { cookie: his })).body.venues.map((v: { id: number }) => v.id)).toEqual([a.id, b.id]);
  });
  it("sends somebody who left their only venue to the page for people without one, not back to the sign-in", async () => {
    const v = await venue();
    const [boss, desk] = [await login(v), await login(v, "Front desk")];
    const id = (await call("GET", "session/me", undefined, { cookie: desk })).body.user.id;
    await call("DELETE", `staff/${id}`, {}, { cookie: boss });
    expect((await call("GET", "events", undefined, { cookie: desk })).body.error.code).toBe("NO_VENUE");
    expect((await call("POST", "session/open-venue", { venueName: "Her own place", city: "Dharan" }, { cookie: desk })).status).toBe(200);
    expect((await call("GET", "session/me", undefined, { cookie: desk })).body.user.role).toBe("Owner");
  });
});

describe("two venues in one browser", () => {
  it("never saves into the venue that was opened in the other tab", async () => {
    const [a, b] = [await venue(), await venue()];
    await owner.query("insert into memberships values ($1, $2, 'Owner')", [b.id, a.ctx.userId]);
    const cookie = await login(a);
    const book = (venue: number) => call("POST", "events", { customerName: "Maya Rai", eventType: "Wedding", eventDate: ago(-9) }, { cookie, venue });
    expect((await book(a.id)).status).toBe(200);
    await call("POST", "session/switch-venue", { tenantId: b.id }, { cookie }); // in the other tab
    expect((await book(a.id)).body.error.code).toBe("VENUE_CHANGED");
    expect((await call("GET", "overview", undefined, { cookie, venue: a.id })).status).toBe(409);
    expect((await call("GET", "events", undefined, { cookie, venue: b.id })).body.rows).toEqual([]);
  });
});

describe("the team that runs the service", () => {
  let team: string;
  let teamPhone: string;
  beforeAll(async () => {
    const p = await newPerson("Nisha of the team");
    teamPhone = p.phone;
    await owner.query("insert into service_staff (user_id) values ($1)", [p.id]);
    team = await signIn(p.phone);
  });
  const ask = (method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown, cookie = team) => call(method, `service/${path}`, body, { cookie });

  it("is a door of its own: no owner gets in, and the team does not get into a venue's books", async () => {
    const v = await venue();
    const boss = await login(v);
    const { id } = await makeEvent(v);
    for (const [m, p, b] of [["GET", "venues"], ["GET", `venues/${v.id}`], ["PUT", `venues/${v.id}/plan`, { kind: "paid", until: null }], ["POST", `venues/${v.id}/payments`, { paidOn: today, amount: 100, until: ago(-30) }], ["POST", `venues/${v.id}/pause`, { paused: false }], ["POST", `venues/${v.id}/password`, { userId: v.ctx.userId }]] as const) {
      expect((await ask(m, p, b, boss)).status, p).toBe(403);
      expect((await call(m, `service/${p}`, b)).status, p).toBe(401);
    }
    const { sha256 } = await import("@/server/core/auth");
    const { anonymous, sql } = await import("@/server/core/db");
    await expect(anonymous((tx) => tx.many(sql`select * from app.service_venues(${sha256(boss)})`))).rejects.toMatchObject({ code: "MA019" });
    for (const p of ["events", `events/${id}`, "accounts", "overview"]) expect((await call("GET", p, undefined, { cookie: team })).status, p).toBe(403);
    // what it is told about a venue holds no customer and no amount
    const seen = JSON.stringify([(await ask("GET", "venues")).body, (await ask("GET", `venues/${v.id}`)).body]);
    expect(seen).not.toMatch(/Sita Shrestha|100000|350000/);
  });
  it("sees every venue and how much it is used", async () => {
    const cookie = tokenOf(await signUp({ venueName: "Lakeside Garden", city: "Pokhara", name: "Hari Pun" }));
    await call("POST", "events", { customerName: "Maya Rai", eventType: "Wedding", eventDate: ago(-9) }, { cookie });
    const { venues } = (await ask("GET", "venues")).body;
    expect(venues.find((x: { name: string }) => x.name === "Lakeside Garden")).toMatchObject({ city: "Pokhara", plan: "trial", open: true, owner_name: "Hari Pun", people: 1, bookings: 1, entries: 0, last_entry: expect.any(String) });
  });
  it("records a payment once, and the owner sees it", async () => {
    const v = await venue();
    const boss = await login(v);
    const pay = (over = {}) => ask("POST", `venues/${v.id}/payments`, { paidOn: today, amount: R(12000), until: ago(-365), note: "One year", ...over });
    expect((await pay({ until: today })).body.error.fields.until).toMatch(/after/);
    expect((await pay({ paidOn: ago(-1) })).body.error.fields.paidOn).toMatch(/not come/);
    expect((await pay()).status).toBe(200);
    expect((await pay()).status).toBe(409);
    const plan = (await call("GET", "plan", undefined, { cookie: boss })).body;
    expect(plan).toMatchObject({ kind: "paid", until: ago(-365), open: true, payments: [{ amount: R(12000), paid_on: today, covers_until: ago(-365), note: "One year" }] });
    // seen in the venue's own activity too
    expect((await call("GET", "activity", undefined, { cookie: boss })).body.rows[0]).toMatchObject({ user_name: "Nisha of the team", action: "Recorded a payment" });
    const { payments } = (await ask("GET", `venues/${v.id}`)).body;
    expect((await ask("DELETE", `payments/${payments[0].id}`)).status).toBe(200);
    expect((await ask("DELETE", `payments/${payments[0].id}`)).status).toBe(404);
    expect((await ask("GET", `venues/${v.id}`)).body).toMatchObject({ payments: [], history: [{ action: "Removed a payment" }, { action: "Recorded a payment" }] });
  });
  it("extends a trial, pauses a venue and starts it again", async () => {
    const v = await venue();
    const boss = await login(v);
    const open = async () => (await call("GET", "session/me", undefined, { cookie: boss })).body.plan.open;
    expect((await ask("PUT", `venues/${v.id}/plan`, { kind: "trial", until: null })).status).toBe(422);
    expect((await ask("PUT", `venues/${v.id}/plan`, { kind: "trial", until: ago(2) })).status).toBe(200);
    expect(await open()).toBe(false);
    await ask("PUT", `venues/${v.id}/plan`, { kind: "trial", until: ago(-10) });
    expect(await open()).toBe(true);
    expect((await ask("POST", `venues/${v.id}/pause`, { paused: true, reason: "No answer for a month" })).status).toBe(200);
    expect(await open()).toBe(false);
    expect((await ask("POST", `venues/${v.id}/pause`, { paused: true })).status).toBe(409);
    expect((await ask("POST", `venues/${v.id}/pause`, { paused: false })).status).toBe(200);
    expect(await open()).toBe(true);
    expect((await ask("GET", "venues/999999999")).status).toBe(404);
  });
  it("opens a venue for an owner on the phone, and gives an owner a new password", async () => {
    const phone = newPhone("98");
    const made = await ask("POST", "venues", { name: "Kamala Bista", phone, venueName: "Bista Banquet", city: "Dhangadhi", vatRegistered: true });
    expect(made.body).toMatchObject({ id: expect.any(Number), password: expect.stringMatching(/^[a-z2-9-]{14}$/) });
    const hers = await signIn(phone, made.body.password);
    expect((await call("GET", "session/me", undefined, { cookie: hers })).body.venues[0].name).toBe("Bista Banquet");
    expect((await ask("POST", "venues", { name: "Kamala Bista", phone, venueName: "Another", city: "Dhangadhi" })).body.error.code).toBe("HAS_LOGIN");

    const { people } = (await ask("GET", `venues/${made.body.id}`)).body;
    const fresh = await ask("POST", `venues/${made.body.id}/password`, { userId: people[0].id });
    expect(fresh.body.name).toBe("Kamala Bista");
    expect((await call("GET", "session/me", undefined, { cookie: hers })).status).toBe(401); // signed out everywhere
    const again = await signIn(phone, fresh.body.password);
    expect((await call("GET", "activity", undefined, { cookie: again })).body.rows[0]).toMatchObject({ action: "Set a new password", user_name: "Nisha of the team" });
    // not for staff, and not for somebody of another venue
    const other = await venue();
    expect((await ask("POST", `venues/${made.body.id}/password`, { userId: other.ctx.userId })).status).toBe(409);
  });
  it("keeps its own logins out of any owner's hands", async () => {
    const v = await venue();
    const boss = await login(v);
    const { code } = (await call("POST", "staff", { name: "Helper", phone: teamPhone, role: "Manager", password: "first password" }, { cookie: boss })).body;
    expect((await call("POST", "session/join", { code }, { cookie: team })).status).toBe(200);
    const id = (await call("GET", "session/me", undefined, { cookie: team })).body.user.id;
    expect((await call("POST", `staff/${id}/password`, { next: "known to the owner" }, { cookie: boss })).status).toBe(409);
    expect((await call("GET", "session/me", undefined, { cookie: team })).status).toBe(200);
  });
});
