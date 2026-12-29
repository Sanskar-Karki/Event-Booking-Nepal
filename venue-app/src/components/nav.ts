import { Activity, ArrowDownUp, ArrowLeftRight, Banknote, BanknoteArrowDown, BanknoteArrowUp, BookOpen, CalendarCheck2, CalendarDays, CalendarPlus, ChartNoAxesColumn, Coins, FilePlus2, HandCoins, House, ListTree, NotebookPen, PartyPopper, ReceiptText, Scale, ScrollText, Settings, Stamp, Truck, Wallet, WalletCards, type LucideIcon } from "lucide-react";
import type { Permission } from "@/shared/permissions";
import type { Flow } from "./record/panel";

// Every place and every action, written down once: the menu, the phone's tabs, the Reports page and search read these lists.

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  perm: Permission;
}

/** The menu: first the bookings, then the money they bring */
export const MAIN: NavItem[] = [
  { href: "/", label: "Home", icon: House, perm: "bookings.view" },
  { href: "/calendar", label: "Calendar", icon: CalendarDays, perm: "bookings.view" },
  { href: "/events", label: "Bookings", icon: PartyPopper, perm: "events.view" },
  { href: "/money", label: "Money", icon: Wallet, perm: "events.view" },
  { href: "/bills", label: "Suppliers", icon: Truck, perm: "books.view" },
  { href: "/books", label: "Accounts", icon: BookOpen, perm: "books.view" },
  { href: "/reports", label: "Reports", icon: ChartNoAxesColumn, perm: "reports.view" },
  { href: "/settings", label: "Settings", icon: Settings, perm: "settings.manage" },
];

export interface ReportItem extends NavItem {
  /** The question it answers */
  answer: string;
}
export const EVERYDAY: ReportItem[] = [
  { href: "/reports/profit-loss", icon: ChartNoAxesColumn, label: "Profit and loss", answer: "Did we make money?", perm: "reports.view" },
  { href: "/reports/event-profit", icon: PartyPopper, label: "Profit per event", answer: "What did each event really earn?", perm: "reports.view" },
  { href: "/reports/receivables", icon: WalletCards, label: "Customers who owe", answer: "Who should we call?", perm: "reports.view" },
  { href: "/reports/takings", icon: Banknote, label: "Cash check by staff", answer: "Does the cash drawer match?", perm: "reports.view" },
  { href: "/reports/payables", icon: HandCoins, label: "Suppliers to pay", answer: "Whom do we owe, and since when?", perm: "reports.view" },
  { href: "/reports/vat", icon: Stamp, label: "VAT", answer: "What goes on the VAT return?", perm: "reports.view" },
];
/** For the accountant: not in the menu, but listed on Reports and found by search */
export const BOOKS: ReportItem[] = [
  { href: "/transactions", icon: ScrollText, label: "Transactions", answer: "Everything recorded, newest first", perm: "books.view" },
  { href: "/accounts", icon: ListTree, label: "Account list", answer: "The boxes every rupee is sorted into", perm: "books.view" },
  { href: "/months", icon: CalendarCheck2, label: "Close month", answer: "Check a finished month and lock it", perm: "month.close" },
  { href: "/activity", icon: Activity, label: "Activity", answer: "Who did what, and when", perm: "audit.view" },
];
export const ACCOUNTANT: ReportItem[] = [
  ...BOOKS,
  { href: "/reports/cash-flow", icon: ArrowDownUp, label: "Cash flow", answer: "Where did the cash go?", perm: "reports.view" },
  { href: "/reports/balance-sheet", icon: Scale, label: "Balance sheet", answer: "What do we have and owe?", perm: "reports.view" },
  { href: "/reports/ledger", icon: BookOpen, label: "Account ledger", answer: "Every movement in one account", perm: "books.view" },
  { href: "/reports/trial-balance", icon: ReceiptText, label: "Trial balance", answer: "For the accountant and auditor", perm: "reports.view" },
];

export interface ActionItem {
  flow: Flow;
  /** The same words as the form it opens */
  label: string;
  hint: string;
  icon: LucideIcon;
  perm: Permission;
  /** Other words people type for it */
  also: string;
}
/** Everything that can be entered. Each one is a button on the page it belongs to; search finds them all. */
export const RECORD: ActionItem[] = [
  { flow: "event", label: "New booking", hint: "Or hold a date for a family", icon: CalendarPlus, perm: "bookings.add", also: "add booking event wedding reserve hold date" },
  { flow: "collect", label: "Take payment", hint: "Advance or final payment from a customer", icon: BanknoteArrowDown, perm: "money.collect", also: "customer payment advance collect receive money receipt" },
  { flow: "expense", label: "Add expense", hint: "Paid on the spot", icon: BanknoteArrowUp, perm: "books.post", also: "new expense spend cost" },
  { flow: "bill", label: "Add bill", hint: "From a supplier, to pay now or later", icon: FilePlus2, perm: "books.post", also: "new bill supplier bill purchase credit" },
  { flow: "pay", label: "Pay supplier", hint: "Clear one or more bills", icon: HandCoins, perm: "books.post", also: "supplier payment pay a supplier pay bill" },
  { flow: "transfer", label: "Move money", hint: "Between cash, bank and wallets", icon: ArrowLeftRight, perm: "books.post", also: "transfer deposit withdraw bank" },
  { flow: "count", label: "Count cash", hint: "Check the cash box", icon: Coins, perm: "books.reverse", also: "cash count drawer" },
  { flow: "tax", label: "Pay tax office", hint: "VAT or TDS", icon: Stamp, perm: "books.post", also: "pay the tax office vat tds ird" },
  { flow: "journal", label: "Add journal entry", hint: "For the accountant", icon: NotebookPen, perm: "books.reverse", also: "journal voucher adjustment" },
];

export const under = (path: string, href: string) => path === href || path.startsWith(`${href}/`);
/** Which part of the menu a page belongs to */
export const active = (path: string, href: string) =>
  (href === "/" ? path === "/" : under(path, href)) || (href === "/bills" && path.startsWith("/suppliers")) || (href === "/reports" && BOOKS.some((b) => under(path, b.href)));
