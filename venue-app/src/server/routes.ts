import { z } from "zod";
import * as S from "@/shared/schemas";
import type { Role } from "@/shared/permissions";
import { addDays, FIRST_DAY, LAST_DAY } from "@/shared/dates";
import { change, get, type Query } from "./core/http";
import { hashPassword, newApiKey, sha256 } from "./core/auth";
import { codeHash, INVITE_DAYS, joinCode, readable } from "./core/signup";
import { planOf, serviceContact } from "./core/plan";
import { sql, type Ctx, type Tx } from "./core/db";
import { AppError, notFound } from "./core/errors";
import * as bills from "./modules/accounts/bills";
import * as calendar from "./modules/booking/calendar";
import * as halls from "./modules/booking/halls";
import * as holds from "./modules/booking/holds";
import { audit, todayFor } from "./core/ledger";
import * as ev from "./core/events";
import * as lists from "./core/lists";
import * as books from "./modules/accounts/lists";
import * as money from "./modules/accounts/money";
import * as periods from "./modules/accounts/periods";
import * as reports from "./modules/accounts/reports";
import * as setup from "./core/setup";
import { logPrint } from "./core/prints";

const none = z.object({}).passthrough();
const num = (q: Query, k: string) => (/^\d{1,15}$/.test(q.get(k) ?? "") ? Number(q.get(k)) : undefined);
const str = (q: Query, k: string) => q.get(k)?.trim().slice(0, 200) || undefined;
function day(q: Query, k: string): string | undefined {
  const v = q.get(k);
  if (!v) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)) || v < FIRST_DAY || v > LAST_DAY) throw new AppError("INVALID", `${k} must be a date like 2026-12-01.`, 400);
  return v;
}
function range(q: Query): [string, string] {
  const from = day(q, "from");
  const to = day(q, "to");
  if (!from || !to || from > to) throw new AppError("INVALID", "Choose a start date that is not after the end date.", 400);
  return [from, to];
}

// ---------- home, and the counts beside the menu ----------
get("/overview", "events.view", async (tx, ctx) => {
  const today = todayFor(ctx);
  const t = ctx.tenantId;
  const due = await reports.receivables(tx, ctx);
  const upcoming = (await lists.events(tx, ctx, { view: "upcoming", q: "" })).rows.slice(0, 6);
  const waiting = (await lists.events(tx, ctx, { view: "waiting", q: "" })).rows;
  // holds that ran out or end by tomorrow: someone has to call the family
  const holds = (await lists.events(tx, ctx, { view: "held", q: "" })).rows.filter((e) => e.hold_until && e.hold_until <= addDays(today, 1));
  const base = { today, receivable: { total: due.total, count: due.rows.length, top: due.rows.sort((a, b) => b.due - a.due).slice(0, 5) }, upcoming, waiting, holds };
  if (!ctx.can("books.view")) return base;
  const b = await books.bills(tx, ctx, { view: "open", q: "" });
  const toClose = await tx.many<{ id: number; label: string; status: string }>(sql`select id, label, status from periods where tenant_id = ${t} and end_date < ${today} and status <> 'closed' order by start_date`);
  const start = await tx.one<{ entries: number; halls: boolean; opening: boolean; event: boolean; staff: boolean }>(sql`select (select count(*) from journal_entries where tenant_id = ${t}) as entries, exists (select 1 from halls where tenant_id = ${t}) as halls,
    exists (select 1 from journal_entries where tenant_id = ${t} and type = 'opening') as opening, exists (select 1 from events where tenant_id = ${t}) as event, (select count(*) from memberships where tenant_id = ${t}) > 1 as staff`);
  return { ...base, start: start.entries < 10 ? start : undefined, bills: b.totals, toClose };
});

// ---------- money: owed, received ----------
get("/money", "events.view", async (tx, ctx) => {
  const month = await reports.periodFor(tx, ctx, todayFor(ctx));
  return lists.desk(tx, ctx, month);
});
// money taken from and given back to customers, which the front desk may see as well. A search looks through every month.
get("/money/received", "events.view", async (tx, ctx, q) => {
  const find = str(q, "q");
  const [from, to] = find ? [] : range(q);
  const page = await lists.entries(tx, ctx, { type: "collection,refund", q: find, from, to, cursor: str(q, "cursor") });
  return { ...page, totals: from && to ? await lists.received(tx, ctx, from, to) : null };
});

