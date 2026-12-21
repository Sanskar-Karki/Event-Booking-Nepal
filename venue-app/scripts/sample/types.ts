// Core domain types. Every business record carries tenantId so the same
// shapes carry over to a multitenant Postgres schema later.

export type Shift = "Morning" | "Evening" | "Whole Day";
export type BookingStatus = "Unconfirmed" | "Confirmed" | "Completed" | "Cancelled";
export type PaymentMethod = "Cash" | "eSewa" | "Khalti" | "Fonepay QR" | "Bank Transfer" | "Cheque";
/** Advance = first collection; Payment = additional pre-event collection; Final = settlement after the event; Refund = money returned */
export type PaymentKind = "Advance" | "Payment" | "Final" | "Refund";
export type PricingModel = "per_guest" | "fixed";

export interface Tenant {
  id: string;
  slug: string; // public booking page: /v/<slug>
  name: string;
  tagline: string;
  address: string;
  city: string;
  phone: string;
  pan: string;
  vatRegistered: boolean;
  modules: ModuleKey[];
  // Subscription (managed by the platform admin)
  plan: "Starter" | "Growth" | "Pro";
  monthlyFee: number;
  subscription: "Trial" | "Active" | "Payment due";
  joinedAt: string;
  saaitPremiumPct: number; // extra % on hall charge for saait (auspicious) dates
  advancePct: number; // suggested advance to lock a date
  /** Accounting policy (decision §15 of the accounting spec): supplier bills are expensed when entered, or held as stock */
  purchasePolicy: "expense" | "inventory";
  /** Date the books were opened in Mandap; opening balances are posted on this day */
  booksOpenedAt: string;
}

export type ModuleKey = "booking" | "enquiries" | "payments" | "inventory" | "accounting" | "restaurant";

export type EnquirySource = "Phone call" | "Referral" | "Repeat customer" | "Walk-in" | "Messenger" | "Viber" | "WhatsApp" | "partySewa" | "Website";
export type EnquiryStage = "New" | "Contacted" | "Site Visit" | "Quote Sent" | "Won" | "Lost";
export type LostReason = "Date not available" | "Price too high" | "Chose another venue" | "No response" | "Event cancelled";

export interface Enquiry {
  id: string;
  tenantId: string;
  createdAt: string;
  name: string;
  phone: string;
  source: EnquirySource;
  referredBy?: string; // relationships drive bookings in Nepal: past customer, relative, vendor partner
  eventType: string;
  date: string;
  shift: Shift;
  guests: number;
  budgetPerPlate: number;
  stage: EnquiryStage;
  followUp: string; // next follow-up date
  notes: string;
  lostReason?: LostReason;
  bookingId?: string;
}

export interface WaitlistEntry {
  id: string;
  tenantId: string;
  createdAt: string;
  date: string;
  shift: Shift;
  name: string;
  phone: string;
  guests: number;
}

export interface Hall {
  id: string;
  tenantId: string;
  name: string;
  type: "Standard" | "Premium" | "Luxury" | "Open Garden";
  capacity: number;
  description: string;
  /** Hall hue used identically in the calendar, bookings, kitchen and accounts. Falls back to HALL_PALETTE by position. */
  color?: string;
  // Hall rental per shift. Many palaces waive it when a menu is taken; 0 = free.
  charges: Record<Shift, number>;
}

export interface MenuItem {
  id: string;
  name: string;
  category: "Welcome Drink" | "Starter" | "Main Course" | "Dessert" | "Beverage";
  veg: boolean;
}

export interface MenuPackage {
  id: string;
  tenantId: string;
  name: string;
  tier: "Gold" | "Diamond" | "Platinum";
  pricingModel: PricingModel;
  price: number; // per guest or fixed, depending on pricingModel
  description: string;
  itemIds: string[]; // default items included
  maxItems: number;
}

export interface ExtraService {
  id: string;
  tenantId: string;
  name: string;
  price: number;
  description: string;
}

export interface Customer {
  name: string;
  phone: string;
  email: string;
  address: string;
}

export interface Booking {
  id: string; // Booking ID, e.g. BK-2083-0012
  eventId: string; // Event ID; a booking will later hold several events (multi-day weddings)
  tenantId: string;
  createdAt: string;
  // Event
  date: string; // ISO yyyy-mm-dd (AD); BS is derived for display
  eventType: string;
  guests: number;
  shift: Shift;
  startTime: string;
  endTime: string;
  // Selections, with prices snapshotted at booking time
  hallId: string;
  hallCharge: number; // includes saait premium when the date is a saait day
  packageId: string;
  packagePrice: number;
  packagePricingModel: PricingModel;
  menuItemIds: string[];
  services: { serviceId: string; name: string; price: number }[];
  customer: Customer;
  discount: number;
  status: BookingStatus;
  notes: string;
  /** Where the booking came from – drives "who sends you customers" */
  source?: EnquirySource;
  /** Set for bookings imported from a venue's Excel sheet: the agreed total, without line detail */
  importedTotal?: number;
}

export interface Payment {
  id: string;
  tenantId: string;
  bookingId: string;
  date: string;
  kind: PaymentKind;
  method: PaymentMethod;
  amount: number;
  receivedBy: string;
  note: string;
}

export interface InventoryItem {
  id: string;
  tenantId: string;
  name: string;
  category: "Grocery" | "Meat" | "Dairy" | "Vegetables" | "Beverage" | "Disposable" | "Gas";
  unit: string;
  stock: number;
  reorderLevel: number;
  unitCost: number;
  // Consumption per guest per package tier, drives kitchen requirement forecast
  perGuest: Partial<Record<MenuPackage["tier"], number>>;
}

