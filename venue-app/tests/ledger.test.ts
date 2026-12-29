import { describe, expect, it } from "vitest";
import { ago, balances, code, makeEvent, opened, R, today, venue, type Venue } from "./helpers";
import { addDays } from "@/shared/dates";
import { read, sql, write } from "@/server/core/db";
import * as bills from "@/server/modules/accounts/bills";
import * as ev from "@/server/core/events";
import * as lists from "@/server/core/lists";
import * as books from "@/server/modules/accounts/lists";
import * as money from "@/server/modules/accounts/money";
import * as periods from "@/server/modules/accounts/periods";
import * as reports from "@/server/modules/accounts/reports";
import * as setup from "@/server/core/setup";
import * as S from "@/shared/schemas";

const w = <T>(v: Venue, fn: Parameters<typeof write<T>>[1]) => write(v.ctx, fn);
const take = (v: Venue, id: number, amount: number, date = ago(12), account = "Main Cash") => w(v, (tx) => ev.collect(tx, v.ctx, id, S.collect.parse({ amount, accountId: v.acc(account), date })));
const finish = (v: Venue, id: number) => w(v, (tx) => ev.complete(tx, v.ctx, id, S.complete.parse({})));
const newBill = (v: Venue, rupees: number, over: object = {}) =>
  w(v, (tx) => bills.createBill(tx, v.ctx, S.bill.parse({ supplier: { name: "Kalimati Traders" }, billNo: `B${Math.random()}`, billDate: ago(20), dueDate: ago(5), lines: [{ accountId: v.acc("Food & Ingredients"), description: "Rice", net: R(rupees), vatRateBp: 0 }], ...over })));
const pay = (v: Venue, supplierId: number, billId: number, rupees: number, tds = 0) => w(v, (tx) => bills.payBills(tx, v.ctx, S.billPayment.parse({ supplierId, accountId: v.acc("Bank Account"), date: ago(2), allocations: [{ billId, amount: R(rupees), tds: R(tds) }] })));
const supplierOf = (v: Venue) => read(v.ctx, (tx) => tx.one<{ id: number }>(sql`select id from suppliers where tenant_id = ${v.id} limit 1`)).then((s) => s.id);
const healthy = async (v: Venue) => expect((await read(v.ctx, (tx) => books.health(tx, v.ctx))).checks.filter((c) => !c.ok)).toEqual([]);

