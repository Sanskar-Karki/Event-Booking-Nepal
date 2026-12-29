"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Building2, Check, ChevronsUpDown, CircleEllipsis, KeyRound, LayoutList, LockKeyhole, LogOut, Moon, Plus, Search, Sun } from "lucide-react";
import { api, useGet } from "@/lib/api";
import type { Me, Overview } from "@/lib/types";
import { Button, IconButton } from "@/ui/button";
import { Dialog, Menu, MenuItem, useDesktop } from "@/ui/overlay";
import { CommandBar } from "./CommandBar";
import { Mark } from "./Door";
import { EmptyState, holdOver, InitialsAvatar, Kbd } from "./kit";
import { ACCOUNTANT, active, EVERYDAY, MAIN, under, type NavItem } from "./nav";
import { PasswordDialog } from "./PasswordDialog";
import { PlanNotice } from "./PlanNotice";
import { PanelProvider } from "./record/panel";
import { SessionProvider, useSession } from "./session";
import { useTheme } from "./theme";
import { AddVenueDialog } from "./venues";

export function Shell({ me, children }: { me: Me; children: React.ReactNode }) {
  return (
    <SessionProvider me={me}>
      <PanelProvider>
        <Inner>{children}</Inner>
      </PanelProvider>
    </SessionProvider>
  );
}

const shortName = (n: string) => n.replace(/ (&|and) Party Palace| Party Venue/i, "");

/** The search shortcut as this keyboard writes it */
const isMac = () => /mac|iphone|ipad/i.test(navigator.platform);
const useSearchKey = () => (useSyncExternalStore(() => () => {}, isMac, () => false) ? "⌘K" : "Ctrl K");

/** Typing in a box must never trigger a shortcut */
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