export interface StockMovement {
  id: string;
  tenantId: string;
  date: string;
  itemId: string;
  type: "Purchase" | "Consumed" | "Adjustment";
  qty: number;
  reference: string;
}

/** Who reversed a posted transaction, when and why. The original record is never deleted. */
export interface Reversal {
  date: string; // accounting date of the reversing entry
  at: string; // ISO date-time
  by: string;
  reason: string;
}

/** Direct Credit Purchase: a supplier bill to be paid later (Feature I). Paid via Settlements. */
export interface Purchase {
  id: string;
  tenantId: string;
  date: string; // purchase / bill date
  supplier: string;
  supplierPhone?: string;
  billNo: string;
  dueDate: string;
  /** Expense account the bill belongs to (Food & Ingredients, Beverages, Cleaning Supplies…) */
  category: string;
  amount: number;
  items: string; // product description, with qty/unit where useful
  createdBy: string;
  createdAt: string;
  reversal?: Reversal;
}

/** Bill Settlement: full or partial payment against a supplier bill (Feature II). */
export interface Settlement {
  id: string;
  tenantId: string;
  purchaseId: string;
  date: string;
  amount: number;
  paidFrom: string; // cash / bank account name
  reference: string;
  createdBy: string;
  createdAt: string;
  reversal?: Reversal;
}

/** Utility Payment: a daily expense paid immediately (Feature III). */
export interface Expense {
  id: string;
  tenantId: string;
  date: string;
  category: string; // expense account name
  description: string;
  payee: string;
  amount: number;
  paidFrom: string; // cash / bank account name
  reference: string;
  createdBy: string;
  createdAt: string;
  reversal?: Reversal;
}

/** Fund Transfer between the venue's own accounts (Feature IV). Never touches P/L. */
export interface Transfer {
  id: string;
  tenantId: string;
  date: string;
  from: string;
  to: string;
  amount: number;
  reference: string;
  createdBy: string;
  createdAt: string;
  reversal?: Reversal;
}

/** Authorised non-transfer balance adjustment (cash count short, bank charge found late…). Reason is mandatory. */
export interface Adjustment {
  id: string;
  tenantId: string;
  date: string;
  account: string;
  direction: "increase" | "decrease";
  amount: number;
  reason: string;
  createdBy: string;
  createdAt: string;
  reversal?: Reversal;
}

export type AccountCategory = "Asset" | "Liability" | "Income" | "Expense";
/** Profiles decide how an account is reported. Each maps to exactly one category. */
export type AccountProfile =
  | "Cash"
  | "Bank / Wallet"
  | "Customer Receivable"
  | "Inventory / Purchases"
  | "Customer Advance"
  | "Supplier Payable"
  | "Tax Payable"
  | "Owner's Equity"
  | "Event Income"
  | "Other Income"
  | "Credit Purchase Expense"
  | "Operating Expense"
  | "Other Expense";

/** Chart of accounts entry (Accounts Setup). Journal lines refer to accounts by name. */
export interface Account {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  category: AccountCategory;
  profile: AccountProfile;
  /** Debit balance for Asset/Expense, credit balance for Liability/Income, as on booksOpenedAt */
  openingBalance: number;
  status: "Active" | "Inactive";
  description: string;
  /** Used by automatic postings; cannot be renamed or made inactive */
  system?: boolean;
}

export type PeriodStatus = "Open" | "Pending Review" | "Closed";

/** Monthly reporting period (BS month). Closing only locks postings; it never deletes or resets anything. */
export interface Period {
  tenantId: string;
  key: string; // BS "YYYY-MM"
  label: string; // "Kartik 2083"
  status: PeriodStatus;
  history: { action: "Sent for review" | "Closed" | "Reopened"; by: string; at: string; reason?: string }[];
}

/** Audit trail: who did what. Owners review it; flagged entries surface on their dashboard. */
export interface Activity {
  id: string;
  tenantId: string;
  at: string; // ISO date-time
  userId: string;
  userName: string;
  role: string;
  action: string;
  detail: string;
  ref?: string; // booking id etc.
  amount?: number;
  flag?: "discount" | "cancel" | "refund" | "settings";
}

export interface JournalLine {
  account: string;
  debit: number;
  credit: number;
}

export type TxnType =
  | "Opening Balance"
  | "Collection"
  | "Event Income"
  | "Refund"
  | "Credit Purchase"
  | "Bill Settlement"
  | "Utility Payment"
  | "Fund Transfer"
  | "Adjustment"
  | "Reversal";

/** One posted, balanced transaction. Derived from source records, so retries can never post twice. */
export interface JournalEntry {
  id: string;
  date: string;
  type: TxnType;
  narration: string;
  reference: string; // booking id, bill no, transfer ref…
  bookingId?: string;
  eventId?: string;
  supplier?: string; // supplier or payee
  method?: string; // payment method / paid-from account
  createdBy: string;
  createdAt: string;
  status: "Posted" | "Reversed";
  reversalOf?: string; // for a Reversal entry: the original transaction id
  reversedBy?: string; // for a reversed original: the reversing entry id
  /** Which source record produced this entry (for the reverse action) */
  source?: { kind: "purchase" | "settlement" | "expense" | "transfer" | "adjustment"; id: string };
  lines: JournalLine[];
}