// ---------- events ----------
get("/events", "events.view", (tx, ctx, q) => lists.events(tx, ctx, { view: (str(q, "view") ?? "all") as lists.EventView, q: str(q, "q") ?? "", cursor: str(q, "cursor") }));
get("/events/:id", "events.view", (tx, ctx, _q, p) => lists.event(tx, ctx, Number(p.id)));
change("POST", "/events", "bookings.add", S.eventCreate, (tx, ctx, v) => ev.createEvent(tx, ctx, v));
change("PUT", "/events/:id", "bookings.add", S.eventUpdate, (tx, ctx, v, p) => ev.updateEvent(tx, ctx, Number(p.id), v));
change("POST", "/events/sync", "events.manage", S.eventSync, (tx, ctx, v) => ev.syncEvent(tx, ctx, v));
change("POST", "/events/:id/collections", "money.collect", S.collect, (tx, ctx, v, p) => {
  if (v.opening && !ctx.can("accounts.setup")) throw new AppError("FORBIDDEN", "Only the owner or accountant can bring forward opening advances.", 403);
  return ev.collect(tx, ctx, Number(p.id), v);
});
change("POST", "/events/:id/complete", "events.manage", S.complete, (tx, ctx, v, p) => ev.complete(tx, ctx, Number(p.id), v));
change("POST", "/events/:id/undo-completion", "books.reverse", S.eventReason, (tx, ctx, v, p) => ev.undoComplete(tx, ctx, Number(p.id), v));
change("POST", "/events/:id/cancel", "events.manage", S.eventReason, (tx, ctx, v, p) => ev.cancel(tx, ctx, Number(p.id), v.reason));
change("POST", "/events/:id/cancel-settle", "refunds", S.cancelSettle, (tx, ctx, v, p) => ev.cancelAndSettle(tx, ctx, Number(p.id), v));
change("POST", "/events/:id/reinstate", "events.manage", S.eventReason, (tx, ctx, v, p) => ev.reinstate(tx, ctx, Number(p.id), v.reason));
change("POST", "/events/:id/refunds", "refunds", S.refund, (tx, ctx, v, p) => ev.refund(tx, ctx, Number(p.id), v));
change("POST", "/events/:id/credit-notes", "refunds", S.creditNote, (tx, ctx, v, p) => ev.creditNote(tx, ctx, Number(p.id), v));
change("POST", "/events/:id/charges", "events.manage", S.extraCharge, (tx, ctx, v, p) => ev.extraCharge(tx, ctx, Number(p.id), v));
change("POST", "/events/:id/keep-advance", "refunds", S.eventAmountReason, (tx, ctx, v, p) => ev.forfeit(tx, ctx, Number(p.id), v));
change("POST", "/events/:id/write-off", "refunds", S.eventAmountReason, (tx, ctx, v, p) => ev.writeOff(tx, ctx, Number(p.id), v));

