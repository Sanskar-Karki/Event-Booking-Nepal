"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Building2, KeyRound, LogOut, Moon, Sun } from "lucide-react";
import { api } from "@/lib/api";
import type { Person } from "@/server/core/auth";
import { Menu, MenuItem } from "@/ui/overlay";
import { Mark } from "./Door";
import { InitialsAvatar } from "./kit";
import { PasswordDialog } from "./PasswordDialog";
import { useTheme } from "./theme";
import css from "./TeamShell.module.css";

/** The frame of the team's own pages: no venue is open here, so there is no sidebar with one */
export function TeamShell({ person, atVenue, children }: { person: Person; atVenue: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [password, setPassword] = useState(false);
  const [theme, toggleTheme] = useTheme();
  return (
    <>
      <header className={`${css.bar} no-print`}>
        <Link href="/platform" className={css.brand}>
          <Mark size={28} />
          <span>Sewa <span className="muted">for the team</span></span>
        </Link>
        <button type="button" className={css.me} aria-haspopup="menu" aria-expanded={!!el} onClick={(e) => setEl(e.currentTarget)}>
          <span className="hide-phone">{person.name}</span>
          <span className="sr-only">, account</span>
          <InitialsAvatar name={person.name} size={30} />
        </button>
      </header>
      <main className="main">
        <div key={path} className="page-enter">{children}</div>
      </main>
      <Menu anchor={el} open={!!el} onClose={() => setEl(null)} place="bottom-end" label="Account">
        <div className="menu-head">
          <div className="text-sm strong">{person.name}</div>
          <div className="caption">The team behind Sewa</div>
        </div>
        <MenuItem onClick={() => (setEl(null), setPassword(true))}>
          <KeyRound size={16} /> Change password
        </MenuItem>
        <MenuItem onClick={toggleTheme}>
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />} {theme === "dark" ? "Light mode" : "Dark mode"}
        </MenuItem>
        {atVenue && (
          <MenuItem onClick={() => window.location.assign("/")}>
            <Building2 size={16} /> Go to my venue
          </MenuItem>
        )}
        <div className="menu-sep" />
        <MenuItem onClick={() => void api("/session/sign-out", { method: "POST", body: {} }).finally(() => window.location.assign("/login"))}>
          <LogOut size={16} /> Sign out
        </MenuItem>
      </Menu>
      {password && <PasswordDialog onClose={() => setPassword(false)} />}
    </>
  );
}
