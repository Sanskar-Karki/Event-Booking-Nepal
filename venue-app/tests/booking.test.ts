import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { ago, code, makeEvent, owner, R, today, venue, type Venue } from "./helpers";
import { read, sql, write, type Ctx } from "@/server/core/db";
import * as ev from "@/server/core/events";
import * as lists from "@/server/core/lists";
import * as calendar from "@/server/modules/booking/calendar";
import * as halls from "@/server/modules/booking/halls";
import * as holds from "@/server/modules/booking/holds";
import { addDays, toBS } from "@/shared/dates";
import * as S from "@/shared/schemas";
import { hallPrice, overlaps, readShift } from "@/shared/slots";

const w = <T>(ctx: Ctx, fn: Parameters<typeof write<T>>[1]) => write(ctx, fn);
const day = (n: number) => addDays(today, n);
const addHall = async (v: Venue, name: string, over: object = {}) => (await w(v.ctx, (tx) => halls.saveHall(tx, v.ctx, S.hall.parse({ name, capacity: 300, morning: R(30000), evening: R(45000), wholeDay: R(70000), ...over })))).id;
const book = (v: Venue, over: object, ctx = v.ctx) => w(ctx, (tx) => ev.createEvent(tx, ctx, S.eventCreate.parse({ customerName: "Sita Shrestha", eventType: "Wedding", eventDate: day(20), hallAmount: R(100000), ...over })));
const row = (v: Venue, id: number) => read(v.ctx, (tx) => tx.one<{ status: string; hall: string; hall_id: number | null; shift: string; hold_until: string | null; total: number; menu: string; plate_rate: number; services: unknown }>(sql`select status, hall, hall_id, shift, hold_until, total, menu, plate_rate, services from events where id = ${id}`));
const edit = (v: Venue, id: number, over: object, ctx = v.ctx) => w(ctx, (tx) => ev.updateEvent(tx, ctx, id, S.eventUpdate.parse({ customerName: "Sita Shrestha", eventType: "Wedding", eventDate: day(20), hallAmount: R(100000), ...over })));

describe("times of day", () => {
  it("reads the words other systems use, and keeps what it does not know", () => {
    expect(["morning", " EVENING ", "Whole Day", "full day", "4 pm"].map(readShift)).toEqual(["Morning", "Evening", "Whole day", "Whole day", "4 pm"]);
    expect(overlaps("Morning", "Evening")).toBe(false);
    expect(overlaps("Whole day", "Evening")).toBe(true);
    expect(overlaps("", "Morning")).toBe(true); // nobody wrote the time down, so nothing else fits safely
  });
  it("adds the venue's extra on a wedding date, to the nearest Rs 500", () => {
    const h = { morning: R(30000), evening: R(45000), whole_day: R(70000) };
    expect(hallPrice(h, "Evening")).toBe(R(45000));
    expect(hallPrice(h, "Evening", 2000)).toBe(R(54000));
    expect(hallPrice(h, "Morning", 1250)).toBe(R(34000)); // 33,750
  });
});