// ---------- booking: calendar, halls, prices ----------
get("/calendar", "bookings.view", (tx, ctx, q) => calendar.calendar(tx, ctx, ...range(q)));
change("PUT", "/calendar/day", "bookings.add", S.calendarDay, (tx, ctx, v) => calendar.markDay(tx, ctx, v));
get("/customers", "bookings.add", async (tx, ctx, q) => ((str(q, "q") ?? "").length < 2 ? [] : calendar.customers(tx, ctx, str(q, "q")!)));
change("POST", "/events/:id/confirm", "bookings.add", none, (tx, ctx, _v, p) => holds.confirmHold(tx, ctx, Number(p.id)));
change("POST", "/events/:id/hold", "bookings.add", S.hold, (tx, ctx, v, p) => holds.extendHold(tx, ctx, Number(p.id), v.until));
change("POST", "/events/:id/release", "bookings.add", S.release, (tx, ctx, v, p) => holds.releaseHold(tx, ctx, Number(p.id), v.reason));
get("/halls", "bookings.view", (tx, ctx) => halls.halls(tx, ctx));
change("POST", "/halls", "settings.manage", S.hall, (tx, ctx, v) => halls.saveHall(tx, ctx, v));
change("PUT", "/halls/:id", "settings.manage", S.hall, (tx, ctx, v, p) => halls.saveHall(tx, ctx, v, Number(p.id)));
change("POST", "/halls/order", "settings.manage", z.object({ ids: z.array(z.number().int().positive()).min(1).max(200) }), (tx, ctx, v) => halls.orderHalls(tx, ctx, v.ids));
get("/price-list", "bookings.add", async (tx, ctx) => ({ items: await halls.priceList(tx, ctx), rules: await halls.rules(tx, ctx) }));
change("POST", "/price-list", "settings.manage", S.priceItem, (tx, ctx, v) => halls.savePrice(tx, ctx, v));
change("PUT", "/price-list/:id", "settings.manage", S.priceItem, (tx, ctx, v, p) => halls.savePrice(tx, ctx, v, Number(p.id)));
change("PUT", "/booking-rules", "settings.manage", S.bookingRules, (tx, ctx, v) => halls.saveRules(tx, ctx, v));

// ---------- suppliers and bills ----------
get("/suppliers", "books.view", (tx, ctx) => books.suppliers(tx, ctx));
get("/suppliers/:id", "books.view", (tx, ctx, _q, p) => books.supplier(tx, ctx, Number(p.id)));
change("POST", "/suppliers", "books.post", S.supplier, (tx, ctx, v) => bills.saveSupplier(tx, ctx, v));
change("PUT", "/suppliers/:id", "books.post", S.supplier, (tx, ctx, v, p) => bills.saveSupplier(tx, ctx, v, Number(p.id)));
get("/bills", "books.view", (tx, ctx, q) => books.bills(tx, ctx, { view: q.get("view") === "all" ? "all" : "open", q: str(q, "q") ?? "", supplierId: num(q, "supplier"), cursor: str(q, "cursor") }));
get("/bills/:id", "books.view", (tx, ctx, _q, p) => books.bill(tx, ctx, Number(p.id)));
change("POST", "/bills", "books.post", S.bill, (tx, ctx, v) => bills.createBill(tx, ctx, v));
change("POST", "/bill-payments", "books.post", S.billPayment, (tx, ctx, v) => bills.payBills(tx, ctx, v));

// ---------- other postings ----------
change("POST", "/expenses", "books.post", S.expense, (tx, ctx, v) => money.expense(tx, ctx, v));
change("POST", "/transfers", "books.post", S.transfer, (tx, ctx, v) => money.transfer(tx, ctx, v));
change("POST", "/cash-counts", "books.reverse", S.cashCount, (tx, ctx, v) => money.cashCount(tx, ctx, v));
change("POST", "/journals", "books.reverse", S.journal, (tx, ctx, v) => money.journal(tx, ctx, v));
change("POST", "/tax-payments", "books.post", S.taxPayment, (tx, ctx, v) => money.taxPayment(tx, ctx, v));

