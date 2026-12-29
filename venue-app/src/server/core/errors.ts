import { formatAD, formatBS } from "@/shared/dates";

/** An error the person can act on. `message` is plain language and shown as is. */
export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 422,
    public detail?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new AppError("NOT_FOUND", `${what} was not found.`, 404);

interface PgError {
  code?: string;
  detail?: string;
  constraint?: string;
  message: string;
}

/** Something that must be the only one of its kind, and which box of the form it was typed in */
const taken = (field: string, message: string, code = "DUPLICATE") => new AppError(code, message, 409, { fields: { [field]: message } });

/** Turns a database rule violation into plain language. Returns null for anything unexpected. */
export function fromPg(e: unknown): AppError | null {
  const p = e as PgError;
  const d = p?.detail ?? "";
  switch (p?.code) {
    case "MA001":
      return new AppError("NO_PERIOD", `No accounting month is set up for ${d}.`);
    case "MA002":
      return new AppError("PERIOD_CLOSED", `${d} is closed. Pick a later date, or ask the owner to reopen the month.`, 409, { month: d });
    case "MA003":
      return new AppError("FUTURE_DATE", "The date is in the future. Record it on the day it happens.");
    case "MA004":
      return new AppError("PERMANENT", "Posted records are permanent. Reverse it or post a correction instead.", 409);
    case "MA005":
      return new AppError("ACCOUNT_INACTIVE", d ? `${d} is inactive. Choose another account.` : "That account does not exist.");
    case "MA006":
      return new AppError("CONTROL_ACCOUNT", `${d} is kept up to date automatically from events and bills. Use those screens instead.`);
    case "MA007":
      return new AppError("BEFORE_BOOKS", `Your books start on ${formatBS(d)} (${formatAD(d)}). Choose a later date.`);
    case "MA009":
      return new AppError("OVERPAID_BILL", "This is more than what is left on the bill. Someone may have just paid it; refresh and check.", 409);
    case "MA010":
      return new AppError("BALANCE_BELOW_ZERO", "This is more than the customer's balance allows. Refresh and check the event.", 409);
    case "MA011":
      return new AppError("MONTH_NOT_OVER", `${d} has not finished yet. You can close it after the last day.`);
    case "MA012":
      return new AppError("CLOSE_IN_ORDER", `Close ${d} first. Months are closed in order.`);
    case "MA013":
      return new AppError("REOPEN_IN_ORDER", `Reopen ${d} first. Months are reopened newest first.`);
    case "MA014":
      return new AppError("SYSTEM_ACCOUNT", `${d} is used by automatic postings, so it must stay active and keep its type. You can rename it.`);
    case "MA015":
      return new AppError("ACCOUNT_IN_USE", `${d} already has transactions, so its type cannot change. Create a new account instead.`);
    case "MA018":
      return new AppError("TRIALS", "You have three venues on trial already. Call our team to open more.", 409);
    case "MA019":
      return new AppError("FORBIDDEN", "This page is only for the team that runs the service.", 403);
    case "23P01":
      // two people saved at the same moment; the first one has it
      if (p.constraint === "events_one_booking_per_slot") return new AppError("HALL_TAKEN", "Someone just booked this hall for that time. Choose another hall, time or date.", 409);
      break;
    case "23505":
      if (p.constraint === "halls_name_idx") return taken("name", "You already have a hall with this name.");
      if (p.constraint === "price_items_name_idx") return taken("name", "This name is already on the price list.");
      if (p.constraint === "bills_no_duplicates") return taken("billNo", "This bill number is already entered for this supplier.", "DUPLICATE_BILL");
      if (p.constraint === "accounts_name_idx") return taken("name", "An account with this name already exists.");
      if (p.constraint === "accounts_tenant_id_code_key") return taken("code", "This account code is already used.");
      if (p.constraint === "suppliers_name_idx") return taken("name", "A supplier with this name already exists.");
      if (p.constraint === "events_tenant_id_booking_ref_key") return new AppError("DUPLICATE", "This booking number already exists.", 409);
      if (p.constraint === "journal_entries_one_reversal") return new AppError("ALREADY_REVERSED", "This transaction was already reversed.", 409);
      if (p.constraint === "journal_entries_source_key") return new AppError("ALREADY_POSTED", "This was already recorded.", 409);
      if (p.constraint === "memberships_pkey") return taken("phone", "This person already works here.");
      return new AppError("DUPLICATE", "This already exists.", 409);
  }
  return null;
}