describe("one hall, one time, one booking", () => {
  let v: Venue;
  let grand: number;
  let garden: number;
  beforeAll(async () => {
    v = await venue();
    grand = await addHall(v, "Grand Hall");
    garden = await addHall(v, "Garden");
  });

  it("sells the morning and the evening once each, and a whole day only when both are free", async () => {
    const a = await book(v, { hallId: grand, shift: "Evening" });
    expect(await row(v, a.id)).toMatchObject({ hall: "Grand Hall", hall_id: grand, shift: "Evening" });
    const again = book(v, { hallId: grand, shift: "Evening", customerName: "Hari Karki" });
    await expect(again).rejects.toMatchObject({ code: "HALL_TAKEN", message: expect.stringContaining("Sita Shrestha") });
    expect(await code(book(v, { hallId: grand, shift: "Whole day" }))).toBe("HALL_TAKEN");
    expect(await code(book(v, { hallId: grand, shift: "" }))).toBe("HALL_TAKEN");
    expect(await code(book(v, { hall: "grand hall", shift: "evening" }))).toBe("HALL_TAKEN"); // by name, as the booking system sends it
    await book(v, { hallId: grand, shift: "Morning" });
    await book(v, { hallId: garden, shift: "Whole Day" });
    await book(v, { hallId: grand, shift: "Evening", eventDate: day(21) });
    await book(v, { hall: "A tent at their home", shift: "Evening" }); // a place that is not one of ours
    await book(v, { hall: "A tent at their home", shift: "Evening" });
  });

  it("two people saving at the same moment: one gets the hall, the other is told", async () => {
    const all = await Promise.all(Array.from({ length: 6 }, (_, i) => code(book(v, { hallId: grand, shift: "Evening", eventDate: day(30), customerName: `Family ${i}` }))));
    expect(all.filter((c) => c === "OK")).toHaveLength(1);
    // either our own check saw it, or the database did
    expect(all.filter((c) => c !== "OK").every((c) => c === "HALL_TAKEN" || c === "23P01")).toBe(true);
  });

  it("moves a booking only to a free place, and frees the old one", async () => {
    const a = await book(v, { hallId: grand, shift: "Evening", eventDate: day(40) });
    const b = await book(v, { hallId: garden, shift: "Evening", eventDate: day(40) });
    expect(await code(edit(v, b.id, { hallId: grand, shift: "Evening", eventDate: day(40) }))).toBe("HALL_TAKEN");
    await edit(v, a.id, { hallId: grand, shift: "Whole day", eventDate: day(40), guests: 250 }); // its own evening is no obstacle
    expect(await code(edit(v, b.id, { hallId: grand, shift: "Morning", eventDate: day(40) }))).toBe("HALL_TAKEN");
    await edit(v, a.id, { hallId: grand, shift: "Evening", eventDate: day(41) });
    await edit(v, b.id, { hallId: grand, shift: "Morning", eventDate: day(40) });
    const said = await read(v.ctx, (tx) => tx.many<{ action: string; summary: string }>(sql`select action, summary from audit_log where tenant_id = ${v.id} and entity = 'event' and entity_id = ${b.id} order by id desc limit 1`));
    expect(said[0].action).toBe("Moved booking");
    expect(said[0].summary).toMatch(/Garden, evening of .* → Grand Hall, morning of/);
  });

  it("a cancelled booking gives the hall back, and cannot return once it is taken", async () => {
    const a = await book(v, { hallId: grand, shift: "Evening", eventDate: day(50) });
    await w(v.ctx, (tx) => ev.cancel(tx, v.ctx, a.id, "Moved abroad"));
    const b = await book(v, { hallId: grand, shift: "Whole day", eventDate: day(50) });
    expect(await code(w(v.ctx, (tx) => ev.reinstate(tx, v.ctx, a.id, "Back again")))).toBe("HALL_TAKEN");
    await edit(v, a.id, { hallId: garden, shift: "Evening", eventDate: day(50) }); // move it first, then bring it back
    await w(v.ctx, (tx) => ev.reinstate(tx, v.ctx, a.id, "Back again"));
    expect((await row(v, a.id)).status).toBe("confirmed");
    expect((await row(v, b.id)).status).toBe("confirmed");
  });

  it("refuses a hall that belongs to another venue", async () => {
    const other = await venue();
    const theirs = await addHall(other, "Their Hall");
    expect(await code(book(v, { hallId: theirs, shift: "Evening" }))).toBe("NOT_FOUND");
  });

  it("keeps the menu, the rate and the services as they were agreed", async () => {
    const services = [{ name: "DJ", amount: R(25000) }, { name: "Decoration", amount: R(45000) }];
    const e = await book(v, { eventDate: day(60), guests: 200, menu: "Gold", plateRate: R(1200), cateringAmount: R(240000), services, serviceAmount: R(70000) });
    expect(await row(v, e.id)).toMatchObject({ menu: "Gold", plate_rate: R(1200), services });
    expect(await code(book(v, { eventDate: day(60), services, serviceAmount: R(1) }))).toBe("SERVICES_SUM");
    // the booking system knows nothing about menus, so what it sends leaves them alone
    await edit(v, e.id, { eventDate: day(60), guests: 200, cateringAmount: R(240000), serviceAmount: R(70000) });
    expect(await row(v, e.id)).toMatchObject({ menu: "Gold", plate_rate: R(1200), services });
  });
});

