import { describe, expect, it } from "vitest";
import { addDays } from "@/shared/dates";
import { ago, balances, code, makeEvent, R, today, venue, type Venue } from "./helpers";
import { read, sql, write } from "@/server/core/db";
import * as bills from "@/server/modules/accounts/bills";
import * as ev from "@/server/core/events";
import * as lists from "@/server/core/lists";
import * as books from "@/server/modules/accounts/lists";
import * as money from "@/server/modules/accounts/money";
import * as reports from "@/server/modules/accounts/reports";
import { logPrint } from "@/server/core/prints";
import * as S from "@/shared/schemas";

// The front-desk story from the Mandap demo (ui-demo/index.html), played against the real ledger: hold, advance with
// the venue's bill-book number, a second payment, a mistake reversed, the event completed, a late payment; and a
// second family who cancels, gets part back, and the venue keeps the rest.

const w = <T>(v: Venue, fn: Parameters<typeof write<T>>[1]) => write(v.ctx, fn);
const take = (v: Venue, id: number, amount: number, date: string, account: string, more: object = {}) =>
  w(v, (tx) => ev.collect(tx, v.ctx, id, S.collect.parse({ amount, accountId: v.acc(account), date, ...more })));
const held = (v: Venue, id: number) => read(v.ctx, (tx) => ev.eventBalances(tx, v.ctx, id));
const status = (v: Venue, id: number) => read(v.ctx, (tx) => tx.one<{ status: string }>(sql`select status from events where id = ${id}`)).then((r) => r.status);
const healthy = async (v: Venue) => expect((await read(v.ctx, (tx) => books.health(tx, v.ctx))).checks.filter((c) => !c.ok)).toEqual([]);