function Inner({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { user, venue, venues, can, tenantId, today, service } = useSession();
  const desktop = useDesktop();
  const [sheet, setSheet] = useState(false);
  const [venueEl, setVenueEl] = useState<HTMLElement | null>(null);
  const [userEl, setUserEl] = useState<HTMLElement | null>(null);
  const [search, setSearch] = useState(false);
  const [password, setPassword] = useState(false);
  const [adding, setAdding] = useState(false);
  const [theme, toggleTheme] = useTheme();
  const searchKey = useSearchKey();
  const home = useGet<Overview>(can("events.view") ? "/overview" : null).data;
  const counts: Record<string, { n: number; late?: boolean }> = {
    "/money": { n: home?.receivable.count ?? 0 },
    // past events to complete, and holds that ran out: both wait for someone here
    "/events": { n: (can("events.manage") ? (home?.waiting.length ?? 0) : 0) + (home?.holds.filter((e) => holdOver(e, today)).length ?? 0) },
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
  // on a phone: up to five tabs, or four and the rest under More
  const tabs = main.length > 5 ? main.slice(0, 4) : main;
  const rest = main.slice(tabs.length);

  // the server refuses the data as well; this only says so plainly when someone opens a saved link
  const here = [...EVERYDAY, ...ACCOUNTANT].find((n) => under(path, n.href)) ?? MAIN.find((n) => active(path, n.href));
  const allowed = !here || can(here.perm);

  const place = (
    <>
      <Mark size={28} />
      <span className="grow">
        <span className="who-name">{shortName(venue.name)}</span>
        <span className="who-sub">{venue.city}</span>
      </span>
    </>
  );
  const venueButton = venues.length > 1 ? (
    <button type="button" className="who" aria-haspopup="menu" aria-expanded={!!venueEl} onClick={(e) => setVenueEl(e.currentTarget)}>
      {place}
      <ChevronsUpDown size={14} className="faint" />
      <span className="sr-only">, switch venue</span>
    </button>
  ) : <div className="who">{place}</div>;
  return (
    <div className="shell">
      <aside className="side no-print">
        {venueButton}
        <button type="button" className="side-search" onClick={() => setSearch(true)}>
          <Search size={15} />
          <span className="grow">Search</span>
          <Kbd>{searchKey}</Kbd>
        </button>
        <nav aria-label="Main" className="side-nav">
          {main.map((n) => item(n))}
        </nav>
        <button type="button" className="who" aria-haspopup="menu" aria-expanded={!!userEl} onClick={(e) => setUserEl(e.currentTarget)}>
          <InitialsAvatar name={user.name} size={28} />
          <span className="grow">
            <span className="who-name">{user.name}</span>
            <span className="who-sub">{user.role}</span>
          </span>
        </button>
      </aside>

      <div className="shell-main">
        <header className="topbar no-print">
          <div className="grow">{venueButton}</div>
          <IconButton label="Search" onClick={() => setSearch(true)}>
            <Search size={20} />
          </IconButton>
          <IconButton label={`Account: ${user.name}`} aria-haspopup="menu" aria-expanded={!!userEl} onClick={(e) => setUserEl(e.currentTarget)}>
            <InitialsAvatar name={user.name} size={30} />
          </IconButton>
        </header>
        <PlanNotice />
        <main className="main">
          {/* keyed on the route so each page fades in, and on the venue so nothing of the other venue stays */}
          <div key={`${tenantId}${path}`} className="page-enter">
            {allowed ? children : (
              <div className="card">
                <h1 className="sr-only">{here.label}</h1>
                <EmptyState flat icon={LockKeyhole} title="This page is not part of your work" hint={`${user.role} accounts cannot open it. Ask the owner if you need it.`} action={<Button href="/">Go to Home</Button>} />
              </div>
            )}
          </div>
        </main>
      </div>

      <nav aria-label="Main" className="tabbar no-print">
        {tabs.map((n) => <Tab key={n.href} n={n} on={active(path, n.href)} />)}
        {rest.length > 0 && (
          <button type="button" className="tab" aria-haspopup="dialog" aria-expanded={sheet} aria-current={rest.some((n) => active(path, n.href)) || undefined} onClick={() => setSheet(true)}>
            <CircleEllipsis size={21} strokeWidth={1.75} />
            More
          </button>
        )}
      </nav>
      <Dialog open={!desktop && sheet} onClose={() => setSheet(false)} className="bottom-sheet" label="More">
        <div className="handle" />
        <div className="col gap-2">{rest.map((n) => item(n, true))}</div>
      </Dialog>

      <Menu anchor={venueEl} open={!!venueEl} onClose={() => setVenueEl(null)} label="Venues" className="venue-menu">
        {venues.map((v) => (
          <MenuItem key={v.id} checked={v.id === tenantId} onClick={() => (v.id === tenantId ? setVenueEl(null) : void api("/session/switch-venue", { method: "POST", body: { tenantId: v.id } }).then(() => window.location.assign("/")))}>
            <span className="grow">
              <span className="text-sm block">{v.name}</span>
              <span className="caption">{v.city} · {v.role}</span>
            </span>
            {v.id === tenantId && <Check size={16} />}
          </MenuItem>
        ))}
        <div className="menu-sep" />
        <MenuItem onClick={() => (setVenueEl(null), setAdding(true))}>
          <Plus size={16} /> Add another venue
        </MenuItem>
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
        <MenuItem onClick={() => (setUserEl(null), setAdding(true))}>
          <Building2 size={16} /> Add another venue
        </MenuItem>
        {service && (
          <MenuItem onClick={() => window.location.assign("/platform")}>
            <LayoutList size={16} /> All venues
          </MenuItem>
        )}
        <div className="menu-sep" />
        <MenuItem onClick={() => void api("/session/sign-out", { method: "POST", body: {} }).finally(() => window.location.assign("/login"))}>
          <LogOut size={16} /> Sign out
        </MenuItem>
      </Menu>
      {password && <PasswordDialog onClose={() => setPassword(false)} />}
      {adding && <AddVenueDialog onClose={() => setAdding(false)} />}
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