// ---------- transactions ----------
get("/entries", "books.view", (tx, ctx, q) => lists.entries(tx, ctx, { q: str(q, "q"), type: str(q, "type"), accountId: num(q, "account"), supplierId: num(q, "supplier"), eventId: num(q, "event"), from: day(q, "from"), to: day(q, "to"), cursor: str(q, "cursor") }));
get("/entries/:id", "events.view", async (tx, ctx, _q, p) => {
  const e = await lists.entry(tx, ctx, Number(p.id));
  // front desk and managers can open a customer's receipts, not the rest of the books
  if (!ctx.can("books.view") && !e.entry.event_id) throw new AppError("FORBIDDEN", `Your role (${ctx.role}) cannot see this transaction.`, 403);
  return { ...e, reversible: money.reversible(e.entry.type as never) && !e.entry.reversed_by };
});
// a printout is counted before it is printed: the first is the original, every later one a copy
change("POST", "/entries/:id/prints", "events.view", none, (tx, ctx, _v, p) => logPrint(tx, ctx, Number(p.id)), { always: true });
change("POST", "/entries/:id/reverse", "books.reverse", S.reverse, (tx, ctx, v, p) => money.reverse(tx, ctx, Number(p.id), v));
change("POST", "/entries/:id/files", "money.collect", S.attachment, async (tx, ctx, v, p) => {
  const bytes = Buffer.from(v.base64, "base64");
  if (!bytes.length || bytes.length > 5 * 1024 * 1024) throw new AppError("TOO_LARGE", "Files can be up to 5 MB.", 413);
  // trust the bytes, not the name
  const is = (sig: number[], at = 0) => sig.every((b, i) => bytes[at + i] === b);
  const ok = { "image/jpeg": is([0xff, 0xd8, 0xff]), "image/png": is([0x89, 0x50, 0x4e, 0x47]), "image/webp": is([0x52, 0x49, 0x46, 0x46]) && is([0x57, 0x45, 0x42, 0x50], 8), "application/pdf": is([0x25, 0x50, 0x44, 0x46]) }[v.mime];
  if (!ok) throw new AppError("BAD_FILE", "Only photos (JPG, PNG, WebP) and PDFs can be attached.");
  const e = await tx.maybe<{ number: string }>(sql`select number from journal_entries where tenant_id = ${ctx.tenantId} and id = ${Number(p.id)}`);
  if (!e) throw notFound("This transaction");
  const f = await tx.one<{ id: number }>(sql`insert into attachments (tenant_id, entry_id, file_name, mime, size, content, created_by) values (${ctx.tenantId}, ${Number(p.id)}, ${v.fileName}, ${v.mime}, ${bytes.length}, ${bytes}, ${ctx.userName}) returning id`);
  await audit(tx, ctx, "Attached file", `${v.fileName} to ${e.number}`, "entry", Number(p.id));
  return f;
});
get("/files/:id", "money.collect", async (tx, ctx, _q, p) => {
  const f = await tx.maybe<{ file_name: string; mime: string; content: Buffer; event_id: number | null }>(sql`select f.file_name, f.mime, f.content, e.event_id from attachments f join journal_entries e on e.tenant_id = f.tenant_id and e.id = f.entry_id where f.tenant_id = ${ctx.tenantId} and f.id = ${Number(p.id)}`);
  if (!f || (!ctx.can("books.view") && !f.event_id)) throw notFound("This file");
  return new Response(new Uint8Array(f.content), { headers: { "content-type": f.mime, "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(f.file_name)}`, "cache-control": "private, max-age=3600", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" } });
});

// ---------- where the money is ----------
get("/money-accounts", "money.collect", async (tx, ctx) => {
  const list = await lists.moneyAccounts(tx, ctx);
  // the front desk needs the names to say where money went, not how much is in them
  return ctx.can("books.view") ? list : list.map((a) => ({ id: a.id, code: a.code, name: a.name, profile: a.profile }));
});

// ---------- reports ----------
get("/reports/profit-loss", "reports.view", (tx, ctx, q) => {
  const [from, to] = range(q);
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1;
  return reports.profitLoss(tx, ctx, from, to, day(q, "compareFrom") ?? addDays(from, -days), day(q, "compareTo") ?? addDays(from, -1));
});
get("/reports/balance-sheet", "reports.view", (tx, ctx, q) => reports.balanceSheet(tx, ctx, day(q, "asOf") ?? todayFor(ctx)));
get("/reports/trial-balance", "reports.view", (tx, ctx, q) => reports.trialBalance(tx, ctx, day(q, "asOf") ?? todayFor(ctx)));
get("/reports/cash-flow", "reports.view", (tx, ctx, q) => reports.cashFlow(tx, ctx, ...range(q)));
get("/reports/receivables", "reports.view", (tx, ctx) => reports.receivables(tx, ctx));
get("/reports/payables", "reports.view", (tx, ctx) => reports.payables(tx, ctx));
get("/reports/vat", "reports.view", (tx, ctx, q) => reports.vat(tx, ctx, ...range(q)));
get("/reports/takings", "reports.view", (tx, ctx, q) => reports.takings(tx, ctx, day(q, "date") ?? todayFor(ctx)));
get("/reports/event-profit", "reports.view", (tx, ctx, q) => reports.eventProfit(tx, ctx, ...range(q)));
get("/reports/ledger/:id", "books.view", (tx, ctx, q, p) => reports.ledger(tx, ctx, Number(p.id), ...range(q)));
get("/reports/health", "books.view", (tx, ctx) => books.health(tx, ctx));