describe("the Mandap demo's desk flow", () => {
  it("hold, advance, payment, reversal, completion, late payment: the same balances the demo shows", async () => {
    const v = await venue();
    // 1,00,000 hall + 3,50,000 food + 50,000 services = 5,00,000 before VAT, 65,000 VAT, 5,65,000 in all
    const e = await makeEvent(v, { status: "tentative", eventDate: ago(3) });

    // the advance confirms the hold, and keeps the number of the VAT bill written in the venue's own bill book
    const adv = await take(v, e.id, R(150000), ago(30), "Bank Account", { method: "Fonepay QR", billBookNo: "4431" });
    expect(await status(v, e.id)).toBe("confirmed");
    expect((await read(v.ctx, (tx) => lists.entry(tx, v.ctx, adv.id))).entry).toMatchObject({ bill_book_no: "4431", method: "Fonepay QR" });

    await take(v, e.id, R(100000), ago(10), "Main Cash");
    // typed 5,000 by mistake: never deleted, reversed with a reason, and both entries stay
    const wrong = await take(v, e.id, R(5000), ago(10), "Main Cash");
    await w(v, (tx) => money.reverse(tx, v.ctx, wrong.id, S.reverse.parse({ reason: "wrong amount typed" })));
    expect(await held(v, e.id)).toEqual({ advances: R(250000), receivable: 0 });
    expect(await balances(v)).toEqual({ "Bank Account": R(150000), "Main Cash": R(100000), "Customer Advances": -R(250000) });

    // completion: the advance is applied, the rest is owed, income and VAT are recorded once
    await w(v, (tx) => ev.complete(tx, v.ctx, e.id, S.complete.parse({})));
    expect(await held(v, e.id)).toEqual({ advances: 0, receivable: R(315000) });
    expect(await balances(v)).toEqual({
      "Bank Account": R(150000), "Main Cash": R(100000), "Customer Receivable": R(315000),
      "Hall Rental Income": -R(100000), "Catering Income": -R(350000), "Service Income": -R(50000), "VAT Payable": -R(65000),
    });

    // money after the event pays off the due; what is still owed is late
    await take(v, e.id, R(200000), ago(1), "Main Cash");
    expect(await held(v, e.id)).toEqual({ advances: 0, receivable: R(115000) });
    const late = await read(v.ctx, (tx) => reports.receivables(tx, v.ctx));
    expect(late.rows.map((r) => [r.id, r.due])).toEqual([[e.id, R(115000)]]);

    // the VAT sales register carries the bill-book number from the receipt
    const vat = await read(v.ctx, (tx) => reports.vat(tx, v.ctx, ago(40), today));
    expect(vat.sales).toHaveLength(1);
    expect(vat.sales[0]).toMatchObject({ kind: "invoice", bill_book_no: "4431", taxable: R(500000), vat: R(65000) });
    await healthy(v);
  });

  it("a bill-book number given at completion wins over the receipts'", async () => {
    const v = await venue();
    const e = await makeEvent(v, { eventDate: ago(2) });
    await take(v, e.id, R(100000), ago(20), "Main Cash", { billBookNo: "4431" });
    await w(v, (tx) => ev.complete(tx, v.ctx, e.id, S.complete.parse({ billBookNo: "4502" })));
    const vat = await read(v.ctx, (tx) => reports.vat(tx, v.ctx, ago(30), today));
    expect(vat.sales[0].bill_book_no).toBe("4502");
  });

  it("cancel in one step: part refunded, the rest kept as a cancellation fee", async () => {
    const v = await venue();
    const e = await makeEvent(v, { eventDate: addDays(today, 45) });
    await take(v, e.id, R(50000), ago(20), "Bank Account");

    const bad = S.cancelSettle.safeParse({ reason: "family changed the date", date: today, refund: R(40000) });
    expect(bad.success).toBe(false); // a refund needs the account it is paid from
    expect(await code(w(v, (tx) => ev.cancelAndSettle(tx, v.ctx, e.id, S.cancelSettle.parse({ reason: "family changed the date", date: today, refund: R(60000), accountId: v.acc("Bank Account") }))))).toBe("OVER_HELD");
    expect(await status(v, e.id)).toBe("confirmed"); // the refused attempt changed nothing

    const r = await w(v, (tx) => ev.cancelAndSettle(tx, v.ctx, e.id, S.cancelSettle.parse({ reason: "family changed the date", date: today, refund: R(40000), accountId: v.acc("Bank Account") })));
    expect(r.held).toBe(R(50000));
    expect(r.refund && r.kept).toBeTruthy();
    expect(await status(v, e.id)).toBe("cancelled");
    expect(await held(v, e.id)).toEqual({ advances: 0, receivable: 0 });
    expect(await balances(v)).toEqual({ "Bank Account": R(10000), "Cancellation Income": -R(10000) });

    // brought back: the kept fee is the family's again and counts towards their bill
    await w(v, (tx) => ev.reinstate(tx, v.ctx, e.id, "they came back"));
    expect(await held(v, e.id)).toEqual({ advances: R(10000), receivable: 0 });
    await healthy(v);
  });

  it("cancel with keepRest off leaves the money held, for a family moving to another date", async () => {
    const v = await venue();
    const e = await makeEvent(v, { eventDate: addDays(today, 30) });
    await take(v, e.id, R(30000), ago(5), "Main Cash");
    const r = await w(v, (tx) => ev.cancelAndSettle(tx, v.ctx, e.id, S.cancelSettle.parse({ reason: "moving to Magh", date: today, keepRest: false })));
    expect(r).toMatchObject({ held: R(30000), refund: null, kept: null });
    expect(await held(v, e.id)).toEqual({ advances: R(30000), receivable: 0 });
  });

  it("prints: the first is the original, every later one a numbered copy", async () => {
    const v = await venue();
    const e = await makeEvent(v);
    const p = await take(v, e.id, R(10000), ago(12), "Main Cash");
    expect(await w(v, (tx) => logPrint(tx, v.ctx, p.id))).toEqual({ copy: 0, prints: 1 });
    expect(await w(v, (tx) => logPrint(tx, v.ctx, p.id))).toEqual({ copy: 1, prints: 2 });
    expect((await read(v.ctx, (tx) => lists.entry(tx, v.ctx, p.id))).entry).toMatchObject({ prints: 2 });
    // the log is permanent
    expect(await code(write(v.ctx, (tx) => tx.run(sql`delete from print_log where entry_id = ${p.id}`)))).not.toBe("OK");
    // front desk can print a customer's receipt, not a supplier payment
    const cost = await w(v, (tx) => money.expense(tx, v.ctx, S.expense.parse({ date: ago(3), accountId: v.acc("Main Cash"), lines: [{ accountId: v.acc("Daily Supplies"), description: "Candles", net: R(500) }] })));
    const desk = v.as("Front desk");
    expect(await code(write(desk, (tx) => logPrint(tx, desk, p.id)))).toBe("OK");
    expect(await code(write(desk, (tx) => logPrint(tx, desk, cost.id)))).toBe("FORBIDDEN");
  });

  it("cash check by staff: today's takings per person and account, reversed receipts left out", async () => {
    const v = await venue();
    const e = await makeEvent(v, { eventDate: addDays(today, 20) });
    const desk = v.as("Front desk");
    await take(v, e.id, R(20000), today, "Main Cash");
    await write(desk, (tx) => ev.collect(tx, desk, e.id, S.collect.parse({ amount: R(15000), accountId: v.acc("Main Cash"), date: today })));
    await write(desk, (tx) => ev.collect(tx, desk, e.id, S.collect.parse({ amount: R(30000), accountId: v.acc("eSewa Wallet"), date: today })));
    const wrong = await write(desk, (tx) => ev.collect(tx, desk, e.id, S.collect.parse({ amount: R(999), accountId: v.acc("Main Cash"), date: today })));
    await w(v, (tx) => money.reverse(tx, v.ctx, wrong.id, S.reverse.parse({ reason: "typed twice" })));
    await take(v, e.id, R(7000), ago(1), "Main Cash"); // yesterday: not in today's count

    const t = await read(v.ctx, (tx) => reports.takings(tx, v.ctx, today));
    expect(t.staff).toEqual([
      { name: "Test Front desk", byAccount: { [v.acc("Main Cash")]: R(15000), [v.acc("eSewa Wallet")]: R(30000) }, cash: R(15000), total: R(45000) },
      { name: "Test Owner", byAccount: { [v.acc("Main Cash")]: R(20000) }, cash: R(20000), total: R(20000) },
    ]);
    expect(t).toMatchObject({ receipts: 3, cash: R(35000), total: R(65000) });
    expect(t.accounts.map((a) => a.name)).toEqual(["Main Cash", "eSewa Wallet"]);
  });

  it("profit per event: income before VAT, less the bills and expenses entered for it", async () => {
    const v = await venue();
    const e = await makeEvent(v, { eventDate: ago(4) });
    const other = await makeEvent(v, { eventDate: ago(4), customerName: "Ram Karki" });
    await take(v, e.id, R(100000), ago(30), "Main Cash");
    const decorator = await w(v, (tx) => money.expense(tx, v.ctx, S.expense.parse({ date: ago(4), accountId: v.acc("Main Cash"), eventId: e.id, lines: [{ accountId: v.acc("Daily Wages"), description: "Waiters", net: R(20000) }] })));
    await w(v, (tx) => bills.createBill(tx, v.ctx, S.bill.parse({ supplier: { name: "Kalimati Traders" }, billNo: "K-77", billDate: ago(6), dueDate: ago(1), eventId: e.id, lines: [{ accountId: v.acc("Food & Ingredients"), description: "Rice and meat", net: R(100000), vatRateBp: 0 }] })));
    await w(v, (tx) => money.expense(tx, v.ctx, S.expense.parse({ date: ago(4), accountId: v.acc("Main Cash"), lines: [{ accountId: v.acc("Electricity & Water"), description: "NEA bill", net: R(9000) }] })));

    // the costs never touch what the family owes or has paid
    expect(await held(v, e.id)).toEqual({ advances: R(100000), receivable: 0 });
    await w(v, (tx) => ev.complete(tx, v.ctx, e.id, S.complete.parse({})));
    await w(v, (tx) => ev.complete(tx, v.ctx, other.id, S.complete.parse({})));
    expect(await held(v, e.id)).toEqual({ advances: 0, receivable: R(465000) });

    const p = await read(v.ctx, (tx) => reports.eventProfit(tx, v.ctx, ago(10), today));
    expect(p.rows.map((r) => [r.customer_name, r.income, r.costs, r.profit])).toEqual([
      ["Sita Shrestha", R(500000), R(120000), R(380000)],
      ["Ram Karki", R(500000), 0, R(500000)],
    ]);
    expect(p).toMatchObject({ income: R(1000000), costs: R(120000), profit: R(880000), withCosts: 1 });

    // a cost entered by mistake is reversed like any other, and leaves the event's profit
    await w(v, (tx) => money.reverse(tx, v.ctx, decorator.id, S.reverse.parse({ reason: "was for another event" })));
    const after = await read(v.ctx, (tx) => reports.eventProfit(tx, v.ctx, ago(10), today));
    expect(after.rows[0].costs).toBe(R(100000));
    // front desk still cannot open a supplier expense, even one tagged to an event
    expect((await read(v.ctx, (tx) => lists.entry(tx, v.ctx, decorator.id))).entry.event_id).toBeNull();
    await healthy(v);
  });

  it("profit per event counts food bought as kitchen stock, where stock is tracked", async () => {
    const v = await venue({ policy: "inventory" });
    const e = await makeEvent(v, { eventDate: ago(3) });
    await w(v, (tx) => bills.createBill(tx, v.ctx, S.bill.parse({ supplier: { name: "Kalimati Traders" }, billNo: "K-9", billDate: ago(5), dueDate: ago(1), eventId: e.id, lines: [{ accountId: v.acc("Food & Ingredients"), description: "Rice", net: R(60000), vatRateBp: 0 }] })));
    expect((await balances(v))["Kitchen Stock"]).toBe(R(60000));
    await w(v, (tx) => ev.complete(tx, v.ctx, e.id, S.complete.parse({})));
    const p = await read(v.ctx, (tx) => reports.eventProfit(tx, v.ctx, ago(10), today));
    expect(p.rows[0]).toMatchObject({ income: R(500000), costs: R(60000), profit: R(440000) });
  });

  it("an extra charge never borrows the receipt's bill-book number", async () => {
    const v = await venue();
    const e = await makeEvent(v, { eventDate: ago(3) });
    await take(v, e.id, R(100000), ago(20), "Main Cash", { billBookNo: "4431" });
    await w(v, (tx) => ev.complete(tx, v.ctx, e.id, S.complete.parse({})));
    await w(v, (tx) => ev.extraCharge(tx, v.ctx, e.id, S.extraCharge.parse({ part: "catering", amount: R(10000), description: "20 extra plates", date: ago(2) })));
    const vat = await read(v.ctx, (tx) => reports.vat(tx, v.ctx, ago(30), today));
    expect(vat.sales.map((s) => s.bill_book_no)).toEqual(["4431", ""]);
  });

  it("Money page: received, late, held and owed, with a reversed receipt left out", async () => {
    const v = await venue();
    const done = await makeEvent(v, { eventDate: ago(3) });
    const coming = await makeEvent(v, { eventDate: addDays(today, 40), customerName: "Hari Karki" });
    await makeEvent(v, { status: "tentative", eventDate: addDays(today, 50) }); // a hold owes nothing yet
    await take(v, done.id, R(200000), today, "Main Cash");
    await take(v, coming.id, R(100000), today, "Bank Account");
    const wrong = await take(v, coming.id, R(5000), today, "Main Cash");
    await w(v, (tx) => money.reverse(tx, v.ctx, wrong.id, S.reverse.parse({ reason: "typed twice" })));
    await w(v, (tx) => ev.complete(tx, v.ctx, done.id, S.complete.parse({ date: today })));

    const d = await read(v.ctx, async (tx) => lists.desk(tx, v.ctx, await reports.periodFor(tx, v.ctx, today)));
    expect(d.received).toEqual({ total: R(300000), n: 2 });
    expect(d.takenToday).toEqual({ total: R(300000), n: 2 });
    expect(d.held).toBe(R(100000));
    expect(d.late).toEqual({ total: R(365000), n: 1 });
    expect(d.owed.map((e) => [e.id, e.due])).toEqual([[done.id, R(365000)], [coming.id, R(465000)]]); // late first
  });

  it("Accounts page: the overview agrees with the ledger, and the journal lists every line once across pages", async () => {
    const v = await venue();
    const e = await makeEvent(v, { eventDate: today });
    await take(v, e.id, R(150000), today, "Main Cash");
    await w(v, (tx) => ev.complete(tx, v.ctx, e.id, S.complete.parse({ date: today })));
    // a bill with VAT: the supplier is owed all of it, and the tax office that much less
    await w(v, (tx) => bills.createBill(tx, v.ctx, S.bill.parse({ supplier: { name: "Kalimati Traders", pan: "301234567" }, billNo: "K-12", billDate: today, dueDate: addDays(today, 15), lines: [{ accountId: v.acc("Food & Ingredients"), description: "Rice", net: R(10000), vatRateBp: 1300 }] })));
    for (let i = 0; i < 105; i++) await w(v, (tx) => money.expense(tx, v.ctx, S.expense.parse({ date: today, accountId: v.acc("Main Cash"), lines: [{ accountId: v.acc("Daily Supplies"), description: `Item ${i}`, net: R(100) }] })));

    const o = await read(v.ctx, (tx) => reports.accountsOverview(tx, v.ctx));
    expect(o).toMatchObject({ advances: 0, due: R(415000), payable: R(11300), tax: R(63700), month: { vat: R(65000) }, pl: { income: R(500000), expense: R(20500), net: R(479500) } });
    expect(o.before?.end_date).toBe(addDays(o.month.start_date, -1));

    const page = (cursor?: string) => read(v.ctx, (tx) => reports.journal(tx, v.ctx, { from: today, to: today, cursor }));
    const first = await page();
    const second = await page(first.next!);
    const all = [...first.rows, ...second.rows];
    expect(second.next).toBeNull();
    expect(new Set(all.map((x) => x.id)).size).toBe(108);
    expect(all).toHaveLength(first.totals.entries);
    expect(first.totals.debit).toBe(first.totals.credit);
    expect(all.flatMap((x) => x.lines).reduce((a, l) => a + l.debit, 0)).toBe(first.totals.debit);
  });
});