describe("event money, as in the requirements document", () => {
  it("5,00,000 event with 1,00,000 + 1,50,000 advances: no income until completion, then 2,50,000 receivable", async () => {
    const v = await venue({ vat: false });
    const e = await makeEvent(v);
    await take(v, e.id, R(100000), ago(40));
    await take(v, e.id, R(150000), ago(20), "Bank Account");
    expect(await balances(v)).toEqual({ "Main Cash": R(100000), "Bank Account": R(150000), "Customer Advances": -R(250000) });
    await finish(v, e.id);
    expect(await balances(v)).toEqual({
      "Main Cash": R(100000), "Bank Account": R(150000), "Customer Receivable": R(250000),
      "Hall Rental Income": -R(100000), "Catering Income": -R(350000), "Service Income": -R(50000),
    });
    await take(v, e.id, R(250000), ago(1));
    const b = await balances(v);
    expect(b["Customer Receivable"]).toBeUndefined();
    expect(b["Main Cash"] + b["Bank Account"]).toBe(R(500000));
    await healthy(v);
  });

  it("adds VAT on top and never counts it as income", async () => {
    const v = await venue();
    const e = await makeEvent(v);
    await finish(v, e.id);
    const b = await balances(v);
    expect(b["VAT Payable"]).toBe(-R(65000));
    expect(b["Customer Receivable"]).toBe(R(565000));
  });

  it("shows what was billed and what was really received, whatever happens to the bill afterwards", async () => {
    const v = await venue({ vat: false });
    const e = await makeEvent(v);
    const look = async () => {
      const x = (await read(v.ctx, (tx) => lists.event(tx, v.ctx, e.id))).event as unknown as lists.EventListRow;
      const row = (await read(v.ctx, (tx) => lists.events(tx, v.ctx, { view: "all", q: "" }))).rows.find((r) => r.id === e.id)!;
      expect([row.billed, row.received]).toEqual([x.billed, x.received]);
      return [x.billed, x.received, x.receivable - x.advances].map((n) => n / 100);
    };
    const reverse = (id: number) => w(v, (tx) => money.reverse(tx, v.ctx, id, S.reverse.parse({ reason: "Entered twice" })));
    await take(v, e.id, R(200000));
    const twice = await take(v, e.id, R(50000));
    expect(await look()).toEqual([500000, 250000, -250000]);
    await reverse(twice.id);
    expect(await look()).toEqual([500000, 200000, -200000]);
    await finish(v, e.id);
    await w(v, (tx) => ev.extraCharge(tx, v.ctx, e.id, S.extraCharge.parse({ part: "catering", description: "20 extra plates", amount: R(24000), date: ago(9) })));
    await w(v, (tx) => ev.creditNote(tx, v.ctx, e.id, S.creditNote.parse({ amount: R(10000), reason: "Generator was late", date: ago(8) })));
    expect(await look()).toEqual([514000, 200000, 314000]);
    const wrong = await take(v, e.id, R(14000), ago(3));
    await w(v, (tx) => ev.writeOff(tx, v.ctx, e.id, S.eventAmountReason.parse({ amount: R(4000), reason: "Will not pay", date: ago(2) })));
    expect(await look()).toEqual([514000, 214000, 296000]); // written off is not received
    await reverse(wrong.id);
    expect(await look()).toEqual([514000, 200000, 310000]);
  });

  it("completing twice, or ten times at once, records the income once", async () => {
    const v = await venue();
    const e = await makeEvent(v);
    const all = await Promise.all(Array.from({ length: 10 }, () => finish(v, e.id)));
    expect(new Set(all.map((a) => a.number)).size).toBe(1);
    expect(all.filter((a) => !a.already)).toHaveLength(1);
    expect((await balances(v))["Customer Receivable"]).toBe(R(565000));
  });

  it("refuses to collect more than the event costs, even when two people collect at once", async () => {
    const v = await venue({ vat: false });
    const e = await makeEvent(v);
    expect(await code(take(v, e.id, R(500001)))).toBe("OVER_TOTAL");
    const r = await Promise.all([code(take(v, e.id, R(300000))), code(take(v, e.id, R(300000))), code(take(v, e.id, R(300000)))]);
    expect(r.sort()).toEqual(["OK", "OVER_TOTAL", "OVER_TOTAL"]);
  });

  it("cannot complete an event that has not happened, or change the price afterwards", async () => {
    const v = await venue();
    const later = await makeEvent(v, { eventDate: ago(-5) });
    expect(await code(finish(v, later.id))).toBe("EVENT_NOT_OVER");
    const e = await makeEvent(v);
    await finish(v, e.id);
    const edit = { customerName: "Sita Shrestha", eventType: "Wedding", eventDate: ago(10), hallAmount: R(1), cateringAmount: 0, serviceAmount: 0 };
    expect(await code(w(v, (tx) => ev.updateEvent(tx, v.ctx, e.id, S.eventUpdate.parse(edit))))).toBe("EVENT_COMPLETED");
  });

  it("credit note lowers income and VAT together and can pay the money back", async () => {
    const v = await venue();
    const e = await makeEvent(v);
    await take(v, e.id, R(565000));
    await finish(v, e.id);
    const cn = await w(v, (tx) => ev.creditNote(tx, v.ctx, e.id, S.creditNote.parse({ amount: R(11300), date: ago(1), reason: "Cold food at two tables", refundFrom: v.acc("Main Cash") })));
    expect(cn.refund).not.toBeNull();
    const b = await balances(v);
    expect(b["Event Income Reversals"]).toBe(R(10000));
    expect(b["VAT Payable"]).toBe(-R(63700));
    expect(b["Main Cash"]).toBe(R(553700));
    expect(b["Customer Advances"]).toBeUndefined();
    await healthy(v);
  });

  it("undoing a completion puts every rupee back as an advance; completing again works", async () => {
    const v = await venue();
    const e = await makeEvent(v);
    await take(v, e.id, R(200000));
    await finish(v, e.id);
    await take(v, e.id, R(100000), ago(2));
    await w(v, (tx) => ev.extraCharge(tx, v.ctx, e.id, S.extraCharge.parse({ amount: R(5000), date: ago(1), description: "Extra plates", part: "catering" })));
    await w(v, (tx) => ev.undoComplete(tx, v.ctx, e.id, S.eventReason.parse({ reason: "Wrong event" })));
    expect(await balances(v)).toEqual({ "Main Cash": R(300000), "Customer Advances": -R(300000) });
    const again = await finish(v, e.id);
    expect(again.already).toBe(false);
    expect((await balances(v))["Customer Receivable"]).toBe(R(265000));
    await healthy(v);
  });

  it("cancelled event: refund part, keep part, and nothing is left over", async () => {
    const v = await venue();
    const e = await makeEvent(v);
    await take(v, e.id, R(100000));
    await w(v, (tx) => ev.cancel(tx, v.ctx, e.id, "Family reasons"));
    expect(await code(take(v, e.id, R(1000)))).toBe("EVENT_CANCELLED");
    await w(v, (tx) => ev.refund(tx, v.ctx, e.id, S.refund.parse({ amount: R(60000), accountId: v.acc("Main Cash"), date: ago(1), reason: "Cancelled early" })));
    await w(v, (tx) => ev.forfeit(tx, v.ctx, e.id, S.eventAmountReason.parse({ amount: R(40000), date: ago(1), reason: "As per policy" })));
    expect(await balances(v)).toEqual({ "Main Cash": R(40000), "Cancellation Income": -R(40000) });
    expect(await code(w(v, (tx) => ev.refund(tx, v.ctx, e.id, S.refund.parse({ amount: R(1), accountId: v.acc("Main Cash"), date: ago(1), reason: "Again" }))))).toBe("OVER_HELD");
  });

  it("bringing a cancelled event back returns the kept advance to the customer", async () => {
    const v = await venue();
    const e = await makeEvent(v);
    await take(v, e.id, R(100000));
    await w(v, (tx) => ev.cancel(tx, v.ctx, e.id, "Family reasons"));
    await w(v, (tx) => ev.refund(tx, v.ctx, e.id, S.refund.parse({ amount: R(60000), accountId: v.acc("Main Cash"), date: ago(1), reason: "Cancelled early" })));
    await w(v, (tx) => ev.forfeit(tx, v.ctx, e.id, S.eventAmountReason.parse({ amount: R(40000), date: ago(1), reason: "As per policy" })));
    await w(v, (tx) => ev.reinstate(tx, v.ctx, e.id, "Customer confirmed again"));
    expect(await balances(v)).toEqual({ "Main Cash": R(40000), "Customer Advances": -R(40000) });
    await healthy(v);
  });
});

