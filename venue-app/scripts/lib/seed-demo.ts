import { hashPassword } from "../../src/server/core/auth";
import { anonymous, read, sql, write, type Ctx } from "../../src/server/core/db";
import * as bills from "../../src/server/modules/accounts/bills";
import { ensurePeriod } from "../../src/server/core/ledger";
import * as books from "../../src/server/modules/accounts/lists";
import * as money from "../../src/server/modules/accounts/money";
import * as periods from "../../src/server/modules/accounts/periods";
import * as reports from "../../src/server/modules/accounts/reports";
import * as ev from "../../src/server/core/events";
import { createChart } from "../../src/server/core/setup";
import { addDays, todayNepal } from "../../src/shared/dates";
import { roleCan, type Permission, type Role } from "../../src/shared/permissions";
import * as S from "../../src/shared/schemas";
import { demoExists, loadDemo, paisa, replay } from "./demo";

export const DEMO_PASSWORD = "mandap-demo";

const PEOPLE: { name: string; phone: string; venues: Record<string, Role> }[] = [
  { name: "Krishna Shrestha", phone: "9851000001", venues: { t1: "Owner", t2: "Owner" } },
  { name: "Ram Bahadur Thapa", phone: "9851000002", venues: { t1: "Manager" } },
  { name: "Sabina Gurung", phone: "9851000003", venues: { t1: "Front desk" } },
  { name: "Bishnu Adhikari", phone: "9851000004", venues: { t1: "Accountant", t2: "Accountant" } },
  { name: "Dil Kumar Rai", phone: "9851000005", venues: { t1: "Kitchen" } },
  { name: "Sunita Poudel", phone: "9856000006", venues: { t2: "Manager" } },
  { name: "Anish (Pokhara desk)", phone: "9856000007", venues: { t2: "Front desk" } },
];

