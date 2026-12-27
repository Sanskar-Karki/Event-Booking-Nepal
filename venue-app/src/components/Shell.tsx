"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Activity, ArrowLeftRight, BanknoteArrowDown, BanknoteArrowUp, BookOpen, CalendarCheck2, ChartNoAxesColumn, Check, ChevronsUpDown, CircleEllipsis, Coins, FilePlus2, HandCoins, House, KeyRound, LockKeyhole, ListTree, LogOut, Moon, NotebookPen, PartyPopper, ScrollText, Search, Settings, Stamp, Sun, Truck, type LucideIcon, Wallet } from "lucide-react";
import { Mark } from "@/app/login/form";
import { api, useGet } from "@/lib/api";
import type { Me, Overview } from "@/lib/types";
import type { Permission } from "@/shared/permissions";
import { IconButton } from "@/ui/button";
import { Dialog, Menu, MenuItem, useDesktop } from "@/ui/overlay";
import { CommandBar } from "./CommandBar";
import { EmptyState, InitialsAvatar, Kbd } from "./kit";
import { PasswordDialog } from "./PasswordDialog";
import { PanelProvider, type Flow } from "./record/panel";
import { SessionProvider, useSession } from "./session";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  perm: Permission;
}
// The places of the Mandap demo: Money is what is owed and received, Bookings is the events, Accounts is the ledger.
export const MAIN: NavItem[] = [
  { href: "/", label: "Home", icon: House, perm: "events.view" },
  { href: "/money", label: "Money", icon: Wallet, perm: "events.view" },
  { href: "/bills", label: "Suppliers", icon: Truck, perm: "books.view" },
  { href: "/books", label: "Accounts", icon: BookOpen, perm: "books.view" },
  { href: "/events", label: "Bookings", icon: PartyPopper, perm: "events.view" },
  { href: "/reports", label: "Reports", icon: ChartNoAxesColumn, perm: "reports.view" },
  { href: "/settings", label: "Settings", icon: Settings, perm: "settings.manage" },
];
/** For the accountant: not in the menu, but listed on Reports and found by search */
export const BOOKS: NavItem[] = [
  { href: "/transactions", label: "Transactions", icon: ScrollText, perm: "books.view" },
  { href: "/accounts", label: "Account list", icon: ListTree, perm: "books.view" },
  { href: "/months", label: "Close month", icon: CalendarCheck2, perm: "month.close" },
  { href: "/activity", label: "Activity", icon: Activity, perm: "audit.view" },
];
/** Everything that can be entered. Each one is a button on the page it belongs to; search finds them all. */
export const RECORD: { flow: Flow; label: string; hint: string; icon: LucideIcon; perm: Permission; key: string }[] = [
  { flow: "collect", label: "Customer payment", hint: "Advance or final payment", icon: BanknoteArrowDown, perm: "money.collect", key: "P" },
  { flow: "expense", label: "Expense", hint: "Paid on the spot", icon: BanknoteArrowUp, perm: "books.post", key: "E" },
  { flow: "bill", label: "Supplier bill", hint: "Received now, pay later", icon: FilePlus2, perm: "books.post", key: "B" },
  { flow: "pay", label: "Pay a supplier", hint: "Clear one or more bills", icon: HandCoins, perm: "books.post", key: "S" },
  { flow: "transfer", label: "Move money", hint: "Between cash, bank and wallets", icon: ArrowLeftRight, perm: "books.post", key: "M" },
  { flow: "count", label: "Count cash", hint: "Check the cash box", icon: Coins, perm: "books.reverse", key: "C" },
  { flow: "tax", label: "Pay the tax office", hint: "VAT or TDS", icon: Stamp, perm: "books.post", key: "T" },
  { flow: "journal", label: "Journal entry", hint: "For the accountant", icon: NotebookPen, perm: "books.reverse", key: "J" },
];