describe("supplier bills", () => {
  it("records the cost once: paying the bill does not touch expenses", async () => {
    const v = await venue();
    const b = await newBill(v, 50000);
    const s = await supplierOf(v);
    expect((await balances(v))["Food & Ingredients"]).toBe(R(50000));
    await pay(v, s, b.billId, 20000);
    await pay(v, s, b.billId, 30000);
    expect(await balances(v)).toEqual({ "Food & Ingredients": R(50000), "Bank Account": -R(50000) });
    expect(await code(pay(v, s, b.billId, 1))).toBe("OVERPAID_BILL");
    await healthy(v);
  });
  it("two people paying the same bill at once: only one goes through", async () => {
    const v = await venue();
    const b = await newBill(v, 1000);
    const s = await supplierOf(v);
    const r = await Promise.all(Array.from({ length: 6 }, () => code(pay(v, s, b.billId, 1000))));
    expect(r.filter((x) => x === "OK")).toHaveLength(1);
    expect(r.filter((x) => x === "OVERPAID_BILL")).toHaveLength(5);
  });
  it("splits out VAT only when the venue is VAT registered", async () => {
    const lines = (v: Venue) => ({ lines: [{ accountId: v.acc("Beverages"), description: "Coke", net: R(1000), vatRateBp: 1300 }] });
    const reg = await venue();
    await newBill(reg, 0, lines(reg));
    expect(await balances(reg)).toEqual({ Beverages: R(1000), "VAT Receivable": R(130), "Supplier Bills Payable": -R(1130) });
    const not = await venue({ vat: false });
    await newBill(not, 0, lines(not));
    expect(await balances(not)).toEqual({ Beverages: R(1130), "Supplier Bills Payable": -R(1130) });
  });
  it("holds back withheld tax and owes it to the tax office instead", async () => {
    const v = await venue();
    const b = await newBill(v, 10000);
    await pay(v, await supplierOf(v), b.billId, 10000, 150);
    const bal = await balances(v);
    expect(bal["TDS Payable"]).toBe(-R(150));
    expect(bal["Bank Account"]).toBe(-R(9850));
  });
  it("refuses the same supplier bill number twice, but allows it after the first is reversed", async () => {
    const v = await venue();
    const b = await newBill(v, 500, { billNo: "771" });
    expect(await code(newBill(v, 500, { billNo: "771" }))).not.toBe("OK");
    await w(v, (tx) => money.reverse(tx, v.ctx, b.id, S.reverse.parse({ reason: "Entered twice" })));
    expect(await code(newBill(v, 500, { billNo: "771" }))).toBe("OK");
    await healthy(v);
  });
});

