import { z } from "zod";
import { FIRST_DAY, LAST_DAY } from "./dates";
import { PROFILE_CATEGORY, type AccountProfile } from "./types";
import { ROLES } from "./permissions";
import { latinDigits, onlyDigits } from "./digits";
import { plainPhone } from "./phone";

// The shape of everything that can be sent to the server. Amounts are whole paisa.

const MAX = 1e13; // 10,000 crore rupees; catches a slipped finger, not a real amount
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date").refine((s) => !Number.isNaN(Date.parse(s)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s), "That date does not exist")
  .refine((s) => s >= FIRST_DAY && s <= LAST_DAY, "Check the year");
const money = z.number().int("Amounts are whole paisa").positive("Enter an amount above zero").max(MAX, "That amount looks too large");
const money0 = z.number().int("Amounts are whole paisa").min(0, "An amount cannot be below zero").max(MAX, "That amount looks too large");
const id = z.number().int().positive();
const text = (max = 500) => z.string().trim().max(max, `Use at most ${max} characters`);
const opt = (max = 500) => text(max).default("");
/** Written down as people like, "985-1012345" or two of them */
const tel = opt(40).transform(latinDigits);
const reason = text(500).min(4, "Write a short reason");
const bp = z.number().int("Use at most two decimals").min(0, "A rate cannot be below zero").max(10000, "A rate is at most 100%");
const guests = z.number().int("Guests are whole numbers").min(0, "Guests cannot be below zero").max(100000, "Check the number of guests");
const sourceKey = z.string().trim().min(3).max(200).optional();

export const signIn = z.object({ login: text(200).min(3, "Enter your phone or email"), password: z.string().min(1, "Enter your password").max(200) });

// ---------- events ----------
const eventParts = {
  customerName: text(200).min(2, "Enter the customer's name"),
  customerPhone: tel,
  customerPan: opt(20),
  eventType: text(80).min(2, "Enter the type of event"),
  eventDate: date,
  /** Morning, Evening or Whole day. Another system may send its own words */
  shift: opt(40),
  /** A hall from the venue's list, or its name. A name that is on the list is linked to it */
  hallId: id.nullish(),
  hall: opt(120),
  guests: guests.default(0),
  /** What the food price is made of, when it is a menu for each guest. Left out: kept as it is */
  menu: text(120).optional(),
  plateRate: money0.optional(),
  /** What the service price is made of. Left out: kept as it is */
  services: z.array(z.object({ name: text(120).min(1, "Name the service"), amount: money0 })).max(40).optional(),
  hallAmount: money0.default(0),
  cateringAmount: money0.default(0),
  serviceAmount: money0.default(0),
  discount: money0.default(0),
  /** Leave out to use the venue's default VAT rate */
  vatAmount: money0.optional(),
  notes: opt(2000),
};
/** tentative: the date is on hold until holdUntil, and is free again after that day */
export const eventCreate = z.object({ bookingRef: opt(60), eventRef: opt(60), status: z.enum(["tentative", "confirmed"]).default("confirmed"), holdUntil: date.nullish(), ...eventParts });
export const eventUpdate = z.object(eventParts);
/** Booking system: create or update by booking number */
export const eventSync = eventCreate.extend({ bookingRef: text(60).min(1) });

/** billBookNo: the VAT bill number from the venue's own bill book or billing software, when one was given */
export const collect = z.object({ amount: money, accountId: id, date, method: opt(60), reference: opt(120), billBookNo: opt(40), note: opt(), allowOver: z.boolean().default(false), opening: z.boolean().default(false), sourceKey });
export const complete = z.object({ date: date.optional(), billBookNo: opt(40) });
export const refund = z.object({ amount: money, accountId: id, date, reason, reference: opt(120), sourceKey });
export const creditNote = z.object({ amount: money, date, reason, refundFrom: id.optional(), reference: opt(120), sourceKey });
export const extraCharge = z.object({ part: z.enum(["hall", "catering", "service"]), amount: money, description: text(200).min(3, "What was it for?"), date, sourceKey });
export const eventReason = z.object({ date: date.optional(), reason });
export const eventAmountReason = z.object({ amount: money, date, reason });
/** Cancel in one step, as at the desk: pay back what the venue's terms give back, and keep the rest as a cancellation fee */
export const cancelSettle = z
  .object({ reason, date, refund: money0.default(0), accountId: id.optional(), keepRest: z.boolean().default(true), reference: opt(120), sourceKey })
  .refine((v) => v.refund === 0 || v.accountId, { message: "Choose where the refund is paid from", path: ["accountId"] });

