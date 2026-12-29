// One table decides who can do what. The server enforces it on every request; the screens only mirror it.

export const ROLES = ["Owner", "Manager", "Front desk", "Accountant", "Kitchen"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = {
  "bookings.view": { label: "See the calendar: who, where, when and how many guests", roles: ["Owner", "Manager", "Front desk", "Accountant", "Kitchen"] },
  "bookings.add": { label: "Add and change bookings, hold dates", roles: ["Owner", "Manager", "Front desk", "Accountant"] },
  "events.view": { label: "See prices and what customers owe", roles: ["Owner", "Manager", "Front desk", "Accountant"] },
  "money.collect": { label: "Take customer payments", roles: ["Owner", "Manager", "Front desk", "Accountant"] },
  "events.manage": { label: "Lower an agreed price, mark completed, cancel", roles: ["Owner", "Manager", "Accountant"] },
  "refunds": { label: "Refunds, credit notes and write-offs", roles: ["Owner", "Accountant"] },
  "books.view": { label: "See bills, expenses, accounts and transactions", roles: ["Owner", "Accountant"] },
  "books.post": { label: "Enter bills, payments, expenses and transfers", roles: ["Owner", "Accountant"] },
  "books.reverse": { label: "Reverse transactions, journals and adjustments", roles: ["Owner", "Accountant"] },
  "reports.view": { label: "See reports", roles: ["Owner", "Manager", "Accountant"] },
  "accounts.setup": { label: "Change the chart of accounts and opening balances", roles: ["Owner", "Accountant"] },
  "month.close": { label: "Close a month", roles: ["Owner", "Accountant"] },
  "month.reopen": { label: "Reopen a closed month", roles: ["Owner"] },
  "audit.view": { label: "See the activity log", roles: ["Owner", "Accountant"] },
  "settings.manage": { label: "Change venue settings, staff and connections", roles: ["Owner"] },
} as const satisfies Record<string, { label: string; roles: readonly Role[] }>;

export type Permission = keyof typeof PERMISSIONS;
export const roleCan = (role: Role, p: Permission): boolean => (PERMISSIONS[p].roles as readonly Role[]).includes(role);