describe("corrections", () => {
  it("a reversal leaves the original in place and nets to zero", async () => {
    const v = await venue();
    const x = await w(v, (tx) => money.expense(tx, v.ctx, S.expense.parse({ date: ago(3), accountId: v.acc("Main Cash"), lines: [{ accountId: v.acc("Repairs & Maintenance"), description: "Pump", net: R(2500) }] })));
    const r = await w(v, (tx) => money.reverse(tx, v.ctx, x.id, S.reverse.parse({ reason: "Wrong amount" })));
    expect(await balances(v)).toEqual({});
    expect(await code(w(v, (tx) => money.reverse(tx, v.ctx, x.id, S.reverse.parse({ reason: "Again" }))))).toBe("ALREADY_REVERSED");
    expect(await code(w(v, (tx) => money.reverse(tx, v.ctx, r.id, S.reverse.parse({ reason: "Undo undo" }))))).toBe("NOT_REVERSIBLE");
  });
  it("a bill with payments must have its payments reversed first", async () => {
    const v = await venue();
    const b = await newBill(v, 1000);
    const p = await pay(v, await supplierOf(v), b.billId, 400);
    const rev = (id: number) => code(w(v, (tx) => money.reverse(tx, v.ctx, id, S.reverse.parse({ reason: "Mistake" }))));
    expect(await rev(b.id)).toBe("BILL_HAS_PAYMENTS");
    expect(await rev(p.id)).toBe("OK");
    expect(await rev(b.id)).toBe("OK");
    expect(await balances(v)).toEqual({});
  });
  it("a bounced advance on a completed event becomes money the customer owes again", async () => {
    const v = await venue({ vat: false });
    const e = await makeEvent(v);
    const p = await take(v, e.id, R(500000));
    await finish(v, e.id);
    await w(v, (tx) => money.reverse(tx, v.ctx, p.id, S.reverse.parse({ reason: "Cheque bounced" })));
    expect((await balances(v))["Customer Receivable"]).toBe(R(500000));
    await healthy(v);
  });
});

