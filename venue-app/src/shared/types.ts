export type AccountCategory = "Asset" | "Liability" | "Income" | "Expense";

/** A profile decides where an account is reported. Each belongs to exactly one category (accounting spec §4). */
export const PROFILE_CATEGORY = {
  "Cash": "Asset",
  "Bank / Wallet": "Asset",
  "Customer Receivable": "Asset",
  "Inventory / Purchases": "Asset",
  "Tax Receivable": "Asset",
  "Other Asset": "Asset",
  "Customer Advance": "Liability",
  "Supplier Payable": "Liability",
  "Tax Payable": "Liability",
  "Other Liability": "Liability",
  "Owner's Equity": "Liability",
  "Event Income": "Income",
  "Other Income": "Income",
  "Credit Purchase Expense": "Expense",
  "Operating Expense": "Expense",
  "Other Expense": "Expense",
} as const satisfies Record<string, AccountCategory>;
export type AccountProfile = keyof typeof PROFILE_CATEGORY;

/** What people read for each profile. The profiles' own names are for the code and the database. */
export const PROFILE_LABEL: Record<AccountProfile, string> = {
  "Cash": "Cash box",
  "Bank / Wallet": "Bank or wallet",
  "Customer Receivable": "Owed by customers",
  "Inventory / Purchases": "Stock",
  "Tax Receivable": "Tax to claim back",
  "Other Asset": "Things that last for years",
  "Customer Advance": "Held for customers",
  "Supplier Payable": "Owed to suppliers",
  "Tax Payable": "Owed to the tax office",
  "Other Liability": "Loans and other debts",
  "Owner's Equity": "Owner's money",
  "Event Income": "Event income",
  "Other Income": "Other income",
  "Credit Purchase Expense": "Food, drinks & fuel",
  "Operating Expense": "Running costs",
  "Other Expense": "Other expenses",
};

/** Accounts a bill or an expense can be recorded under */
export const EXPENSE_PROFILES: AccountProfile[] = ["Credit Purchase Expense", "Operating Expense", "Other Expense", "Other Asset"];

export type SystemKey =
  | "cash" | "bank" | "receivable" | "stock" | "vat_input" | "advances" | "payable" | "vat_output" | "tds" | "capital"
  | "income_hall" | "income_catering" | "income_service" | "income_reversal" | "other_income" | "cancellation" | "bank_charges" | "other_expense" | "bad_debts";

export type EntryType =
  | "opening" | "collection" | "refund" | "event_income" | "extra_charge" | "credit_note" | "income_undo" | "write_off" | "forfeit"
  | "bill" | "bill_payment" | "expense" | "transfer" | "adjustment" | "journal" | "tax_payment" | "reversal";

export const ENTRY_LABEL: Record<EntryType, string> = {
  opening: "Opening balance",
  collection: "Customer payment",
  refund: "Refund",
  event_income: "Event income",
  extra_charge: "Extra charge",
  credit_note: "Credit note",
  income_undo: "Completion undone",
  write_off: "Write-off",
  forfeit: "Advance kept",
  bill: "Supplier bill",
  bill_payment: "Bill payment",
  expense: "Expense",
  transfer: "Transfer",
  adjustment: "Adjustment",
  journal: "Journal",
  tax_payment: "Tax payment",
  reversal: "Reversal",
};

export type EventStatus = "tentative" | "confirmed" | "completed" | "cancelled";
export type PeriodStatus = "open" | "review" | "closed";

/** Debit increases assets and expenses; credit increases liabilities and income */
export const debitNormal = (c: AccountCategory) => c === "Asset" || c === "Expense";