// ---------- halls, price list, calendar ----------
export const hold = z.object({ until: date });
export const release = z.object({ reason: opt() });
export const hall = z.object({
  name: text(120).min(2, "Enter the hall's name"),
  kind: opt(60),
  capacity: guests.default(0),
  morning: money0.default(0),
  evening: money0.default(0),
  wholeDay: money0.default(0),
  active: z.boolean().default(true),
});
export const priceItem = z.object({ kind: z.enum(["menu", "service"]), name: text(120).min(2, "Enter a name"), price: money0, details: opt(1000), active: z.boolean().default(true) });
export const bookingRules = z.object({ weddingExtraBp: bp, advanceBp: bp, holdDays: z.number().int().min(1, "At least one day").max(60, "At most 60 days") });
export const calendarDay = z.object({ day: date, wedding: z.boolean(), note: opt(200) });

// ---------- suppliers, bills ----------
export const supplier = z.object({ name: text(200).min(2, "Enter the supplier's name"), phone: tel, pan: opt(20), address: opt(300) });
export const billLine = z.object({ accountId: id, description: text(300).min(2, "What was bought?"), qty: z.number().positive().max(1e9).nullish(), unit: opt(20), net: money, vatRateBp: bp.default(0), /** VAT as printed on the bill, when it differs by a rounding */ vat: money0.optional() });
export const bill = z
  .object({
    supplierId: id.optional(),
    supplier: supplier.optional(),
    billNo: text(60).min(1, "Enter the bill number"),
    billDate: date,
    dueDate: date,
    notes: opt(),
    lines: z.array(billLine).min(1, "Add at least one line").max(100),
    opening: z.boolean().default(false),
    payNow: z.object({ accountId: id, amount: money, reference: opt(120) }).optional(),
    /** Bought for one event: its cost then counts in that event's profit */
    eventId: id.optional(),
    sourceKey,
  })
  .refine((b) => b.supplierId || b.supplier, { message: "Choose a supplier", path: ["supplierId"] })
  .refine((b) => b.dueDate >= b.billDate, { message: "The due date is before the bill date", path: ["dueDate"] });
export const billPayment = z.object({
  supplierId: id,
  accountId: id,
  date,
  reference: opt(120),
  allocations: z.array(z.object({ billId: id, amount: money, tds: money0.default(0) }).refine((a) => a.tds < a.amount, "Tax withheld must be less than the payment")).min(1, "Choose a bill").max(100),
  sourceKey,
});

// ---------- other money ----------
export const expense = z.object({
  date,
  accountId: id,
  payee: opt(200),
  reference: opt(120),
  lines: z.array(z.object({ accountId: id, description: text(300).min(2, "What was it for?"), net: money, vatRateBp: bp.default(0), vat: money0.optional() })).min(1).max(50),
  tds: money0.default(0),
  /** Spent for one event: it then counts in that event's profit */
  eventId: id.optional(),
  sourceKey,
});
export const transfer = z.object({ date, fromId: id, toId: id, amount: money, fee: money0.default(0), reference: opt(200), sourceKey }).refine((t) => t.fromId !== t.toId, { message: "Choose two different accounts", path: ["toId"] }).refine((t) => t.fee < t.amount, { message: "The fee is larger than the transfer", path: ["fee"] });
export const cashCount = z.object({ accountId: id, date, counted: money0, reason });
export const journal = z.object({
  date,
  narration: text(500).min(4, "Explain what this journal is for"),
  lines: z.array(z.object({ accountId: id, debit: money0.default(0), credit: money0.default(0), memo: opt(200) })).min(2).max(100),
});
export const taxPayment = z.object({ kind: z.enum(["vat", "tds"]), date, accountId: id, amount: money0, inputCredit: money0.default(0), reference: opt(120) }).refine((t) => t.amount + t.inputCredit > 0, { message: "Enter an amount", path: ["amount"] });
export const reverse = z.object({ reason, date: date.optional() });