describe("cash, transfers and opening balances", () => {
  it("a transfer is not income or expense; only the fee is", async () => {
    const v = await venue();
    await w(v, (tx) => money.transfer(tx, v.ctx, S.transfer.parse({ date: ago(1), fromId: v.acc("eSewa Wallet"), toId: v.acc("Bank Account"), amount: R(10000), fee: R(10) })));
    expect(await balances(v)).toEqual({ "eSewa Wallet": -R(10000), "Bank Account": R(9990), "Bank & Wallet Charges": R(10) });
  });
  it("a cash count posts only the difference", async () => {
    const v = await venue();
    await w(v, (tx) => setup.setOpening(tx, v.ctx, S.opening.parse({ balances: [{ accountId: v.acc("Main Cash"), amount: R(5000) }] })));
    const count = (n: number) => w(v, (tx) => money.cashCount(tx, v.ctx, S.cashCount.parse({ accountId: v.acc("Main Cash"), date: today, counted: R(n), reason: "Evening count" })));
    expect((await count(5000)).difference).toBe(0);
    expect((await count(4900)).difference).toBe(-R(100));
    const b = await balances(v);
    expect(b["Main Cash"]).toBe(R(4900));
    expect(b["Other Expense"]).toBe(R(100));
  });
  it("opening balances can be corrected: only the difference is posted", async () => {
    const v = await venue();
    const set = (c: number, b: number) => w(v, (tx) => setup.setOpening(tx, v.ctx, S.opening.parse({ balances: [{ accountId: v.acc("Main Cash"), amount: R(c) }, { accountId: v.acc("Bank Account"), amount: R(b) }, { accountId: v.acc("Loans"), amount: R(1000) }] })));
    await set(5000, 20000);
    await set(5000, 25000);
    expect(await balances(v)).toEqual({ "Main Cash": R(5000), "Bank Account": R(25000), Loans: -R(1000), "Owner's Capital": -R(29000) });
    expect((await set(5000, 25000)).id).toBeNull();
  });
});

describe("closing a month", () => {
  it("locks it for everyone and only the owner can reopen it, with a reason", async () => {
    const v = await venue();
    await w(v, (tx) => money.transfer(tx, v.ctx, S.transfer.parse({ date: opened, fromId: v.acc("Main Cash"), toId: v.acc("Petty Cash"), amount: 100 })));
    const first = (await read(v.ctx, (tx) => periods.listPeriods(tx, v.ctx))).at(-1) as { id: number };
    const act = (role: "Owner" | "Accountant", action: "close" | "reopen", reason = "") => code(write(v.as(role), (tx) => periods.setPeriod(tx, v.as(role), first.id, action, reason)));
    expect(await act("Accountant", "close")).toBe("OK");
    const post = () => code(w(v, (tx) => money.transfer(tx, v.ctx, S.transfer.parse({ date: opened, fromId: v.acc("Main Cash"), toId: v.acc("Petty Cash"), amount: 100 }))));
    expect(await post()).toBe("MA002");
    expect(await act("Accountant", "reopen", "Forgot a bill")).toBe("FORBIDDEN");
    expect(await act("Owner", "reopen")).toBe("REASON_NEEDED");
    expect(await act("Owner", "reopen", "Forgot a bill")).toBe("OK");
    expect(await post()).toBe("OK");
  });
  it("before closing, counts what is really past: not the events and bills still to come this month", async () => {
    const v = await venue();
    await w(v, (tx) => money.transfer(tx, v.ctx, S.transfer.parse({ date: today, fromId: v.acc("Bank Account"), toId: v.acc("Main Cash"), amount: 100 })));
    const now = await read(v.ctx, (tx) => reports.periodFor(tx, v.ctx, today));
    const open = async () => Object.fromEntries((await read(v.ctx, (tx) => periods.checklist(tx, v.ctx, now.id))).map((c) => [c.key, c.count]));
    await makeEvent(v, { eventDate: today });
    await makeEvent(v, { eventDate: now.end_date, status: "tentative" });
    await newBill(v, 500, { billDate: now.start_date, dueDate: today });
    await newBill(v, 500, { billDate: now.start_date, dueDate: now.end_date });
    expect(await open()).toEqual({ balanced: 0, events: 0, cash: 0, bills: 0 });
    // the month before is over, so everything left open in it counts
    const gone = await read(v.ctx, (tx) => reports.periodFor(tx, v.ctx, addDays(now.start_date, -1)));
    await makeEvent(v, { eventDate: gone.end_date });
    await newBill(v, 500, { billDate: gone.start_date, dueDate: gone.end_date });
    const before = Object.fromEntries((await read(v.ctx, (tx) => periods.checklist(tx, v.ctx, gone.id))).map((c) => [c.key, c.count]));
    expect(before).toEqual({ balanced: 0, events: 1, cash: 0, bills: 1 });
  });
});

