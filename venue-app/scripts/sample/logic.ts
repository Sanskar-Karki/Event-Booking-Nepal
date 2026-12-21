import type {
  Account,
  AccountCategory,
  AccountProfile,
  Adjustment,
  Booking,
  Expense,
  Hall,
  InventoryItem,
  JournalEntry,
  JournalLine,
  MenuPackage,
  Payment,
  Purchase,
  Reversal,
  Settlement,
  Shift,
  Tenant,
  Transfer,
} from "./types";
import { isSaait } from "./saait";

export const VAT_RATE = 0.13;

export function npr(n: number): string {
  return "Rs. " + Math.round(n).toLocaleString("en-IN");
}

// ---------- Availability ----------

/** Shifts occupied by a booking. Whole Day blocks both halves. */
export function shiftSlots(shift: Shift): ("Morning" | "Evening")[] {
  return shift === "Whole Day" ? ["Morning", "Evening"] : [shift];
}

export function shiftsOverlap(a: Shift, b: Shift): boolean {
  const sa = shiftSlots(a);
  return shiftSlots(b).some((s) => sa.includes(s));
}

export type HallAvailability =
  | { ok: true }
  | { ok: false; reason: "capacity" | "booked"; conflict?: Booking };

export function checkHall(
  hall: Hall,
  date: string,
  shift: Shift,
  guests: number,
  bookings: Booking[],
  ignoreBookingId?: string,
): HallAvailability {
  const conflict = bookings.find(
    (b) =>
      b.hallId === hall.id &&
      b.date === date &&
      b.status !== "Cancelled" &&
      b.id !== ignoreBookingId &&
      shiftsOverlap(b.shift, shift),
  );
  if (conflict) return { ok: false, reason: "booked", conflict };
  if (guests > hall.capacity) return { ok: false, reason: "capacity" };
  return { ok: true };
}

// ---------- Pricing ----------

/** Hall charge for a date, with the venue's saait-day premium applied. */
export function hallChargeFor(hall: Hall, shift: Shift, date: string, saaitPremiumPct: number): number {
  const base = hall.charges[shift];
  return isSaait(date) ? Math.round((base * (1 + saaitPremiumPct / 100)) / 500) * 500 : base;
}

/** Morning/Evening slots across all halls on a date, and how many are booked. */
export function slotOccupancy(date: string, halls: Hall[], bookings: Booking[]) {
  const taken = new Set<string>();
  for (const b of bookings)
    if (b.date === date && b.status !== "Cancelled") for (const s of shiftSlots(b.shift)) taken.add(`${b.hallId}|${s}`);
  return { total: halls.length * 2, booked: taken.size };
}

export interface Totals {
  hall: number;
  menu: number;
  services: number;
  subtotal: number;
  discount: number;
  taxable: number;
  vat: number;
  total: number;
}

export function menuCharge(pricingModel: MenuPackage["pricingModel"], price: number, guests: number) {
  return pricingModel === "per_guest" ? price * guests : price;
}

export function computeTotals(
  b: Pick<Booking, "hallCharge" | "packagePrice" | "packagePricingModel" | "guests" | "services" | "discount" | "importedTotal">,
  vatRegistered: boolean,
): Totals {
  // Imported from Excel: we only know the agreed total, so treat it as final (no VAT added on top)
  if (b.importedTotal != null) {
    const total = b.importedTotal;
    return { hall: 0, menu: total, services: 0, subtotal: total, discount: 0, taxable: total, vat: 0, total };
  }
  const hall = b.hallCharge;
  const menu = menuCharge(b.packagePricingModel, b.packagePrice, b.guests);
  const services = b.services.reduce((a, s) => a + s.price, 0);
  const subtotal = hall + menu + services;
  const discount = Math.min(b.discount, subtotal);
  const taxable = subtotal - discount;
  const vat = vatRegistered ? Math.round(taxable * VAT_RATE) : 0;
  return { hall, menu, services, subtotal, discount, taxable, vat, total: taxable + vat };
}

// ---------- Payments ----------

export interface PaymentSummary {
  total: number;
  advance: number;
  additional: number;
  refunded: number;
  received: number;
  due: number;
}