export async function seedDemo(log: (s: string) => void = console.log) {
  const has = await anonymous((tx) => tx.one<{ n: number }>(sql`select count(*) as n from tenants`));
  if (has.n) return log("Sample data: already there, nothing to do.");
  if (!demoExists()) return log("Sample data: skipped, because scripts/sample is missing.");

  const demo = await loadDemo();
  const today = todayNepal();
  const data = demo.seed(new Date(`${today}T12:00:00`));
  const hash = await hashPassword(DEMO_PASSWORD);
  const users = new Map<string, number>();
  await anonymous(async (tx) => {
    for (const p of PEOPLE) users.set(p.name, (await tx.one<{ id: number }>(sql`insert into users (name, phone, password_hash) values (${p.name}, ${p.phone}, ${hash}) returning id`)).id);
  });

  for (const t of demo.TENANTS) {
    const tenantId = await anonymous(async (tx) => {
      const { id } = await tx.one<{ id: number }>(sql`insert into tenants (slug, name, address, city, phone, pan, vat_registered, purchase_policy, books_open_date)
        values (${t.slug}, ${t.name}, ${t.address}, ${t.city}, ${t.phone}, ${t.pan}, ${t.vatRegistered}, ${t.purchasePolicy}, ${t.booksOpenedAt}) returning id`);
      await createChart(tx, id, { bank: "Bank – NIC Asia" });
      for (const p of PEOPLE) if (p.venues[t.id]) await tx.run(sql`insert into memberships (tenant_id, user_id, role) values (${id}, ${users.get(p.name)!}, ${p.venues[t.id]})`);
      return id;
    });
    const here = PEOPLE.filter((p) => p.venues[t.id]).map((p) => ({ name: p.name, role: p.venues[t.id] }));
    const ctxFor = (name: string, clock: string, needs: Permission): Ctx => {
      const may = (p: (typeof here)[number]) => roleCan(p.role, needs);
      const p = here.find((x) => x.name === name && may(x)) ?? ["Manager", "Accountant", "Owner"].map((r) => here.find((x) => x.role === r && may(x))).find((x) => x)!;
      return { tenantId, userId: users.get(p.name)!, userName: p.name, role: p.role, can: (perm) => roleCan(p.role, perm), clock };
    };
    const owner = ctxFor("Krishna Shrestha", `${today}T09:00:00+05:45`, "settings.manage");
    const now: Ctx = { ...owner, clock: undefined };
    const chart = new Map((await read(now, (tx) => tx.many<{ id: number; name: string }>(sql`select id, name from accounts where tenant_id = ${tenantId}`))).map((a) => [a.name, a.id]));
    const acc = (name: string) => {
      const id = chart.get(name);
      if (!id) throw new Error(`no account called ${name}`);
      return id;
    };
    await write(now, (tx) => ensurePeriod(tx, now, today));
    const months = (await read(now, (tx) => tx.many<{ id: number; label: string; start_date: string; end_date: string }>(sql`select id, label, start_date, end_date from periods where tenant_id = ${tenantId} and start_date <= ${today} order by start_date`)));

    const r = await replay(demo, data, t, today, { ctxFor, accountId: acc });

    // What a running venue also has every month, which the prototype did not cover
    const big = t.id === "t1";
    const accountant = "Bishnu Adhikari";
    const as = (date: string, hour = 11) => ctxFor(accountant, r.at(date, hour), "books.post");
    for (const [i, m] of months.entries()) {
      const after = (n: number) => addDays(m.end_date, n);
      const spend = (date: string, account: string, description: string, amount: number, payee: string, tds = 0) =>
        r.add(date, 2, () => {
          const ctx = as(date);
          return write(ctx, (tx) => money.expense(tx, ctx, S.expense.parse({ date, accountId: acc("Bank – NIC Asia"), payee, reference: `Bank ref ${81200 + i * 10}`, tds: paisa(tds), lines: [{ accountId: acc(account), description, net: paisa(amount) }] })));
        });
      spend(after(1), "Salaries", `Staff salaries for ${m.label}`, big ? 168000 : 92000, big ? "Monthly staff (7 people)" : "Monthly staff (4 people)");
      spend(addDays(m.start_date, 2), "Rent", `Land rent for ${m.label}`, big ? 120000 : 55000, big ? "Shrestha Land & Building" : "Lakeside Properties", big ? 12000 : 5500);
      const drinks = addDays(m.start_date, 8);
      r.add(drinks, 1, () => {
        const ctx = as(drinks);
        return write(ctx, (tx) => bills.createBill(tx, ctx, S.bill.parse({
          supplier: { name: "Coca-Cola Distributor (Bottlers Nepal)", phone: "9801234567" }, billNo: `BNL-${6610 + i * 37}`, billDate: drinks, dueDate: addDays(drinks, 21),
          lines: [{ accountId: acc("Beverages"), description: "Soft drinks, assorted", qty: big ? 60 : 25, unit: "crate", net: paisa(big ? 42000 : 17500), vatRateBp: 1300 }, { accountId: acc("Beverages"), description: "Mineral water", qty: big ? 80 : 30, unit: "jar", net: paisa(big ? 9600 : 3600), vatRateBp: 1300 }],
          payNow: i < months.length - 1 ? { accountId: acc("Bank – NIC Asia"), amount: Math.round(paisa(big ? 51600 : 21100) * 1.13), reference: `NIC chq ${304500 + i}` } : undefined,
        })));
      });
      if (i === months.length - 1) continue;
      r.add(after(18), 6, async () => {
        const ctx = as(after(18), 14);
        const v = await read(ctx, (tx) => reports.vat(tx, ctx, m.start_date, m.end_date));
        if (v.net > 0) await write(ctx, (tx) => money.taxPayment(tx, ctx, S.taxPayment.parse({ kind: "vat", date: after(18), accountId: acc("Bank – NIC Asia"), amount: v.net, inputCredit: v.input, reference: `VAT return ${m.label}` })));
        const tds = big ? 12000 : 5500;
        await write(ctx, (tx) => money.taxPayment(tx, ctx, S.taxPayment.parse({ kind: "tds", date: after(18), accountId: acc("Bank – NIC Asia"), amount: paisa(tds), reference: `TDS ${m.label}` })));
      });
    }
    await history({ big, today, months, replay: r, ctxFor, acc, vat: t.vatRegistered, accountant, laterDeposits: (day) => data.transfers.filter((x) => x.tenantId === t.id && x.from === "Main Cash" && x.date >= day).reduce((a, x) => a + paisa(x.amount), 0) });
    // Older months are closed, last month is with the accountant for review, this month is open
    for (const [i, m] of months.entries()) {
      const left = months.length - 1 - i;
      if (left === 0) break;
      // after everything else of that day
      const set = (name: string, n: number, h: number, action: "review" | "close" | "reopen", reason = "") => {
        const day = addDays(m.end_date, n) > today ? today : addDays(m.end_date, n);
        r.add(day, 9 + h / 100, async () => {
          const ctx = ctxFor(name, `${day}T${h}:20:00+05:45`, action === "reopen" ? "month.reopen" : "month.close");
          await write(ctx, (tx) => periods.setPeriod(tx, ctx, m.id, action, reason));
        });
      };
      set("Bishnu Adhikari", 6, 10, "review");
      if (left === 1) break;
      set("Krishna Shrestha", 7, 17, "close");
      if (left === 2) {
        set("Krishna Shrestha", 9, 11, "reopen", "Missed NEA electricity bill for the month");
        set("Krishna Shrestha", 9, 12, "close");
      }
    }
    const steps = await r.run();

    const h = await read(now, (tx) => books.health(tx, now));
    if (!h.ok) throw new Error(`Sample data did not reconcile: ${h.checks.filter((c) => !c.ok).map((c) => c.title).join(", ")}`);
    log(`Sample data: ${t.name}, ${steps} steps entered, ${h.entries} transactions posted, all checks passed.`);
  }
}