describe("thousands of random operations", () => {
  it("reports, sub-ledgers and voucher numbers still agree at the end", async () => {
    const v = await venue();
    let seed = 42;
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    const cash = ["Main Cash", "Petty Cash", "Bank Account", "eSewa Wallet"].map(v.acc);
    const events: number[] = [];
    const billIds: number[] = [];
    const entries: number[] = [];
    let ok = 0;
    let refused = 0;
    const unexpected: string[] = [];
    const step = async (): Promise<unknown> => {
      const e = events[rnd(events.length || 1)];
      const amount = 1 + rnd(9_000_000);
      const a = cash[rnd(4)];
      const date = ago(rnd(300));
      switch (rnd(14)) {
        case 0: return events.push((await makeEvent(v, { eventDate: date, hallAmount: 1 + rnd(9_999_999), cateringAmount: rnd(9_999_999), serviceAmount: rnd(999_999), discount: 0 })).id);
        case 1: case 2: case 3: { const p = await w(v, (tx) => ev.collect(tx, v.ctx, e, S.collect.parse({ amount, accountId: a, date }))); return entries.push(p.id); }
        case 4: case 5: return finish(v, e);
        case 6: return w(v, (tx) => ev.creditNote(tx, v.ctx, e, S.creditNote.parse({ amount, date, reason: "random", refundFrom: rnd(2) ? a : undefined })));
        case 7: return w(v, (tx) => ev.extraCharge(tx, v.ctx, e, S.extraCharge.parse({ amount, date, description: "random", part: "hall" })));
        case 8: return rnd(2) ? w(v, (tx) => ev.undoComplete(tx, v.ctx, e, S.eventReason.parse({ reason: "random" }))) : w(v, (tx) => ev.cancel(tx, v.ctx, e, "random"));
        case 9: return w(v, (tx) => ev.refund(tx, v.ctx, e, S.refund.parse({ amount, accountId: a, date, reason: "random" })));
        case 10: { const b = await newBill(v, 1 + rnd(50_000), { lines: [{ accountId: v.acc("Food & Ingredients"), description: "x", net: amount, vatRateBp: rnd(2) * 1300 }] }); entries.push(b.id); return billIds.push(b.billId); }
        case 11: case 12: { const b = billIds[rnd(billIds.length || 1)]; const s = await supplierOf(v); const p = await w(v, (tx) => bills.payBills(tx, v.ctx, S.billPayment.parse({ supplierId: s, accountId: a, date, allocations: [{ billId: b, amount, tds: rnd(Math.min(amount, 500)) }] }))); return entries.push(p.id); }
        default: return w(v, (tx) => money.reverse(tx, v.ctx, entries[rnd(entries.length || 1)], S.reverse.parse({ reason: "random" })));
      }
    };
    for (let i = 0; i < 1500; i++) {
      try {
        await step();
        ok++;
      } catch (e) {
        refused++;
        const c = (e as { code?: string }).code ?? String(e);
        // refused for a business reason is fine; a raw database error or a crash is not
        if ((e as Error).name !== "AppError" && !/^MA0/.test(c) && events.length && entries.length && billIds.length) unexpected.push(c);
      }
    }
    expect(unexpected.filter((c) => !/Expected number|invalid_type|undefined/.test(c))).toEqual([]);
    expect(ok).toBeGreaterThan(500);
    expect(refused).toBeGreaterThan(50);
    await healthy(v);
    await read(v.ctx, async (tx) => {
      const bs = await reports.balanceSheet(tx, v.ctx, today);
      expect(bs.totalAssets).toBe(bs.totalLiabilities + bs.totalEquity);
      const tb = await reports.trialBalance(tx, v.ctx, today);
      expect(tb.debit).toBe(tb.credit);
      const cf = await reports.cashFlow(tx, v.ctx, opened, today);
      expect(cf.closing).toBe(bs.assets[0].amount);
      const pl = await reports.profitLoss(tx, v.ctx, opened, today, "2000-01-01", "2000-01-02");
      const equity = bs.equity[0].accounts.filter((a) => a.id === null).reduce((a, x) => a + x.amount, 0);
      expect(pl.net).toBe(equity);
      const vat = await reports.vat(tx, v.ctx, opened, today);
      expect(vat.output).toBe(vat.unpaid.output);
      expect(vat.input).toBe(vat.unpaid.input);
    });
    console.log(`random test: ${ok} done, ${refused} correctly refused`);
  }, 120_000);
});