get("/books/overview", "books.view", async (tx, ctx) => ({ ...(await reports.accountsOverview(tx, ctx)), months: await reports.trend(tx, ctx, 12), money: await lists.moneyAccounts(tx, ctx) }));
get("/books/journal", "books.view", (tx, ctx, q) => {
  const [from, to] = range(q);
  return reports.journal(tx, ctx, { from, to, cursor: str(q, "cursor") });
});

// ---------- months ----------
get("/periods", "events.view", async (tx, ctx) => {
  const list = await periods.listPeriods(tx, ctx);
  // the front desk needs the months and which are closed, not what they earned
  return ctx.can("reports.view") ? list : list.map((p) => ({ ...p, income: 0, expense: 0, entries: 0, history: [] }));
});
get("/periods/:id/checklist", "books.view", (tx, ctx, _q, p) => periods.checklist(tx, ctx, Number(p.id)));
change("POST", "/periods/:id", "month.close", S.periodAction, (tx, ctx, v, p) => periods.setPeriod(tx, ctx, Number(p.id), v.action, v.reason));

// ---------- accounts ----------
get("/accounts", "money.collect", async (tx, ctx) => {
  const list = await lists.accounts(tx, ctx);
  return ctx.can("books.view") ? list : list.map((a) => ({ ...a, balance: 0, opening: 0, lines: 0 }));
});
change("POST", "/accounts", "accounts.setup", S.account, (tx, ctx, v) => setup.saveAccount(tx, ctx, v));
change("PUT", "/accounts/:id", "accounts.setup", S.accountUpdate, (tx, ctx, v, p) => setup.saveAccount(tx, ctx, v, Number(p.id)));
change("POST", "/opening-balances", "accounts.setup", S.opening, (tx, ctx, v) => setup.setOpening(tx, ctx, v));
change("PUT", "/books-open", "accounts.setup", S.booksOpen, (tx, ctx, v) => setup.setBooksOpen(tx, ctx, v.date));

// ---------- search, activity ----------
get("/search", null, async (tx, ctx, q) => ((str(q, "q") ?? "").length < 2 ? { events: [], suppliers: [], bills: [], entries: [], accounts: [] } : lists.search(tx, ctx, str(q, "q")!)));
get("/activity", "audit.view", (tx, ctx, q) => lists.activity(tx, ctx, { q: str(q, "q") ?? "", before: num(q, "before") }));