export function paymentSummary(total: number, payments: Payment[]): PaymentSummary {
  const advance = payments.filter((p) => p.kind === "Advance").reduce((a, p) => a + p.amount, 0);
  const additional = payments.filter((p) => p.kind === "Payment" || p.kind === "Final").reduce((a, p) => a + p.amount, 0);
  const refunded = payments.filter((p) => p.kind === "Refund").reduce((a, p) => a + p.amount, 0);
  const received = advance + additional - refunded;
  return { total, advance, additional, refunded, received, due: Math.max(0, total - advance - additional) };
}

// ---------- Accounting (auto-posted double entry) ----------
//
// Everything below is DERIVED from source records (payments, bookings, bills,
// settlements, expenses, transfers, adjustments). Nothing is stored twice, so a
// retried "mark completed" or a re-saved payment can never post a duplicate,
// and closing a month never deletes or resets anything.

/** Account names used by automatic postings. They exist in every venue's chart (system accounts). */
export const ACC = {
  cash: "Main Cash",
  petty: "Petty Cash",
  bank: "Bank – NIC Asia",
  esewa: "eSewa Wallet",
  khalti: "Khalti Wallet",
  receivable: "Customer Receivable",
  stock: "Kitchen Stock",
  advances: "Customer Advances",
  supplier: "Supplier Bills Payable",
  vat: "VAT Payable",
  capital: "Owner's Capital",
  hall: "Hall Rental Income",
  catering: "Catering Income",
  service: "Service Income",
  otherIncome: "Other Income",
  incomeReversal: "Event Income Reversals",
  food: "Food & Ingredients",
  otherExpense: "Other Expense",
} as const;

export const PAYMENT_ACCOUNT: Record<Payment["method"], string> = {
  Cash: ACC.cash,
  eSewa: ACC.esewa,
  Khalti: ACC.khalti,
  "Fonepay QR": ACC.bank,
  "Bank Transfer": ACC.bank,
  Cheque: ACC.bank,
};

export const PROFILE_CATEGORY: Record<AccountProfile, AccountCategory> = {
  Cash: "Asset",
  "Bank / Wallet": "Asset",
  "Customer Receivable": "Asset",
  "Inventory / Purchases": "Asset",
  "Customer Advance": "Liability",
  "Supplier Payable": "Liability",
  "Tax Payable": "Liability",
  "Owner's Equity": "Liability",
  "Event Income": "Income",
  "Other Income": "Income",
  "Credit Purchase Expense": "Expense",
  "Operating Expense": "Expense",
  "Other Expense": "Expense",
};