export function Shell({ me, children }: { me: Me; children: React.ReactNode }) {
  return (
    <SessionProvider me={me}>
      <PanelProvider>
        <Inner>{children}</Inner>
      </PanelProvider>
    </SessionProvider>
  );
}

const under = (path: string, href: string) => path === href || path.startsWith(`${href}/`);
const active = (path: string, href: string) =>
  (href === "/" ? path === "/" : under(path, href)) || (href === "/bills" && path.startsWith("/suppliers")) || (href === "/reports" && BOOKS.some((b) => under(path, b.href)));
const shortName = (n: string) => n.replace(/ (&|and) Party Palace| Party Venue/i, "");

/** Typing in a box must never trigger a shortcut */
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

function useTheme(): [string, () => void] {
  const [mode, setMode] = useState(() => (typeof document === "undefined" ? "light" : (document.documentElement.dataset.theme ?? "light")));
  return [
    mode,
    () => {
      const next = mode === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem("sewa-theme", next);
      } catch {
        // private window: lasts until the tab closes
      }
      setMode(next);
    },
  ];
}

function Inner({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { user, venue, venues, can, tenantId } = useSession();
  const desktop = useDesktop();
  const [sheet, setSheet] = useState(false);
  const [venueEl, setVenueEl] = useState<HTMLElement | null>(null);
  const [userEl, setUserEl] = useState<HTMLElement | null>(null);
  const [search, setSearch] = useState(false);
  const [password, setPassword] = useState(false);
  const [theme, toggleTheme] = useTheme();
  const home = useGet<Overview>(can("events.view") ? "/overview" : null).data;
  const counts: Record<string, { n: number; late?: boolean }> = {
    "/money": { n: home?.receivable.count ?? 0 },
    "/events": { n: can("events.manage") ? (home?.waiting.length ?? 0) : 0 },
    "/bills": { n: home?.bills?.overdue_count ?? 0, late: true },
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch(true);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target) || document.querySelector("dialog[open], .pop:popover-open")) return;
      if (e.key === "/") {
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const item = (n: NavItem, close = false) => {
    const on = active(path, n.href);
    const c = counts[n.href];
    return (
      <Link key={n.href} href={n.href} onClick={close ? () => setSheet(false) : undefined} aria-current={on ? "page" : undefined} className="nav-item">
        <n.icon size={17} strokeWidth={1.75} />
        <span className="grow">{n.label}</span>
        {!!c?.n && <span className={`nav-count num${c.late ? " late" : ""}`}>{c.n}</span>}
      </Link>
    );
  };
  const main = MAIN.filter((n) => can(n.perm));

  // the server refuses the data as well; this only says so plainly when someone opens a saved link
  const here = BOOKS.find((n) => under(path, n.href)) ?? MAIN.find((n) => active(path, n.href));
  const allowed = !here || can(here.perm);

  const venueButton = (
    <button type="button" className="who" onClick={(e) => venues.length > 1 && setVenueEl(e.currentTarget)} aria-label={venues.length > 1 ? `Switch venue, now ${venue.name}` : venue.name} data-static={venues.length < 2 || undefined}>
      <Mark size={28} />
      <span className="grow">
        <span className="who-name">{shortName(venue.name)}</span>
        <span className="who-sub">{venue.city}</span>
      </span>
      {venues.length > 1 && <ChevronsUpDown size={14} className="faint" />}
    </button>
  );
  return (
    <div className="shell">
      <aside className="side no-print">
        {venueButton}
        {main.length > 0 && (
          <button type="button" className="side-search" onClick={() => setSearch(true)}>
            <Search size={15} />
            <span className="grow">Search</span>
            <Kbd>⌘K</Kbd>
          </button>
        )}
        <nav aria-label="Main" className="side-nav">
          {main.map((n) => item(n))}
        </nav>
        <button type="button" className="who" onClick={(e) => setUserEl(e.currentTarget)}>
          <InitialsAvatar name={user.name} size={28} />
          <span className="grow">
            <span className="who-name text-xs">{user.name}</span>
            <span className="who-sub">{user.role}</span>
          </span>
        </button>
      </aside>

      <div className="shell-main">
        <header className="topbar no-print">
          <div className="grow">{venueButton}</div>
          {main.length > 0 && (
            <IconButton label="Search" onClick={() => setSearch(true)}>
              <Search size={20} />
            </IconButton>
          )}
          <IconButton label={`Account: ${user.name}`} onClick={(e) => setUserEl(e.currentTarget)}>
            <InitialsAvatar name={user.name} size={30} />
          </IconButton>
        </header>
        <main className="main">
          {/* keyed on the route so each page fades in, and on the venue so nothing of the other venue stays */}
          <div key={`${tenantId}${path}`} className="page-enter">
            {allowed ? children : (
              <div className="card">
                <EmptyState flat icon={LockKeyhole} title={main.length ? "This page is not part of your work" : "Nothing to do here"} hint={main.length ? `${user.role} accounts cannot open it. Ask the owner if you need it.` : `${user.role} accounts do not work with money. Ask the owner if you need access.`} />
              </div>
            )}
          </div>
        </main>
      </div>

      <nav aria-label="Main" className="tabbar no-print">
        {main.slice(0, main.length > 5 ? 4 : 5).map((n) => <Tab key={n.href} n={n} on={active(path, n.href)} />)}
        {main.length > 5 && (
          <button type="button" className="tab" onClick={() => setSheet(true)}>
            <CircleEllipsis size={21} strokeWidth={1.75} />
            More
          </button>
        )}
      </nav>
      <Dialog open={!desktop && sheet} onClose={() => setSheet(false)} className="bottom-sheet" label="More">
        <div className="handle" />
        <div className="col gap-2">{main.slice(4).map((n) => item(n, true))}</div>
      </Dialog>

      <Menu anchor={venueEl} open={!!venueEl} onClose={() => setVenueEl(null)} label="Venues" className="venue-menu">
        {venues.map((v) => (
          <MenuItem key={v.id} checked={v.id === tenantId} onClick={() => (v.id === tenantId ? setVenueEl(null) : void api("/session/switch-venue", { method: "POST", body: { tenantId: v.id } }).then(() => window.location.assign("/")))}>
            <span className="grow">
              <span className="text-sm" style={{ display: "block" }}>{v.name}</span>
              <span className="caption">{v.city} · {v.role}</span>
            </span>
            {v.id === tenantId && <Check size={16} />}
          </MenuItem>
        ))}
      </Menu>
      <Menu anchor={userEl} open={!!userEl} onClose={() => setUserEl(null)} place={desktop ? "top-start" : "bottom-end"} label="Account">
        <div className="menu-head">
          <div className="text-sm strong">{user.name}</div>
          <div className="caption">
            {user.role} at {shortName(venue.name)}
          </div>
        </div>
        <MenuItem onClick={() => (setUserEl(null), setPassword(true))}>
          <KeyRound size={16} /> Change password
        </MenuItem>
        <MenuItem onClick={toggleTheme}>
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />} {theme === "dark" ? "Light mode" : "Dark mode"}
        </MenuItem>
        <div className="menu-sep" />
        <MenuItem onClick={() => void api("/session/sign-out", { method: "POST", body: {} }).finally(() => window.location.assign("/login"))}>
          <LogOut size={16} /> Sign out
        </MenuItem>
      </Menu>
      {password && <PasswordDialog onClose={() => setPassword(false)} />}
      <CommandBar open={search} onClose={() => setSearch(false)} />
    </div>
  );
}

function Tab({ n, on }: { n: NavItem; on: boolean }) {
  return (
    <Link href={n.href} aria-current={on ? "page" : undefined} className="tab">
      <n.icon size={21} strokeWidth={on ? 2.1 : 1.75} />
      {n.label}
    </Link>
  );
}