it("numbers bookings by the Nepali year, one after another, around numbers that came from elsewhere", async () => {
  const v = await venue();
  const year = toBS(today).year;
  const refs = () => read(v.ctx, (tx) => tx.many<{ ref: string; name: string }>(sql`select booking_ref as ref, customer_name as name from events where tenant_id = ${v.id} order by booking_ref`));
  await book(v, { customerName: "First" });
  await book(v, { customerName: "Sent by another system", bookingRef: `BK-${year}-0003` });
  await Promise.all([1, 2, 3].map((n) => book(v, { customerName: `Family ${n}` }))); // three people saving at once
  expect((await refs()).map((r) => r.ref)).toEqual([1, 2, 3, 4, 5].map((n) => `BK-${year}-000${n}`));
  expect((await refs())[2].name).toBe("Sent by another system");
  const next = await venue();
  await book(next, {});
  expect((await read(next.ctx, (tx) => tx.one<{ ref: string }>(sql`select booking_ref as ref from events where tenant_id = ${next.id}`))).ref).toBe(`BK-${year}-0001`);
});

describe("holding a date", () => {
  let v: Venue;
  let hall: number;
  beforeAll(async () => {
    v = await venue();
    hall = await addHall(v, "Crystal Hall");
  });
  const held = (over: object = {}) => book(v, { hallId: hall, shift: "Evening", status: "tentative", holdUntil: day(3), ...over });

  it("keeps others out until it ends, then gives way", async () => {
    const h = await held();
    await expect(book(v, { hallId: hall, shift: "Evening" })).rejects.toMatchObject({ code: "HALL_HELD", message: expect.stringContaining("on hold for Sita Shrestha") });
    const later: Ctx = { ...v.ctx, clock: `${day(4)}T10:00:00+05:45` };
    const b = await book(v, { hallId: hall, shift: "Whole day", customerName: "Hari Karki" }, later);
    expect((await row(v, h.id)).status).toBe("cancelled");
    expect((await row(v, b.id)).status).toBe("confirmed");
    expect((await read(v.ctx, (tx) => tx.many<{ action: string }>(sql`select action from audit_log where entity = 'event' and entity_id = ${h.id} order by id desc limit 1`)))[0].action).toBe("Hold ended");
  });
  it("has to end after today and before the event", async () => {
    expect(await code(held({ eventDate: day(31), holdUntil: ago(1) }))).toBe("HOLD_OVER");
    expect(await code(held({ eventDate: day(31), holdUntil: day(31) }))).toBe("HOLD_LATE");
  });
  it("is confirmed by the first payment, or by hand; can be made longer; can be let go", async () => {
    const a = await held({ eventDate: day(32) });
    await w(v.ctx, (tx) => ev.collect(tx, v.ctx, a.id, S.collect.parse({ amount: R(10000), accountId: v.acc("Main Cash"), date: today })));
    expect(await row(v, a.id)).toMatchObject({ status: "confirmed", hold_until: null });
    expect(await code(w(v.ctx, (tx) => holds.releaseHold(tx, v.ctx, a.id, "")))).toBe("NOT_HELD"); // there is money on it now
    const b = await held({ eventDate: day(33) });
    await w(v.ctx, (tx) => holds.extendHold(tx, v.ctx, b.id, day(9)));
    expect(await row(v, b.id)).toMatchObject({ status: "tentative", hold_until: day(9) });
    await w(v.ctx, (tx) => holds.confirmHold(tx, v.ctx, b.id));
    expect(await row(v, b.id)).toMatchObject({ status: "confirmed", hold_until: null });
    const c = await held({ eventDate: day(34) });
    await w(v.ctx, (tx) => holds.releaseHold(tx, v.ctx, c.id, ""));
    await book(v, { hallId: hall, shift: "Evening", eventDate: day(34) });
  });
  it("has its own list, and one that ran out is never waiting to be completed", async () => {
    const x = await venue();
    const past: Ctx = { ...x.ctx, clock: `${ago(30)}T10:00:00+05:45` };
    await book(x, { status: "tentative", holdUntil: ago(20), eventDate: ago(5) }, past);
    await book(x, { status: "tentative", holdUntil: day(2) });
    await book(x, { status: "tentative", holdUntil: day(1), eventDate: day(60), customerName: "Hari Karki" });
    const view = (view: lists.EventView) => read(x.ctx, (tx) => lists.events(tx, x.ctx, { view, q: "" }));
    // the hold that ends first is called first, however far away its event is
    expect((await view("held")).rows.map((e) => e.hold_until)).toEqual([day(1), day(2)]);
    expect((await view("waiting")).rows).toHaveLength(0);
    expect((await view("all")).counts).toMatchObject({ all: 3, held: 2, upcoming: 2, waiting: 0 });
  });
});

