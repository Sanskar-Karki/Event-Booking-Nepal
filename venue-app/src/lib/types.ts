// What the screens receive. Taken from the server functions themselves, so the two can never drift apart.
// "import type" is erased when building: no server code reaches the browser.
import type * as lists from "@/server/core/lists";
import type * as books from "@/server/modules/accounts/lists";
import type { Check } from "@/server/modules/accounts/periods";
import type * as reports from "@/server/modules/accounts/reports";
import type { Permission, Role } from "@/shared/permissions";
import type { AccountCategory, AccountProfile, EntryType, EventStatus, PeriodStatus, SystemKey } from "@/shared/types";

type Out<F extends (...a: never[]) => unknown> = Awaited<ReturnType<F>>;

export interface Me {
  user: { id: number; name: string; role: Role };
  tenantId: number;
  venues: { id: number; name: string; city: string; role: Role }[];
  can: Permission[];
  today: string;
}

export type EventRow = lists.EventListRow;
export type EventView = lists.EventView;
export type EventPage = Out<typeof lists.events>;
export interface EventFull extends EventRow {
  event_ref: string;
  customer_pan: string;
  hall_amount: number;
  catering_amount: number;
  service_amount: number;
  discount: number;
  taxable: number;
  vat_amount: number;
  notes: string;
  created_at: string;
}
export type Entry = Omit<lists.EntryListRow, "type"> & { type: EntryType };
export type EntryPage = { rows: Entry[]; next: string | null };
export interface EventDetail {
  event: EventFull;
  entries: Entry[];
  documents: { id: number; kind: "invoice" | "credit_note"; number: string; doc_date: string; taxable: number; vat: number; total: number; reason: string; entry_id: number }[];
  activity: { id: number; at: string; user_name: string; action: string; summary: string }[];
}
export interface EntryDetail {
  entry: Entry & { customer_name: string | null; supplier: string | null; period: string; period_status: PeriodStatus; bill_book_no: string; prints: number };
  lines: { id: number; debit: number; credit: number; memo: string; bill_id: number | null; bill_no: string | null; account_id: number; code: string; account: string; category: AccountCategory }[];
  files: { id: number; file_name: string; mime: string; size: number; created_by: string; created_at: string }[];
  reversible: boolean;
}
export type Bill = books.BillRow;
export type BillPage = Out<typeof books.bills>;
export interface BillDetail {
  bill: Bill;
  lines: { id: number; description: string; qty: number | null; unit: string; net: number; vat: number; vat_rate_bp: number; account: string }[];
  history: { id: number; number: string; type: EntryType; entry_date: string; method: string; reference: string; created_by_name: string; change: number; reversed: boolean }[];
}
export type Supplier = Out<typeof books.suppliers>[number];
export type SupplierDetail = Out<typeof books.supplier>;
export interface Account {
  id: number;
  code: string;
  name: string;
  category: AccountCategory;
  profile: AccountProfile;
  system_key: SystemKey | null;
  status: "active" | "inactive";
  description: string;
  /** debit minus credit */
  balance: number;
  lines: number;
  opening: number;
}
export type MoneyAccount = Out<typeof lists.moneyAccounts>[number];
export type ProfitLoss = Out<typeof reports.profitLoss>;
export type BalanceSheet = Out<typeof reports.balanceSheet>;
export type TrialBalance = Out<typeof reports.trialBalance>;
export type CashFlow = Out<typeof reports.cashFlow>;
export type Ledger = Out<typeof reports.ledger>;
export type Receivables = Out<typeof reports.receivables>;
export type Payables = Out<typeof reports.payables>;
export type Vat = Out<typeof reports.vat>;
export type Takings = Out<typeof reports.takings>;
export type EventProfit = Out<typeof reports.eventProfit>;
export type Desk = Out<typeof lists.desk>;
export type Journal = Out<typeof reports.journal>;
export type AccountsOverview = Out<typeof reports.accountsOverview> & { money: MoneyAccount[] };
export type Health = Out<typeof books.health>;
export interface Period {
  id: number;
  key: string;
  label: string;
  fiscal_year: string;
  start_date: string;
  end_date: string;
  status: PeriodStatus;
  income: number;
  expense: number;
  entries: number;
  history: { action: string; reason: string; user: string; at: string }[];
}
export type { Check };
export interface TaxRate { id: number; kind: "vat" | "tds"; name: string; rate_bp: number; is_default: boolean; active: boolean }
export interface VenueInfo {
  venue: { id: number; name: string; address: string; city: string; phone: string; pan: string; vat_registered: boolean; purchase_policy: "expense" | "inventory"; books_open_date: string };
  taxRates: TaxRate[];
}
export interface Overview {
  today: string;
  receivable: { total: number; count: number; top: { id: number; booking_ref: string; customer_name: string; event_type: string; event_date: string; due: number; days: number }[] };
  advances: { held: number; n: number };
  recent: Entry[];
  upcoming: EventRow[];
  waiting: EventRow[];
  month?: { id: number; label: string; start_date: string; end_date: string; status: PeriodStatus };
  previousMonth?: { id: number; label: string } | null;
  pl?: ProfitLoss;
  trend?: { key: string; label: string; start_date: string; end_date: string; income: number; expense: number }[];
  money?: MoneyAccount[];
  cash?: { d: string; balance: number }[];
  bills?: BillPage["totals"] & { next: Bill[] };
  toClose?: { id: number; label: string; status: PeriodStatus }[];
  /** Only while the books are nearly empty */
  start?: { opening: boolean; event: boolean; staff: boolean };
}
export interface SearchResult {
  events: { id: number; booking_ref: string; customer_name: string; event_type: string; event_date: string; status: EventStatus }[];
  suppliers: { id: number; name: string; phone: string }[];
  bills: { id: number; bill_no: string; supplier: string; total: number }[];
  entries: { id: number; number: string; narration: string; amount: number; entry_date: string; type: EntryType }[];
  accounts: { id: number; code: string; name: string }[];
}