interface HistoryArgs {
  big: boolean;
  today: string;
  months: { label: string; start_date: string; end_date: string }[];
  replay: Awaited<ReturnType<typeof replay>>;
  ctxFor: (name: string, clock: string, needs: Permission) => Ctx;
  acc: (name: string) => number;
  vat: boolean;
  accountant: string;
  /** Cash the prototype's own records will bank later, so it must still be in the box */
  laterDeposits: (day: string) => number;
}

/** Events from the earlier months, with what they cost. Wedding season starts in Mangsir, so the months build up to it. */
async function history({ big, today, months, replay: r, ctxFor, acc, vat, accountant, laterDeposits }: HistoryArgs) {
  let n = big ? 7 : 1234;
  const rnd = () => ((n = (n * 48271) % 2147483647) / 2147483647);
  const between = (a: number, b: number, step = 1) => Math.round((a + rnd() * (b - a)) / step) * step;
  const pick = <T,>(x: T[]) => x[Math.floor(rnd() * x.length)];
  const FIRST = ["Aarav", "Sushma", "Prabin", "Nisha", "Dipesh", "Kabita", "Manoj", "Rojina", "Santosh", "Anjali", "Bibek", "Sarita", "Roshan", "Puja", "Kiran", "Laxmi"];
  const LAST = ["Maharjan", "Karki", "Tamang", "Basnet", "Shrestha", "Poudel", "Magar", "Khadka", "Dangol", "Acharya", "Lama", "Bhandari"];
  const HALLS = big ? ["Royal Hall", "Crystal Hall", "Garden Pavilion"] : ["Lakeside Hall", "Fewa Garden"];
  const FOOD = ["Kalimati Traders", "Bhatbhateni Wholesale", "Himalayan Meat Suppliers", "Dairy Development Corp."];
  const desk = big ? "Sabina Gurung" : "Anish (Pokhara desk)";
  const manager = big ? "Ram Bahadur Thapa" : "Sunita Poudel";
  const perMonth = big ? [3, 4, 7, 8] : [2, 3, 4, 5];
  let no = 0;

  const event = (date: string, o: { type?: string; state?: "done" | "waiting" | "cancelled"; due?: number; complaint?: boolean }) => {
    const seq = ++no;
    const small = rnd() < 0.3;
    const type = o.type ?? (small ? pick(["Pasni", "Birthday", "Anniversary"]) : pick(["Wedding", "Reception", "Bratabandha", "Corporate event", "Engagement"]));
    const guests = small ? between(80, 160, 10) : between(180, big ? 420 : 300, 10);
    const hall = between(40, big ? 130 : 80, 5) * 1000;
    const catering = guests * between(11, 18) * 100;
    const service = between(0, 60, 5) * 1000;
    const discount = rnd() < 0.3 ? between(5, 20, 5) * 1000 : 0;
    const taxable = hall + catering + service - discount;
    const total = taxable + (vat ? Math.round(taxable * 0.13) : 0);
    const name = `${pick(FIRST)} ${pick(LAST)}`;
    const opened = months[0].start_date;
    let made = addDays(date, -between(18, 55));
    if (made < opened) made = opened;
    const ref = `BK-2083-${String(9000 + seq)}`;
    let id = 0;
    r.add(made, 1, async () => {
      const ctx = ctxFor(desk, r.at(made, 12), "events.manage");
      id = (await write(ctx, (tx) => ev.createEvent(tx, ctx, S.eventCreate.parse({ bookingRef: ref, customerName: name, customerPhone: `98${between(41000000, 69999999)}`, eventType: type, eventDate: date, shift: pick(["Morning", "Evening"]), hall: pick(HALLS), guests, hallAmount: paisa(hall), cateringAmount: paisa(catering), serviceAmount: paisa(service), discount: paisa(discount) })))).id;
    });
    const take = (on: string, amount: number, order: number) => {
      const [method, account] = pick([["Cash", "Main Cash"], ["Cash", "Main Cash"], ["Fonepay QR", "Bank – NIC Asia"], ["Bank Transfer", "Bank – NIC Asia"], ["Cheque", "Bank – NIC Asia"], ["eSewa", "eSewa Wallet"], ["Khalti", "Khalti Wallet"]]);
      r.add(on, order, () => {
        const ctx = ctxFor(desk, r.at(on, 14), "money.collect");
        return write(ctx, (tx) => ev.collect(tx, ctx, id, S.collect.parse({ amount: paisa(amount), accountId: acc(account), date: on, method })));
      });
      return amount;
    };
    let paid = take(made, Math.round((total * between(25, 40)) / 100 / 5000) * 5000, 2);
    if (o.state === "cancelled") {
      const day = addDays(date, -6);
      r.add(day, 4, async () => {
        const ctx = ctxFor(manager, r.at(day, 12), "events.manage");
        await write(ctx, (tx) => ev.cancel(tx, ctx, id, "Family bereavement, event called off"));
        const own = ctxFor("Krishna Shrestha", r.at(day, 16), "refunds");
        const back = Math.round((paid * 0.6) / 1000) * 1000;
        await write(own, (tx) => ev.refund(tx, own, id, S.refund.parse({ amount: paisa(back), accountId: acc("Bank – NIC Asia"), date: day, reason: "60% returned as per booking terms" })));
        await write(own, (tx) => ev.forfeit(tx, own, id, S.eventAmountReason.parse({ amount: paisa(paid - back), date: day, reason: "40% kept as per booking terms" })));
      });
      return;
    }
    const mid = addDays(date, -between(3, 10));
    if (mid > made) paid += take(mid, Math.round((total * between(15, 30)) / 100 / 5000) * 5000, 2);
    if (o.state === "waiting") return;
    r.add(date, 3, () => {
      const ctx = ctxFor(manager, r.at(date, 22), "events.manage");
      return write(ctx, (tx) => ev.complete(tx, ctx, id, S.complete.parse({})));
    });
    const rest = total - paid - (o.due ?? 0);
    if (rest > 0) take(addDays(date, between(0, 6)), rest, 4);
    if (o.complaint) {
      const day = addDays(date, 8);
      r.add(day, 5, () => {
        const ctx = ctxFor("Krishna Shrestha", r.at(day, 13), "refunds");
        return write(ctx, (tx) => ev.creditNote(tx, ctx, id, S.creditNote.parse({ amount: paisa(vat ? 11300 : 10000), date: day, reason: "Air conditioning failed for an hour", refundFrom: acc("Main Cash") })));
      });
    }
    // what the event cost: food on credit, helpers in cash
    const food = Math.round((catering * between(30, 38)) / 100 / 500) * 500;
    const bought = addDays(date, -1);
    const supplier = pick(FOOD);
    r.add(bought, 1, async () => {
      const ctx = ctxFor(accountant, r.at(bought, 8), "books.post");
      const b = await write(ctx, (tx) => bills.createBill(tx, ctx, S.bill.parse({ supplier: { name: supplier }, billNo: `${supplier.slice(0, 3).toUpperCase()}-${2083}-${2000 + seq * 3}`, billDate: bought, dueDate: addDays(bought, 30), lines: [{ accountId: acc("Food & Ingredients"), description: `Food for ${name}'s ${type.toLowerCase()} (${guests} guests)`, net: paisa(food) }] })));
      bill = b.billId;
    });
    let bill = 0;
    const payDay = addDays(bought, between(12, 28));
    r.add(payDay, 2, async () => {
      const ctx = ctxFor(accountant, r.at(payDay, 16), "books.post");
      const s = await write(ctx, (tx) => tx.one<{ supplier_id: number }>(sql`select supplier_id from bills where id = ${bill}`));
      await write(ctx, (tx) => bills.payBills(tx, ctx, S.billPayment.parse({ supplierId: s.supplier_id, accountId: acc("Bank – NIC Asia"), date: payDay, reference: `NIC chq ${305000 + seq}`, allocations: [{ billId: bill, amount: paisa(food) }] })));
    });
    const wages = Math.round((guests * 75) / 500) * 500;
    r.add(date, 2, () => {
      const ctx = ctxFor(accountant, r.at(date, 21), "books.post");
      return write(ctx, (tx) => money.expense(tx, ctx, S.expense.parse({ date, accountId: acc("Main Cash"), payee: `Event staff (${Math.round(guests / 20)} people)`, lines: [{ accountId: acc("Daily Wages"), description: `Waiters and helpers, ${name}'s ${type.toLowerCase()}`, net: paisa(wages) }] })));
    });
  };

  for (const [i, count] of perMonth.entries()) {
    const m = months[i];
    if (!m || m.end_date >= today) break;
    for (let k = 0; k < count; k++) {
      const date = addDays(m.start_date, Math.min(29, Math.round(5 + ((k + rnd() * 0.8) * 24) / count)));
      event(date, { due: i === 1 && k === 0 ? (big ? 85000 : 30000) : i === 2 && k === 2 ? 60000 : i === 3 && k === 5 ? 140000 : 0, complaint: i === 3 && k === 1 });
    }
    if (i === 2) event(addDays(m.start_date, 20), { state: "cancelled", type: "Engagement" });
  }
  event(addDays(today, -2), { state: "waiting", type: "Reception" });
  if (big) event(addDays(today, -1), { state: "waiting", type: "Wedding" });

  // cash above one lakh goes to the bank twice a month
  for (const m of months)
    for (const day of [addDays(m.start_date, 11), addDays(m.start_date, 25)])
      r.add(day, 6, async () => {
        const ctx = ctxFor(accountant, r.at(day, 15), "books.post");
        const spare = Math.floor(((await read(ctx, (tx) => money.balanceAt(tx, ctx, acc("Main Cash"), day))) - paisa(100000) - laterDeposits(day)) / paisa(5000)) * paisa(5000);
        if (spare > 0) await write(ctx, (tx) => money.transfer(tx, ctx, S.transfer.parse({ date: day, fromId: acc("Main Cash"), toId: acc("Bank – NIC Asia"), amount: spare, reference: "Cash deposit" })));
      });
}