describe("who may do what", () => {
  it("the front desk takes bookings, but cannot bring down an agreed price", async () => {
    const v = await venue({ vat: false });
    const desk = v.as("Front desk");
    const e = await book(v, { guests: 100 }, desk);
    await edit(v, e.id, { hallAmount: R(120000) }, desk);
    expect(await code(edit(v, e.id, { hallAmount: R(90000) }, desk))).toBe("PRICE_DOWN");
    expect(await code(edit(v, e.id, { hallAmount: R(120000), discount: R(5000) }, desk))).toBe("PRICE_DOWN");
    await edit(v, e.id, { hallAmount: R(90000) }, v.as("Manager"));
    expect((await row(v, e.id)).total).toBe(R(90000));
  });
  it("the kitchen reads the calendar without prices or phone numbers", async () => {
    const v = await venue();
    const hall = await addHall(v, "Grand Hall");
    for (const [name, details] of [["Gold", "4 snacks, 6 dishes"], ["Silver", "Not booked by anyone"]]) await w(v.ctx, (tx) => halls.savePrice(tx, v.ctx, S.priceItem.parse({ kind: "menu", name, price: R(1200), details })));
    await book(v, { eventDate: day(21), hallId: hall, shift: "Evening" });
    await book(v, { hallId: hall, shift: "Evening", guests: 250, menu: "Gold", customerPhone: "9841000001", services: [{ name: "DJ", amount: R(25000) }], serviceAmount: R(25000) });
    const see = (ctx: Ctx) => read(ctx, (tx) => calendar.calendar(tx, ctx, day(0), day(30)));
    const kitchen = await see(v.as("Kitchen"));
    expect(kitchen.bookings[0]).toMatchObject({ customer_name: "Sita Shrestha", hall_id: hall, guests: 250, menu: "Gold", services: ["DJ"], customer_phone: "", total: 0, due: 0 });
    expect(kitchen.bookings.map((b) => b.food)).toEqual([true, false]);
    expect(kitchen.menus).toEqual([{ name: "Gold", details: "4 snacks, 6 dishes" }]); // what is in the menus that are booked
    expect(kitchen.halls[0]).toMatchObject({ name: "Grand Hall", capacity: 300, evening: 0 });
    const desk = await see(v.as("Front desk"));
    expect(desk.bookings[0]).toMatchObject({ customer_phone: "9841000001", total: R(141250), due: R(141250) });
    expect(desk.halls[0].evening).toBe(R(45000));
  });
});