/** The default chart of accounts a new venue starts with. Opening balances are set per venue. */
export function defaultChart(tenantId: string): Account[] {
  const mk = (code: string, name: string, profile: AccountProfile, description: string, system = true): Account => ({
    id: `${tenantId}-A-${code}`,
    tenantId,
    code,
    name,
    category: PROFILE_CATEGORY[profile],
    profile,
    openingBalance: 0,
    status: "Active",
    description,
    system,
  });
  return [
    mk("1001", ACC.cash, "Cash", "Physical money at the counter"),
    mk("1002", ACC.petty, "Cash", "Small cash box for daily buying", false),
    mk("1101", ACC.bank, "Bank / Wallet", "Business current account; Fonepay QR settles here"),
    mk("1102", ACC.esewa, "Bank / Wallet", "Business eSewa merchant wallet"),
    mk("1103", ACC.khalti, "Bank / Wallet", "Business Khalti merchant wallet"),
    mk("1201", ACC.receivable, "Customer Receivable", "Unpaid balance of completed events"),
    mk("1301", ACC.stock, "Inventory / Purchases", "Food and store stock (used when purchases are tracked as stock)"),
    mk("2001", ACC.advances, "Customer Advance", "Money collected before an event is completed – a liability, not income"),
    mk("2101", ACC.supplier, "Supplier Payable", "Supplier bills entered but not yet settled"),
    mk("2201", ACC.vat, "Tax Payable", "13% VAT collected on completed events"),
    mk("3001", ACC.capital, "Owner's Equity", "Owner's investment and opening balances"),
    mk("4001", ACC.hall, "Event Income", "Hall rental part of completed events"),
    mk("4002", ACC.catering, "Event Income", "Menu / catering part of completed events"),
    mk("4003", ACC.service, "Event Income", "DJ, decoration, photography and other services"),
    mk("4101", ACC.incomeReversal, "Event Income", "Refunds given after income was recognised (contra income)"),
    mk("4901", ACC.otherIncome, "Other Income", "Interest, scrap sales, adjustments found in our favour", false),
    mk("5001", ACC.food, "Credit Purchase Expense", "Rice, dal, oil, vegetables, meat, dairy bought on supplier credit"),
    mk("5002", "Beverages", "Credit Purchase Expense", "Soft drinks, water, juices", false),
    mk("5003", "LPG & Fuel", "Credit Purchase Expense", "Gas cylinders, generator diesel", false),
    mk("5101", "Electricity & Water", "Operating Expense", "NEA bill, water tanker, KUKL", false),
    mk("5102", "Cleaning Supplies", "Operating Expense", "Detergent, phenyl, garbage bags", false),
    mk("5103", "Daily Supplies", "Operating Expense", "Small daily buying paid in cash", false),
    mk("5104", "Repairs & Maintenance", "Operating Expense", "Plumber, electrician, small fixes", false),
    mk("5105", "Daily Wages", "Operating Expense", "Waiters and helpers paid per event", false),
    mk("5106", "Transport & Fuel", "Operating Expense", "Delivery van fuel, taxi", false),
    mk("5901", ACC.otherExpense, "Other Expense", "Anything that fits nowhere else; cash shortages", false),
  ];
}

export interface Books {
  bookings: Booking[];
  payments: Payment[];
  purchases: Purchase[];
  settlements: Settlement[];
  expenses: Expense[];
  transfers: Transfer[];
  adjustments: Adjustment[];
  accounts: Account[];
}

/** Collections dated on or before the event day are pre-completion (advance); later ones settle the receivable. */
export const isPreCompletion = (p: Payment, b: Booking) => p.date <= b.date;

type Line = JournalLine;
const dr = (account: string, amount: number): Line => ({ account, debit: amount, credit: 0 });
const cr = (account: string, amount: number): Line => ({ account, credit: amount, debit: 0 });

/**
 * Every business event posts a balanced journal entry automatically, so staff
 * never enter accounts twice. Income is recognised ONCE when an event is
 * completed; money received before that sits in Customer Advances (a liability).
 */