// ---------- settings ----------
const taxRates = (tx: Tx, ctx: Ctx) => tx.many(sql`select id, kind, name, rate_bp, is_default, active from tax_rates where tenant_id = ${ctx.tenantId} order by kind desc, rate_bp desc`);
get("/venue", null, async (tx, ctx) => ({
  venue: await tx.one(sql`select id, name, address, city, phone, pan, vat_registered, purchase_policy, books_open_date, exists (select 1 from journal_entries where tenant_id = ${ctx.tenantId}) as books_started from tenants where id = ${ctx.tenantId}`),
  taxRates: await taxRates(tx, ctx),
}));
change("PUT", "/venue", "settings.manage", S.venue, async (tx, ctx, v) => {
  await tx.run(sql`update tenants set name = ${v.name}, address = ${v.address}, city = ${v.city}, phone = ${v.phone}, pan = ${v.pan}, vat_registered = ${v.vatRegistered}, purchase_policy = ${v.purchasePolicy} where id = ${ctx.tenantId}`);
  await audit(tx, ctx, "Changed venue settings", v.name, "venue", ctx.tenantId, v);
  return { ok: true };
});
async function saveRate(tx: Tx, ctx: Ctx, v: S.In<typeof S.taxRate>, id?: number) {
  if (v.isDefault) await tx.run(sql`update tax_rates set is_default = false where tenant_id = ${ctx.tenantId} and kind = ${v.kind}`);
  const r = id
    ? await tx.maybe<{ id: number }>(sql`update tax_rates set name = ${v.name}, rate_bp = ${v.rateBp}, is_default = ${v.isDefault}, active = ${v.active} where tenant_id = ${ctx.tenantId} and id = ${id} returning id`)
    : await tx.one<{ id: number }>(sql`insert into tax_rates (tenant_id, kind, name, rate_bp, is_default, active) values (${ctx.tenantId}, ${v.kind}, ${v.name}, ${v.rateBp}, ${v.isDefault}, ${v.active}) returning id`);
  if (!r) throw notFound("This tax rate");
  await audit(tx, ctx, id ? "Changed tax rate" : "Added tax rate", `${v.name} (${v.rateBp / 100}%)`, "tax_rate", r.id);
  return r;
}
change("POST", "/tax-rates", "settings.manage", S.taxRate, (tx, ctx, v) => saveRate(tx, ctx, v));
change("PUT", "/tax-rates/:id", "settings.manage", S.taxRate, (tx, ctx, v, p) => saveRate(tx, ctx, v, Number(p.id)));

get("/staff", "settings.manage", (tx, ctx) => tx.many(sql`select u.id, u.name, u.phone, u.email, m.role from memberships m join users u on u.id = m.user_id where m.tenant_id = ${ctx.tenantId} order by u.id`));
// Someone who already has a login is only invited, and joins with a code: a phone number alone proves nothing.
change("POST", "/staff", "settings.manage", S.staff, async (tx, ctx, v) => {
  const code = joinCode();
  const u = await tx.one<{ user_id: number; invited: boolean }>(sql`select * from app.staff_add(${v.name}, ${v.phone}, ${v.email}, ${await hashPassword(v.password)}, ${v.role}, ${codeHash(code)}, ${ctx.userName}, ${INVITE_DAYS})`);
  await audit(tx, ctx, u.invited ? "Invited" : "Added staff", `${v.name} as ${v.role}`, "user", u.user_id);
  return u.invited ? { invited: true, name: v.name, phone: v.phone, role: v.role, code, days: INVITE_DAYS } : { invited: false };
});
get("/invitations", "settings.manage", (tx, ctx) => tx.many(sql`select id, name, phone, role, expires_at, expires_at < now() as over from invitations where tenant_id = ${ctx.tenantId} and closed_at is null order by id`));
/** The code is shown once and never kept, so a lost one is replaced. The old one stops working. */
change("POST", "/invitations/:id/code", "settings.manage", none, async (tx, ctx, _v, p) => {
  const i = await tx.maybe<{ name: string; phone: string; role: Role }>(sql`select name, phone, role from invitations where tenant_id = ${ctx.tenantId} and id = ${Number(p.id)} and closed_at is null`);
  if (!i) throw notFound("This invitation");
  const code = joinCode();
  await tx.run(sql`select app.staff_add(${i.name}, ${i.phone}, '', ${await hashPassword(readable())}, ${i.role}, ${codeHash(code)}, ${ctx.userName}, ${INVITE_DAYS})`);
  await audit(tx, ctx, "Invited", `${i.name} as ${i.role}, with a new code`, "user");
  return { invited: true, ...i, code, days: INVITE_DAYS };
});
change("DELETE", "/invitations/:id", "settings.manage", none, async (tx, ctx, _v, p) => {
  const i = await tx.maybe<{ name: string }>(sql`select name from invitations where tenant_id = ${ctx.tenantId} and id = ${Number(p.id)} and closed_at is null`);
  if (!i) throw notFound("This invitation");
  await tx.run(sql`select app.staff_uninvite(${Number(p.id)})`);
  await audit(tx, ctx, "Withdrew an invitation", i.name, "user");
  return { ok: true };
}, { always: true });
async function keepAnOwner(tx: Tx, ctx: Ctx, userId: number) {
  await tx.run(sql`select 1 from tenants where id = ${ctx.tenantId} for update`);
  const left = await tx.one<{ n: number }>(sql`select count(*) as n from memberships where tenant_id = ${ctx.tenantId} and role = 'Owner' and user_id <> ${userId}`);
  if (!left.n) throw new AppError("LAST_OWNER", "A venue needs at least one owner.", 409);
}
change("PUT", "/staff/:id", "settings.manage", S.staffRole, async (tx, ctx, v, p) => {
  if (v.role !== "Owner") await keepAnOwner(tx, ctx, Number(p.id));
  const n = await tx.run(sql`update memberships set role = ${v.role} where tenant_id = ${ctx.tenantId} and user_id = ${Number(p.id)}`);
  if (!n) throw notFound("This person");
  await audit(tx, ctx, "Changed role", `Now ${v.role}`, "user", Number(p.id));
  return { ok: true };
});
change("POST", "/staff/:id/password", "settings.manage", S.newPassword, async (tx, ctx, v, p) => {
  const id = Number(p.id);
  const who = await tx.maybe<{ name: string; role: Role }>(sql`select u.name, m.role from memberships m join users u on u.id = m.user_id where m.tenant_id = ${ctx.tenantId} and m.user_id = ${id}`);
  if (!who) throw notFound("This person");
  if (id === ctx.userId) throw new AppError("USE_OWN", "Change your own password from the menu under your name.", 409);
  if (who.role === "Owner") throw new AppError("FELLOW_OWNER", `${who.name} is an owner, so only they can change their password.`, 409);
  const r = await tx.one<{ ok: boolean }>(sql`select app.staff_set_password(${ctx.userId}, ${id}, ${await hashPassword(v.next)}) as ok`);
  if (!r.ok) throw new AppError("OTHER_VENUE", `${who.name} also works at a venue you do not own, so only they can change their password.`, 409);
  await audit(tx, ctx, "Set a new password", `For ${who.name}`, "user", id);
  return { ok: true };
}, { always: true });
change("DELETE", "/staff/:id", "settings.manage", none, async (tx, ctx, _v, p) => {
  await keepAnOwner(tx, ctx, Number(p.id));
  const n = await tx.run(sql`delete from memberships where tenant_id = ${ctx.tenantId} and user_id = ${Number(p.id)}`);
  if (!n) throw notFound("This person");
  await audit(tx, ctx, "Removed staff", "Access to this venue removed", "user", Number(p.id));
  return { ok: true };
}, { always: true });

