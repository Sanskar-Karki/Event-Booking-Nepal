import { existsSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { ROOT } from "./env";
import { sql, write, type Ctx } from "../../src/server/core/db";
import { addDays, todayNepal } from "../../src/shared/dates";
import type { Permission } from "../../src/shared/permissions";
import * as bills from "../../src/server/modules/accounts/bills";
import * as ev from "../../src/server/core/events";
import * as money from "../../src/server/modules/accounts/money";
import * as setup from "../../src/server/core/setup";
import * as S from "../../src/shared/schemas";

// Only the parts of the prototype's types that are used here.
interface Reversal { date: string; by: string; reason: string }
interface Rec { id: string; tenantId: string; date: string; amount: number; createdBy: string; reversal?: Reversal }
interface Booking { id: string; eventId: string; tenantId: string; createdAt: string; date: string; eventType: string; guests: number; shift: string; hallId: string; packageId: string; packagePrice: number; services: { name: string; price: number }[]; customer: { name: string; phone: string }; status: "Unconfirmed" | "Confirmed" | "Completed" | "Cancelled"; notes: string }
interface Payment { tenantId: string; bookingId: string; date: string; kind: string; method: string; amount: number; receivedBy: string; note: string }
export interface DemoData {
  halls: { id: string; tenantId: string; name: string; type: string; capacity: number; charges: { Morning: number; Evening: number; "Whole Day": number } }[];
  packages: { id: string; tenantId: string; name: string; price: number; description: string; itemIds: string[] }[];
  services: { tenantId: string; name: string; price: number; description: string }[];
  bookings: Booking[];
  payments: Payment[];
  purchases: (Rec & { supplier: string; supplierPhone?: string; billNo: string; dueDate: string; category: string; items: string })[];
  settlements: (Rec & { purchaseId: string; paidFrom: string; reference: string })[];
  expenses: (Rec & { category: string; description: string; payee: string; paidFrom: string; reference: string })[];
  transfers: (Rec & { from: string; to: string; reference: string })[];
  adjustments: (Rec & { account: string; direction: "increase" | "decrease"; reason: string })[];
  accounts: { tenantId: string; name: string; openingBalance: number }[];
}
export interface DemoTenant { id: string; name: string; slug: string; address: string; city: string; phone: string; pan: string; vatRegistered: boolean; purchasePolicy: "expense" | "inventory"; booksOpenedAt: string; saaitPremiumPct: number; advancePct: number }
export interface DemoLogic {
  TENANTS: DemoTenant[];
  MENU_ITEMS: { id: string; name: string }[];
  seed: (today: Date) => DemoData;
  computeTotals: (b: Booking, vatRegistered: boolean) => { hall: number; menu: number; services: number; discount: number; vat: number; total: number };
  isPreCompletion: (p: Payment, b: Booking) => boolean;
  PAYMENT_ACCOUNT: Record<string, string>;
  buildJournal: (books: object, t: DemoTenant) => { date: string; lines: { account: string; debit: number; credit: number }[] }[];
}

// A copy of the prototype's sample venues and bookkeeping rules (RMS_SYSTEM demo/src/lib), kept so setup and the oracle test work on their own.
const SRC = path.resolve(ROOT, "scripts/sample");
export const demoExists = () => existsSync(path.join(SRC, "mock-data.ts"));

/** Loads the sample data and the prototype's bookkeeping rules from scripts/sample */
export async function loadDemo(): Promise<DemoLogic> {
  const dir = mkdtempSync(path.join(ROOT, "node_modules/.demo-"));
  try {
    const out = path.join(dir, "demo.mjs");
    await build({
      stdin: { contents: `export * from ${JSON.stringify(path.join(SRC, "mock-data.ts"))}; export * from ${JSON.stringify(path.join(SRC, "logic.ts"))};`, resolveDir: SRC, loader: "ts" },
      bundle: true, format: "esm", platform: "node", outfile: out, nodePaths: [path.join(ROOT, "node_modules")], alias: { "@": path.resolve(SRC, "..") }, logLevel: "error",
    });
    return (await import(pathToFileURL(out).href)) as DemoLogic;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const paisa = (rupees: number) => Math.round(rupees * 100);

const pad = (n: number) => String(n).padStart(2, "0");
/** Minutes since midnight in Nepal */
const minuteNow = () => {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kathmandu", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date()).split(":").map(Number);
  return h * 60 + m;
};
/** A cheque or a QR code is written on the receipt; for cash and wallets the account already says it */
export const paper = (method: string) => (["Cash", "eSewa", "Khalti"].includes(method) ? "" : method === "Bank Transfer" ? "Bank transfer" : method);

export interface ReplayOptions {
  /** Who did it. Someone whose role may not do it is replaced by a colleague whose role may. */
  ctxFor: (name: string, clock: string, needs: Permission) => Ctx;
  accountId: (name: string) => number;
  /** The booking a supplier bill was bought for, when it was for one */
  boughtFor?: (purchaseId: string) => string | undefined;
  /** The app numbers the bookings in the order they are taken, in place of the prototype's own numbers */
  numbered?: boolean;
  /** The bill written in the venue's VAT bill book for an event completed on this day */
  vatBill?: (date: string) => string;
}

/**
 * Enters the prototype's records one at a time through the same functions the app uses, in the order they
 * happened. Nothing is written to the ledger directly.
 */
export async function replay(demo: DemoLogic, data: DemoData, tenant: DemoTenant, today: string, o: ReplayOptions) {
  const mine = <T extends { tenantId: string }>(rows: T[]) => rows.filter((r) => r.tenantId === tenant.id);
  type Step = { date: string; order: number; run: () => Promise<unknown> };
  const steps: Step[] = [];
  const add = (date: string, order: number, run: () => Promise<unknown>) => steps.push({ date, order, run });
  // Each step is entered a few minutes after the one before it, and nothing is entered later than now
  const clock = { date: "", minute: 0, count: 0 };
  const at = (date: string, hour = 11) => {
    clock.count++;
    let minute = hour * 60 + ((clock.count * 17) % 50);
    if (date === clock.date && minute <= clock.minute) minute = clock.minute + 2 + (clock.count % 9);
    clock.minute = Math.min(minute, date === todayNepal() ? minuteNow() : 24 * 60 - 1);
    clock.date = date;
    return `${date}T${pad(Math.floor(clock.minute / 60))}:${pad(clock.minute % 60)}:00+05:45`;
  };
  const eventId = new Map<string, number>();
  const entryId = new Map<string, number>();
  const billId = new Map<string, { id: number; supplierId: number }>();
  const opened = tenant.booksOpenedAt;

  const opening = data.accounts.filter((a) => a.tenantId === tenant.id && a.openingBalance);
  add(opened, 0, () => {
    const ctx = o.ctxFor("Krishna Shrestha", at(opened, 9), "accounts.setup");
    return write(ctx, (tx) => setup.setOpening(tx, ctx, S.opening.parse({ balances: opening.map((a) => ({ accountId: o.accountId(a.name), amount: paisa(a.openingBalance) })) })));
  });

  for (const [n, b] of mine(data.bookings).entries()) {
    const t = demo.computeTotals(b, tenant.vatRegistered);
    // a family that is still deciding keeps the date for a few days; a few of those holds have just run out
    const keep = addDays(today, (n % 6) - 1);
    const holdUntil = b.status !== "Unconfirmed" ? null : keep < b.date ? keep : addDays(b.date, -1);
    const hall = data.halls.find((h) => h.id === b.hallId);
    const made = b.createdAt < opened ? opened : b.createdAt;
    const desk = tenant.id === "t1" ? "Sabina Gurung" : "Anish Baral";
    const manager = tenant.id === "t1" ? "Ram Bahadur Thapa" : "Sunita Poudel";
    add(made, 1, async () => {
      const ctx = o.ctxFor(desk, at(made), "events.manage");
      const e = await write(ctx, (tx) =>
        ev.createEvent(tx, ctx, S.eventCreate.parse({
          ...(o.numbered ? {} : { bookingRef: b.id, eventRef: b.eventId }), customerName: b.customer.name, customerPhone: b.customer.phone, eventType: b.eventType === "Corporate Dinner" ? "Corporate event" : b.eventType, eventDate: b.date, shift: b.shift, hall: hall?.name ?? "", guests: b.guests,
          hallAmount: paisa(t.hall), cateringAmount: paisa(t.menu), serviceAmount: paisa(t.services), discount: paisa(t.discount), vatAmount: paisa(t.vat),
          menu: data.packages.find((p) => p.id === b.packageId)?.name ?? "", plateRate: paisa(b.packagePrice), services: b.services.map((s) => ({ name: s.name, amount: paisa(s.price) })),
          status: holdUntil ? "tentative" : "confirmed", holdUntil, notes: b.notes,
        })),
      );
      eventId.set(b.id, e.id);
    });
    const payments = mine(data.payments).filter((p) => p.bookingId === b.id);
    for (const p of payments) {
      const early = p.date < opened;
      const date = early ? opened : p.date;
      const account = demo.PAYMENT_ACCOUNT[p.method];
      const refund = p.kind === "Refund";
      // money dated on the event day itself is still an advance: the event is completed at the end of that day
      add(date < made ? made : date, refund ? 5 : demo.isPreCompletion(p, b) ? 2 : 4, () => {
        const ctx = o.ctxFor(p.receivedBy, at(date, 13), refund ? "refunds" : "money.collect");
        const id = eventId.get(b.id)!;
        if (!refund) return write(ctx, (tx) => ev.collect(tx, ctx, id, S.collect.parse({ amount: paisa(p.amount), accountId: o.accountId(account), date, reference: paper(p.method), note: p.note, allowOver: true, opening: early })));
        if (b.status === "Completed") return write(ctx, (tx) => ev.creditNote(tx, ctx, id, S.creditNote.parse({ amount: paisa(p.amount), date, reason: p.note || "Refund after the event", refundFrom: o.accountId(account) })));
        return write(ctx, (tx) => ev.refund(tx, ctx, id, S.refund.parse({ amount: paisa(p.amount), date, reason: p.note || "Booking cancelled", accountId: o.accountId(account) })));
      });
    }
    if (b.status === "Completed")
      add(b.date, 3, () => {
        const ctx = o.ctxFor(manager, at(b.date, 22), "events.manage");
        return write(ctx, (tx) => ev.complete(tx, ctx, eventId.get(b.id)!, S.complete.parse({ billBookNo: o.vatBill?.(b.date) })));
      });
    if (b.status === "Cancelled") {
      const last = payments.map((p) => p.date).sort().at(-1);
      const refunded = payments.find((p) => p.kind === "Refund")?.date;
      let day = refunded ?? (b.date < today ? b.date : today);
      if (last && day < last) day = last;
      if (day < made) day = made;
      add(day, 4.5, () => {
        const ctx = o.ctxFor(manager, at(day, 12), "events.manage");
        return write(ctx, (tx) => ev.cancel(tx, ctx, eventId.get(b.id)!, "Customer cancelled the booking"));
      });
    }
  }

  for (const p of mine(data.purchases))
    add(p.date, 1, async () => {
      const ctx = o.ctxFor(p.createdBy, at(p.date), "books.post");
      const r = await write(ctx, (tx) => bills.createBill(tx, ctx, S.bill.parse({ supplier: { name: p.supplier, phone: p.supplierPhone ?? "" }, billNo: p.billNo, billDate: p.date, dueDate: p.dueDate, eventId: eventId.get(o.boughtFor?.(p.id) ?? ""), lines: [{ accountId: o.accountId(p.category), description: p.items, net: paisa(p.amount) }] })));
      const s = await write(ctx, (tx) => tx.one<{ supplier_id: number }>(sql`select supplier_id from bills where id = ${r.billId}`));
      billId.set(p.id, { id: r.billId, supplierId: s.supplier_id });
      entryId.set(p.id, r.id);
    });
  for (const s of mine(data.settlements))
    add(s.date, 2, async () => {
      const ctx = o.ctxFor(s.createdBy, at(s.date, 16), "books.post");
      const b = billId.get(s.purchaseId)!;
      entryId.set(s.id, (await write(ctx, (tx) => bills.payBills(tx, ctx, S.billPayment.parse({ supplierId: b.supplierId, accountId: o.accountId(s.paidFrom), date: s.date, reference: s.reference, allocations: [{ billId: b.id, amount: paisa(s.amount) }] })))).id);
    });
  for (const e of mine(data.expenses))
    add(e.date, 2, async () => {
      const ctx = o.ctxFor(e.createdBy, at(e.date, 15), "books.post");
      entryId.set(e.id, (await write(ctx, (tx) => money.expense(tx, ctx, S.expense.parse({ date: e.date, accountId: o.accountId(e.paidFrom), payee: e.payee, reference: e.reference, lines: [{ accountId: o.accountId(e.category), description: e.description, net: paisa(e.amount) }] })))).id);
    });
  for (const t of mine(data.transfers))
    add(t.date, 2, async () => {
      const ctx = o.ctxFor(t.createdBy, at(t.date, 12), "books.post");
      entryId.set(t.id, (await write(ctx, (tx) => money.transfer(tx, ctx, S.transfer.parse({ date: t.date, fromId: o.accountId(t.from), toId: o.accountId(t.to), amount: paisa(t.amount), reference: t.reference })))).id);
    });
  for (const a of mine(data.adjustments))
    add(a.date, 6, async () => {
      const ctx = o.ctxFor(a.createdBy, at(a.date, 18), "books.reverse");
      await write(ctx, async (tx) => {
        const now = await money.balanceAt(tx, ctx, o.accountId(a.account), a.date);
        const counted = now + (a.direction === "increase" ? 1 : -1) * paisa(a.amount);
        // a count can never be below zero, so a short box with nothing in it is posted as a journal
        if (counted < 0) return money.journal(tx, ctx, S.journal.parse({ date: a.date, narration: a.reason, lines: [{ accountId: o.accountId("Other Expense"), debit: paisa(a.amount) }, { accountId: o.accountId(a.account), credit: paisa(a.amount) }] }));
        return money.cashCount(tx, ctx, S.cashCount.parse({ accountId: o.accountId(a.account), date: a.date, counted, reason: a.reason }));
      });
    });
  for (const r of [...mine(data.purchases), ...mine(data.settlements), ...mine(data.expenses), ...mine(data.transfers), ...mine(data.adjustments)]) {
    const rev = r.reversal;
    if (rev)
      add(rev.date, 7, () => {
        const ctx = o.ctxFor(rev.by, at(rev.date, 17), "books.reverse");
        return write(ctx, (tx) => money.reverse(tx, ctx, entryId.get(r.id)!, S.reverse.parse({ reason: rev.reason, date: rev.date })));
      });
  }

  const extra: Step[] = [];
  return {
    /** The seed adds things the prototype does not have, such as salaries and VAT payments */
    add: (date: string, order: number, run: () => Promise<unknown>) => extra.push({ date, order, run }),
    at,
    eventId,
    run: async () => {
      const all = [...steps, ...extra].filter((s) => s.date <= today).sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
      for (const s of all) await s.run();
      return all.length;
    },
  };
}