describe("halls, prices and the calendar", () => {
  it("a renamed hall is renamed on its bookings, and a new hall takes the bookings that already named it", async () => {
    const v = await venue();
    const first = await book(v, { hall: "royal hall", shift: "Evening" });
    const clash = await book(v, { hall: "Royal Hall", shift: "Whole day" });
    const id = await addHall(v, "Royal Hall");
    expect(await row(v, first.id)).toMatchObject({ hall_id: id, hall: "Royal Hall" });
    expect((await row(v, clash.id)).hall_id).toBeNull(); // the first one has it; this one keeps the name only
    await edit(v, clash.id, { hall: "Royal Hall", shift: "Whole day", customerPhone: "9841000002" }); // and can still be edited
    await w(v.ctx, (tx) => halls.saveHall(tx, v.ctx, S.hall.parse({ name: "Royal Palace Hall" }), id));
    expect((await row(v, first.id)).hall).toBe("Royal Palace Hall");
    expect(await code(addHall(v, "royal palace hall"))).toBe("23505");
  });
  it("a hall that is no longer rented stays on the calendar while it has bookings", async () => {
    const v = await venue();
    const old = await addHall(v, "Old Hall");
    await addHall(v, "New Hall");
    await book(v, { hallId: old, shift: "Evening" });
    await w(v.ctx, (tx) => halls.saveHall(tx, v.ctx, S.hall.parse({ name: "Old Hall", active: false }), old));
    const names = async (from: string, to: string) => (await read(v.ctx, (tx) => calendar.calendar(tx, v.ctx, from, to))).halls.map((h) => h.name);
    expect(await names(day(0), day(30))).toEqual(["Old Hall", "New Hall"]);
    expect(await names(day(31), day(60))).toEqual(["New Hall"]);
  });
  it("remembers wedding dates and notes, and a returning family", async () => {
    const v = await venue();
    const mark = (d: string, wedding: boolean, note = "") => w(v.ctx, (tx) => calendar.markDay(tx, v.ctx, { day: d, wedding, note }));
    await mark(day(5), true);
    await mark(day(6), true, "Band from Bhaktapur");
    await mark(day(5), false);
    expect((await read(v.ctx, (tx) => calendar.calendar(tx, v.ctx, day(0), day(10)))).days).toEqual([{ day: day(6), wedding: true, note: "Band from Bhaktapur" }]);
    await book(v, { customerName: "Hari Karki", customerPhone: "984-1000003", eventType: "Pasni", eventDate: ago(300) });
    await book(v, { customerName: "Hari Bahadur Karki", customerPhone: "9841000003", eventType: "Bratabandha" });
    const found = await read(v.ctx, (tx) => calendar.customers(tx, v.ctx, "hari"));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ name: "Hari Bahadur Karki", n: 2, last_type: "Bratabandha" });
  });
  it("a menu needs a price for each guest", async () => {
    const v = await venue();
    const add = (x: object) => w(v.ctx, (tx) => halls.savePrice(tx, v.ctx, S.priceItem.parse(x)));
    await add({ kind: "menu", name: "Gold", price: R(1200) });
    await add({ kind: "service", name: "Parking", price: 0 });
    expect(await code(add({ kind: "menu", name: "Silver", price: 0 }))).toBe("NO_PRICE");
    expect((await read(v.ctx, (tx) => halls.priceList(tx, v.ctx))).map((p) => p.name)).toEqual(["Gold", "Parking"]);
  });
});

it("bookings made before halls existed are put on the calendar, without losing any", async () => {
  const url = new URL(process.env.ADMIN_DATABASE_URL!);
  const db = `before_${process.pid}`;
  await owner.query(`create database ${db}`);
  url.pathname = `/${db}`;
  const c = new pg.Client({ connectionString: url.href });
  await c.connect();
  try {
    const dir = path.join(process.cwd(), "db/migrations");
    const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    for (const f of files.filter((x) => x < "006")) await c.query(readFileSync(path.join(dir, f), "utf8"));
    const t = (await c.query(`insert into tenants (slug, name, books_open_date) values ('a', 'A', '2026-07-17') returning id`)).rows[0].id;
    const add = (ref: string, hall: string, shift: string, status = "confirmed") => c.query(`insert into events (tenant_id, booking_ref, event_ref, customer_name, event_type, event_date, hall, shift, status) values ($1, $2, $2, 'X', 'Wedding', '2027-01-26', $3, $4, $5)`, [t, ref, hall, shift, status]);
    await add("1", "Royal Hall", "Evening");
    await add("2", "royal hall ", "Whole Day"); // a real double booking from before
    await add("3", "Garden", "Whole Day");
    await add("4", "Royal Hall", "Evening", "cancelled");
    await add("5", "", "Evening");
    for (const f of files.filter((x) => x >= "006")) await c.query(readFileSync(path.join(dir, f), "utf8"));
    const rows = (await c.query(`select e.booking_ref as ref, e.hall, e.shift, h.name as linked from events e left join halls h on h.id = e.hall_id order by e.id`)).rows;
    expect(rows).toEqual([
      { ref: "1", hall: "Royal Hall", shift: "Evening", linked: "Royal Hall" },
      { ref: "2", hall: "royal hall ", shift: "Whole day", linked: null },
      { ref: "3", hall: "Garden", shift: "Whole day", linked: "Garden" },
      { ref: "4", hall: "Royal Hall", shift: "Evening", linked: "Royal Hall" },
      { ref: "5", hall: "", shift: "Evening", linked: null },
    ]);
  } finally {
    await c.end();
    await owner.query(`drop database ${db}`);
  }
});

it("makeEvent still works without any hall, as in the ledger tests", async () => {
  const v = await venue();
  const e = await makeEvent(v);
  expect(await row(v, e.id)).toMatchObject({ hall_id: null, shift: "", hold_until: null });
});
