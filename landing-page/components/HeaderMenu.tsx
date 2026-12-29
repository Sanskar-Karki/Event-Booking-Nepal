"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Menu, X } from "lucide-react";
import type { Item } from "./Header";
import ThemeToggle from "./ThemeToggle";

/** The links of the header on phones and tablets */
export default function HeaderMenu({ links }: { links: Item[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="menu" ref={box}>
      <button ref={button} type="button" className="icon-btn" aria-expanded={open} aria-controls="menu-panel" aria-label="Menu" onClick={() => setOpen((o) => !o)}>
        {open ? <X size={20} strokeWidth={1.5} aria-hidden /> : <Menu size={20} strokeWidth={1.5} aria-hidden />}
      </button>
      {open && (
        <nav id="menu-panel" className="menu-panel" aria-label="Main">
          {links.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)}>
              {l.label}<ArrowRight size={16} strokeWidth={1.5} aria-hidden />
            </Link>
          ))}
          <ThemeToggle words />
        </nav>
      )}
    </div>
  );
}