// ---------- setup ----------
export const account = z.object({ code: text(20).min(1, "Enter a code"), name: text(120).min(2, "Enter a name"), profile: z.enum(Object.keys(PROFILE_CATEGORY) as [AccountProfile, ...AccountProfile[]]), description: opt(300) });
export const accountUpdate = account.extend({ status: z.enum(["active", "inactive"]) });
export const opening = z.object({ balances: z.array(z.object({ accountId: id, amount: z.number().int().min(-MAX).max(MAX) })).min(1) });
export const periodAction = z.object({ action: z.enum(["review", "close", "reopen", "open"]), reason: opt() });
export const venue = z.object({ name: text(200).min(2, "Enter the venue's name"), address: opt(300), city: opt(100), phone: tel, pan: opt(20), vatRegistered: z.boolean(), purchasePolicy: z.enum(["expense", "inventory"]) });
export const taxRate = z.object({ kind: z.enum(["vat", "tds"]), name: text(60).min(2, "Enter a name"), rateBp: bp, isDefault: z.boolean().default(false), active: z.boolean().default(true) });
/** The first ones anybody would try */
const EASY = new Set(["password", "password1", "password123", "12345678", "123456789", "1234567890", "87654321", "qwertyui", "qwerty123", "nepal123", "nepal1234", "kathmandu"]);
const password = z.string().min(8, "Use at least 8 characters").max(200).refine((s) => !EASY.has(s.toLowerCase()) && !/^(.)\1+$/.test(s), "Choose one that is harder to guess");
/** Used to sign in, so it is kept in one form however it was typed */
const phone = text(24).transform(plainPhone).refine((s) => /^\+?\d{7,15}$/.test(s), "Enter a phone number");
export const staff = z.object({ name: text(120).min(2, "Enter a name"), phone, email: z.union([z.literal(""), z.email()], "Check the email address").default(""), role: z.enum(ROLES), password });
export const newPassword = z.object({ next: password });
export const changePassword = z.object({ current: z.string().min(1, "Enter the password you use now").max(200), next: password });
export const staffRole = z.object({ role: z.enum(ROLES) });

// ---------- coming to the service ----------
const newVenue = { venueName: text(200).min(2, "Enter the venue's name"), city: text(100).min(2, "Enter the city"), vatRegistered: z.boolean().default(false) };
const newOwner = { name: text(120).min(2, "Enter a name"), phone };
export const signUp = z.object({ ...newOwner, password, ...newVenue }).refine((v) => !v.phone || plainPhone(v.password) !== v.phone, { path: ["password"], message: "Do not use your phone number" });
export const openVenue = z.object(newVenue);
export const join = z.object({ code: z.string().max(40).transform(onlyDigits).refine((s) => s.length === 8, "The code has 8 digits") });
export const booksOpen = z.object({ date });

// ---------- the team that runs the service ----------
export const openVenueFor = z.object({ ...newOwner, ...newVenue });
/** until: the last day, or null for no end */
export const plan = z.object({ kind: z.enum(["trial", "paid"]), until: date.nullable() }).refine((v) => v.kind === "paid" || v.until, { path: ["until"], message: "A trial needs a last day" });
export const planPayment = z.object({ paidOn: date, amount: money, until: date, note: opt(200) }).refine((v) => v.until > v.paidOn, { path: ["until"], message: "Choose a day after the payment" });
export const pause = z.object({ paused: z.boolean(), reason: opt(200) });
export const ownerPassword = z.object({ userId: id });
export const apiKey = z.object({ name: text(80).min(2, "Name the system this key is for") });

export const attachment = z.object({ fileName: text(200).min(1), mime: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]), base64: z.string().max(7_200_000, "Files can be up to 5 MB") });

export type In<T extends z.ZodType> = z.output<T>;