// ---------- the venue's own plan ----------
get("/plan", "settings.manage", async (tx, ctx) => ({
  ...(await planOf(tx, ctx)),
  contact: serviceContact(),
  payments: await tx.many(sql`select id, paid_on, amount, covers_until, note from plan_payments where tenant_id = ${ctx.tenantId} and removed_at is null order by covers_until desc`),
}));

get("/api-keys", "settings.manage", (tx, ctx) => tx.many(sql`select id, name, hint, created_by, created_at, last_used_at, revoked_at from api_keys where tenant_id = ${ctx.tenantId} order by id desc`));
change("POST", "/api-keys", "settings.manage", S.apiKey, async (tx, ctx, v) => {
  const key = newApiKey();
  const k = await tx.one<{ id: number }>(sql`insert into api_keys (tenant_id, name, key_hash, hint, created_by) values (${ctx.tenantId}, ${v.name}, ${sha256(key)}, ${key.slice(-4)}, ${ctx.userName}) returning id`);
  await audit(tx, ctx, "Connected a system", v.name, "api_key", k.id);
  return { id: k.id, key }; // shown once, never stored
});
change("DELETE", "/api-keys/:id", "settings.manage", none, async (tx, ctx, _v, p) => {
  const k = await tx.maybe<{ name: string }>(sql`update api_keys set revoked_at = now() where tenant_id = ${ctx.tenantId} and id = ${Number(p.id)} and revoked_at is null returning name`);
  if (!k) throw notFound("This connection");
  await audit(tx, ctx, "Disconnected a system", k.name, "api_key", Number(p.id));
  return { ok: true };
}, { always: true });