export function buildJournal(books: Books, tenant: Pick<Tenant, "vatRegistered" | "purchasePolicy" | "booksOpenedAt">): JournalEntry[] {
  const entries: JournalEntry[] = [];
  const stamp = (date: string) => `${date}T10:00:00`;
  const bookingOf = (id: string) => books.bookings.find((b) => b.id === id);

  // Opening balances, posted on the day the books were opened. Balances to Owner's Capital.
  const opening = books.accounts.filter((a) => a.openingBalance && a.name !== ACC.capital);
  if (opening.length) {
    const lines: Line[] = [];
    let net = 0;
    for (const a of opening) {
      const debitSide = a.category === "Asset" || a.category === "Expense";
      lines.push(debitSide ? dr(a.name, a.openingBalance) : cr(a.name, a.openingBalance));
      net += debitSide ? a.openingBalance : -a.openingBalance;
    }
    const capital = books.accounts.find((a) => a.name === ACC.capital)?.openingBalance ?? 0;
    const balancing = net - capital; // what still has to go to capital to balance
    if (capital) lines.push(cr(ACC.capital, capital));
    if (balancing > 0) lines.push(cr(ACC.capital, balancing));
    if (balancing < 0) lines.push(dr(ACC.capital, -balancing));
    entries.push({
      id: "JE-OPEN", date: tenant.booksOpenedAt, type: "Opening Balance", reference: "Opening",
      narration: "Opening balances when the books were started in Mandap",
      createdBy: "Owner", createdAt: stamp(tenant.booksOpenedAt), status: "Posted", lines,
    });
  }

  // Collections and refunds
  for (const p of books.payments) {
    const b = bookingOf(p.bookingId);
    const cashAcc = PAYMENT_ACCOUNT[p.method];
    const recognised = b?.status === "Completed";
    const pre = b ? isPreCompletion(p, b) : true;
    const base = {
      date: p.date, reference: p.bookingId, bookingId: p.bookingId, eventId: b?.eventId, method: p.method,
      createdBy: p.receivedBy, createdAt: stamp(p.date), status: "Posted" as const,
    };
    if (p.kind === "Refund") {
      // Before completion the advance liability is reduced; after income was recognised the refund reverses income.
      const against = recognised ? ACC.incomeReversal : ACC.advances;
      entries.push({
        ...base, id: `JE-${p.id}`, type: "Refund",
        narration: `Refund to ${b?.customer.name ?? "customer"} via ${p.method}${recognised ? " – income reversal (after completion)" : " – advance returned"}`,
        lines: [dr(against, p.amount), cr(cashAcc, p.amount)],
      });
    } else {
      const label = p.kind === "Advance" ? "Advance" : p.kind === "Final" ? "Final payment" : "Additional payment";
      // A collection after completion settles the receivable; anything earlier is a customer advance (liability).
      const against = recognised && !pre ? ACC.receivable : ACC.advances;
      entries.push({
        ...base, id: `JE-${p.id}`, type: "Collection",
        narration: `${label} from ${b?.customer.name ?? "customer"} via ${p.method}${against === ACC.receivable ? " – applied to receivable" : " – held as advance"}`,
        lines: [dr(cashAcc, p.amount), cr(against, p.amount)],
      });
    }
  }

  // Income recognition: once per completed event. The id is derived from the booking, so saving "Completed"
  // twice (or an integration retry) can only ever produce this single entry.
  for (const b of books.bookings.filter((x) => x.status === "Completed")) {
    const t = computeTotals(b, tenant.vatRegistered);
    const pre = books.payments.filter((p) => p.bookingId === b.id && p.kind !== "Refund" && isPreCompletion(p, b)).reduce((a, p) => a + p.amount, 0);
    const applied = Math.min(pre, t.total);
    const receivable = t.total - applied;
    const share = t.subtotal ? t.taxable / t.subtotal : 1;
    const lines: Line[] = [];
    if (applied) lines.push(dr(ACC.advances, applied));
    if (receivable) lines.push(dr(ACC.receivable, receivable));
    const hall = Math.round(t.hall * share);
    const service = Math.round(t.services * share);
    const catering = t.total - hall - service - t.vat; // takes the rounding remainder so the entry always balances
    lines.push(cr(ACC.hall, hall), cr(ACC.catering, catering), cr(ACC.service, service));
    if (t.vat) lines.push(cr(ACC.vat, t.vat));
    entries.push({
      id: `JE-REV-${b.id}`, date: b.date, type: "Event Income", reference: b.id, bookingId: b.id, eventId: b.eventId,
      narration: `Event income recognised once – ${b.eventType}, ${b.customer.name}${receivable ? ` (${npr(receivable)} still receivable)` : ""}`,
      createdBy: "System (event completed)", createdAt: stamp(b.date), status: "Posted",
      lines: lines.filter((l) => l.debit || l.credit),
    });
  }

  // Direct credit purchases: the expense (or stock) is recorded when the bill is entered; payable to supplier.
  for (const p of books.purchases) {
    const debitAcc = tenant.purchasePolicy === "inventory" ? ACC.stock : p.category || ACC.food;
    entries.push({
      id: `JE-${p.id}`, date: p.date, type: "Credit Purchase", reference: p.billNo, supplier: p.supplier,
      narration: `Supplier bill ${p.billNo} – ${p.supplier}: ${p.items}`,
      createdBy: p.createdBy, createdAt: p.createdAt, status: "Posted", source: { kind: "purchase", id: p.id },
      lines: [dr(debitAcc, p.amount), cr(ACC.supplier, p.amount)],
    });
  }

  // Bill settlements reduce the payable and cash/bank. The expense is NOT recorded again.
  for (const s of books.settlements) {
    const bill = books.purchases.find((p) => p.id === s.purchaseId);
    entries.push({
      id: `JE-${s.id}`, date: s.date, type: "Bill Settlement", reference: bill?.billNo ?? s.purchaseId, supplier: bill?.supplier, method: s.paidFrom,
      narration: `Paid ${bill?.supplier ?? "supplier"} against bill ${bill?.billNo ?? ""}${s.reference ? ` (${s.reference})` : ""}`,
      createdBy: s.createdBy, createdAt: s.createdAt, status: "Posted", source: { kind: "settlement", id: s.id },
      lines: [dr(ACC.supplier, s.amount), cr(s.paidFrom, s.amount)],
    });
  }

  // Utility payments: paid immediately, straight to expense.
  for (const e of books.expenses) {
    entries.push({
      id: `JE-${e.id}`, date: e.date, type: "Utility Payment", reference: e.reference || e.id.split("-").slice(1).join("-"), supplier: e.payee, method: e.paidFrom,
      narration: `${e.category}: ${e.description}${e.payee ? ` – ${e.payee}` : ""}`,
      createdBy: e.createdBy, createdAt: e.createdAt, status: "Posted", source: { kind: "expense", id: e.id },
      lines: [dr(e.category, e.amount), cr(e.paidFrom, e.amount)],
    });
  }

  // Transfers between own accounts: neither income nor expense.
  for (const t of books.transfers) {
    entries.push({
      id: `JE-${t.id}`, date: t.date, type: "Fund Transfer", reference: t.reference || t.id.split("-").slice(1).join("-"), method: `${t.from} → ${t.to}`,
      narration: `Moved ${npr(t.amount)} from ${t.from} to ${t.to}${t.reference ? ` – ${t.reference}` : ""}`,
      createdBy: t.createdBy, createdAt: t.createdAt, status: "Posted", source: { kind: "transfer", id: t.id },
      lines: [dr(t.to, t.amount), cr(t.from, t.amount)],
    });
  }

  // Authorised adjustments: the other side goes to Other Income / Other Expense so P/L shows the effect.
  for (const a of books.adjustments) {
    const acc = books.accounts.find((x) => x.name === a.account);
    const debitNormal = !acc || acc.category === "Asset" || acc.category === "Expense";
    const increase = a.direction === "increase";
    const main = increase === debitNormal ? dr(a.account, a.amount) : cr(a.account, a.amount);
    const other = main.debit ? cr(ACC.otherIncome, a.amount) : dr(ACC.otherExpense, a.amount);
    entries.push({
      id: `JE-${a.id}`, date: a.date, type: "Adjustment", reference: a.id.split("-").slice(1).join("-"),
      narration: `Balance adjustment on ${a.account} (${a.direction}) – ${a.reason}`,
      createdBy: a.createdBy, createdAt: a.createdAt, status: "Posted", source: { kind: "adjustment", id: a.id },
      lines: [main, other],
    });
  }

  // Reversals: the original stays, marked Reversed, and a mirror entry links back to it.
  const reversible: { id: string; reversal?: Reversal }[] = [...books.purchases, ...books.settlements, ...books.expenses, ...books.transfers, ...books.adjustments];
  for (const r of reversible) {
    if (!r.reversal) continue;
    const orig = entries.find((e) => e.id === `JE-${r.id}`);
    if (!orig) continue;
    const mirrorId = `RV-${r.id}`;
    orig.status = "Reversed";
    orig.reversedBy = mirrorId;
    entries.push({
      ...orig,
      id: mirrorId, date: r.reversal.date, type: "Reversal", status: "Posted", reversedBy: undefined, reversalOf: orig.id, source: undefined,
      narration: `Reversal of ${orig.id} – ${r.reversal.reason}`,
      createdBy: r.reversal.by, createdAt: r.reversal.at,
      lines: orig.lines.map((l) => ({ account: l.account, debit: l.credit, credit: l.debit })),
    });
  }

  return entries.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

export function trialBalance(entries: JournalEntry[]) {
  const map = new Map<string, { debit: number; credit: number }>();
  for (const e of entries)
    for (const l of e.lines) {
      const r = map.get(l.account) ?? { debit: 0, credit: 0 };
      r.debit += l.debit;
      r.credit += l.credit;
      map.set(l.account, r);
    }
  return [...map.entries()]
    .map(([account, r]) => {
      const net = r.debit - r.credit;
      return { account, debit: net > 0 ? net : 0, credit: net < 0 ? -net : 0 };
    })
    .sort((a, b) => a.account.localeCompare(b.account));
}

/** Natural balance of an account: positive = normal side (debit for Asset/Expense, credit for Liability/Income). */
export function accountBalance(entries: JournalEntry[], account: Account, until?: string): number {
  let d = 0;
  let c = 0;
  for (const e of entries) {
    if (until && e.date > until) continue;
    for (const l of e.lines)
      if (l.account === account.name) {
        d += l.debit;
        c += l.credit;
      }
  }
  return account.category === "Asset" || account.category === "Expense" ? d - c : c - d;
}

export interface LedgerRow {
  entry: JournalEntry;
  debit: number;
  credit: number;
  balance: number;
}

/** Account ledger, oldest first, with running balance on the account's natural side. */
export function ledgerFor(entries: JournalEntry[], account: Account): LedgerRow[] {
  const debitNormal = account.category === "Asset" || account.category === "Expense";
  const rows: LedgerRow[] = [];
  let bal = 0;
  for (const e of [...entries].reverse()) {
    let d = 0;
    let c = 0;
    for (const l of e.lines)
      if (l.account === account.name) {
        d += l.debit;
        c += l.credit;
      }
    if (!d && !c) continue;
    bal += debitNormal ? d - c : c - d;
    rows.push({ entry: e, debit: d, credit: c, balance: bal });
  }
  return rows;
}

// ---------- Monthly P/L movement ----------

export interface PLLine {
  key: string;
  label: string;
  amount: number;
  /** Transactions behind the number, for drill-down */
  entries: JournalEntry[];
  accounts: { name: string; amount: number }[];
}

export interface PLReport {
  monthKey: string;
  eventIncome: PLLine;
  otherIncome: PLLine;
  totalIncome: number;
  operating: PLLine;
  creditPurchase: PLLine;
  otherExpense: PLLine;
  totalExpense: number;
  net: number;
  count: number;
}

/** Monthly P/L: only Income/Expense lines dated inside the month. Transfers never appear because they touch no P/L account. */
export function profitAndLoss(entries: JournalEntry[], accounts: Account[], monthKey: string, monthOf: (iso: string) => string): PLReport {
  const inMonth = entries.filter((e) => monthOf(e.date) === monthKey);
  const byProfile = (profiles: AccountProfile[], key: string, label: string): PLLine => {
    const names = accounts.filter((a) => profiles.includes(a.profile));
    const perAcc = new Map<string, number>();
    const used = new Set<JournalEntry>();
    for (const e of inMonth)
      for (const l of e.lines) {
        const acc = names.find((a) => a.name === l.account);
        if (!acc) continue;
        const signed = acc.category === "Income" ? l.credit - l.debit : l.debit - l.credit;
        perAcc.set(acc.name, (perAcc.get(acc.name) ?? 0) + signed);
        used.add(e);
      }
    const accs = [...perAcc.entries()].map(([name, amount]) => ({ name, amount })).filter((x) => x.amount !== 0).sort((a, b) => b.amount - a.amount);
    return { key, label, amount: accs.reduce((a, x) => a + x.amount, 0), entries: [...used], accounts: accs };
  };
  const eventIncome = byProfile(["Event Income"], "eventIncome", "Event Income");
  const otherIncome = byProfile(["Other Income"], "otherIncome", "Other Income");
  const operating = byProfile(["Operating Expense"], "operating", "Operating Expenses");
  const creditPurchase = byProfile(["Credit Purchase Expense"], "creditPurchase", "Credit Purchase Expenses");
  const otherExpense = byProfile(["Other Expense"], "otherExpense", "Other Expenses");
  const totalIncome = eventIncome.amount + otherIncome.amount;
  const totalExpense = operating.amount + creditPurchase.amount + otherExpense.amount;
  return { monthKey, eventIncome, otherIncome, totalIncome, operating, creditPurchase, otherExpense, totalExpense, net: totalIncome - totalExpense, count: inMonth.length };
}

/** Asset & Liability carry-forward for a month: opening (carried in), movement, closing (carried out). */
export function balanceMovement(entries: JournalEntry[], accounts: Account[], monthKey: string, monthOf: (iso: string) => string) {
  return accounts
    .filter((a) => a.category === "Asset" || a.category === "Liability")
    .map((a) => {
      const debitNormal = a.category === "Asset";
      let opening = 0;
      let movement = 0;
      for (const e of entries) {
        const m = monthOf(e.date);
        if (m > monthKey) continue;
        for (const l of e.lines) {
          if (l.account !== a.name) continue;
          const v = debitNormal ? l.debit - l.credit : l.credit - l.debit;
          if (m < monthKey) opening += v;
          else movement += v;
        }
      }
      return { account: a, opening, movement, closing: opening + movement };
    })
    .filter((r) => r.opening || r.movement);
}

// ---------- Supplier bills ----------

export function billStatus(p: Purchase, settlements: Settlement[]) {
  const paid = settlements.filter((s) => s.purchaseId === p.id && !s.reversal).reduce((a, s) => a + s.amount, 0);
  const due = p.reversal ? 0 : Math.max(0, p.amount - paid);
  const status: "Unpaid" | "Partially Paid" | "Paid" | "Reversed" = p.reversal ? "Reversed" : due === 0 ? "Paid" : paid > 0 ? "Partially Paid" : "Unpaid";
  return { paid, due, status };
}

// ---------- Event accounting (booking ↔ accounts) ----------

export interface EventAccount {
  booking: Booking;
  total: number;
  collections: Payment[];
  refunds: Payment[];
  /** Collected on or before the event day (customer advance until completion) */
  preCollected: number;
  /** Collected after the event day (applied to the receivable) */
  postCollected: number;
  refunded: number;
  recognised: boolean;
  /** Advance applied against the event amount at completion */
  advanceApplied: number;
  /** Receivable created at completion */
  receivableAtCompletion: number;
  /** Still to collect now (completed events only) */
  receivableNow: number;
  /** Money still held as advance (upcoming or cancelled events, or over-collection) */
  advanceHeld: number;
}

export function eventAccount(b: Booking, payments: Payment[], vatRegistered: boolean): EventAccount {
  const total = b.status === "Cancelled" ? 0 : computeTotals(b, vatRegistered).total;
  const mine = payments.filter((p) => p.bookingId === b.id).sort((a, c) => a.date.localeCompare(c.date));
  const collections = mine.filter((p) => p.kind !== "Refund");
  const refunds = mine.filter((p) => p.kind === "Refund");
  const preCollected = collections.filter((p) => isPreCompletion(p, b)).reduce((a, p) => a + p.amount, 0);
  const postCollected = collections.filter((p) => !isPreCompletion(p, b)).reduce((a, p) => a + p.amount, 0);
  const refunded = refunds.reduce((a, p) => a + p.amount, 0);
  const recognised = b.status === "Completed";
  const advanceApplied = recognised ? Math.min(preCollected, total) : 0;
  const receivableAtCompletion = recognised ? total - advanceApplied : 0;
  const receivableNow = recognised ? Math.max(0, receivableAtCompletion - postCollected) : 0;
  const advanceHeld = recognised ? Math.max(0, preCollected - advanceApplied - refunded) : Math.max(0, preCollected + postCollected - refunded);
  return { booking: b, total, collections, refunds, preCollected, postCollected, refunded, recognised, advanceApplied, receivableAtCompletion, receivableNow, advanceHeld };
}

// ---------- Inventory forecast ----------

export function kitchenRequirement(
  items: InventoryItem[],
  bookings: Booking[],
  packages: MenuPackage[],
) {
  return items.map((item) => {
    let required = 0;
    for (const b of bookings) {
      const tier = packages.find((p) => p.id === b.packageId)?.tier;
      if (tier) required += (item.perGuest[tier] ?? 0) * b.guests;
    }
    required = Math.ceil(required);
    return { item, required, shortfall: Math.max(0, required - item.stock) };
  });
}
