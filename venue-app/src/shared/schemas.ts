import { z } from "zod";
import { PROFILE_CATEGORY, type AccountProfile } from "./types";
import { ROLES } from "./permissions";

// The shape of everything that can be sent to the server. Amounts are whole paisa.

const MAX = 1e13; // 10,000 crore rupees; catches a slipped finger, not a real amount
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date").refine((s) => !Number.isNaN(Date.parse(s)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s), "That date does not exist")
  .refine((s) => s >= "2000-01-01" && s <= "2089-12-31", "Check the year"); // the span the BS calendar tables cover
const money = z.number().int("Amounts are whole paisa").positive("Enter an amount above zero").max(MAX, "That amount looks too large");
const money0 = z.number().int().min(0).max(MAX);
const id = z.number().int().positive();
const text = (max = 500) => z.string().trim().max(max);
const opt = (max = 500) => text(max).default("");
const reason = text(500).min(4, "Write a short reason");
const bp = z.number().int().min(0).max(10000);
const sourceKey = z.string().trim().min(3).max(200).optional();

export const signIn = z.object({ login: text(200).min(3, "Enter your phone or email"), password: z.string().min(1, "Enter your password").max(200) });

// ---------- events ----------
const eventParts = {
  customerName: text(200).min(2, "Enter the customer's name"),
  customerPhone: opt(40),
  customerPan: opt(20),
  eventType: text(80).min(2, "Enter the type of event"),
  eventDate: date,
  shift: opt(40),
  hall: opt(120),
  guests: z.number().int().min(0).max(100000).default(0),
  hallAmount: money0.default(0),
  cateringAmount: money0.default(0),
  serviceAmount: money0.default(0),
  discount: money0.default(0),
  /** Leave out to use the venue's default VAT rate */
  vatAmount: money0.optional(),
  notes: opt(2000),
};
export const eventCreate = z.object({ bookingRef: opt(60), eventRef: opt(60), status: z.enum(["tentative", "confirmed"]).default("confirmed"), ...eventParts });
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

// ---------- suppliers, bills ----------
export const supplier = z.object({ name: text(200).min(2, "Enter the supplier's name"), phone: opt(40), pan: opt(20), address: opt(300) });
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
export const venue = z.object({ name: text(200).min(2), address: opt(300), city: opt(100), phone: opt(40), pan: opt(20), vatRegistered: z.boolean(), purchasePolicy: z.enum(["expense", "inventory"]) });
export const taxRate = z.object({ kind: z.enum(["vat", "tds"]), name: text(60).min(2), rateBp: bp, isDefault: z.boolean().default(false), active: z.boolean().default(true) });
const password = z.string().min(8, "Use at least 8 characters").max(200);
export const staff = z.object({ name: text(120).min(2, "Enter a name"), phone: text(20).min(7, "Enter a phone number"), email: z.union([z.literal(""), z.email()]).default(""), role: z.enum(ROLES), password });
export const newPassword = z.object({ next: password });
export const changePassword = z.object({ current: z.string().min(1, "Enter the password you use now").max(200), next: password });
export const staffRole = z.object({ role: z.enum(ROLES) });
export const apiKey = z.object({ name: text(80).min(2, "Name the system this key is for") });

export const attachment = z.object({ fileName: text(200).min(1), mime: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]), base64: z.string().max(7_200_000, "Files can be up to 5 MB") });

export type In<T extends z.ZodType> = z.output<T>;
