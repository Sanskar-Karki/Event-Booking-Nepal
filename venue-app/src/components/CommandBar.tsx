"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { BookOpen, CalendarDays, PartyPopper, ReceiptText, ScrollText, Search, Truck, X, type LucideIcon } from "lucide-react";
import { useGet } from "@/lib/api";
import { formatADLong, formatBS, rs } from "@/lib/format";
import type { SearchResult } from "@/lib/types";
import { addDays, adSpan, BS_MONTHS, bsMonthDays, bsToISO } from "@/shared/dates";
import { readDates } from "@/shared/read-date";
import { Dialog } from "@/ui/overlay";
import { useSlow } from "./fields";
import { dots, Kbd } from "./kit";
import { ACCOUNTANT, EVERYDAY, MAIN, RECORD } from "./nav";
import { usePanel } from "./record/panel";
import { useSession } from "./session";

interface Hit {
  key: string;
  icon: LucideIcon;
  title: string;
  detail?: string;
  right?: string;
  run: () => void;
}
interface Group {
  name: string;
  hits: Hit[];
}

/** Find anything, go anywhere, start anything: one box */
export function CommandBar({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} className="dialog-wide dialog-top command" label="Search">
      <Body onClose={onClose} />
    </Dialog>
  );
}

function Body({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const panel = usePanel();
  const { can, today } = useSession();
  const id = useId();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const slow = useSlow(q.trim(), 140);
  const finds = can("events.view");
  const { data, isFetching } = useGet<SearchResult>(finds && slow.length > 1 ? `/search?q=${encodeURIComponent(slow)}` : null);
  const list = useRef<HTMLDivElement>(null);
  const go = (href: string) => () => (onClose(), router.push(href));
  const then = (run: () => void) => () => (onClose(), run());
  const low = q.trim().toLowerCase().replace(/\s+/g, " ");
  // every typed word starts one of theirs, in any order: "new event" finds New booking, and a family's name
  // does not bring up every action with those letters inside
  const match = (...words: string[]) => {
    const all = ` ${words.join(" ").toLowerCase()}`;
    return low.split(" ").every((w) => all.includes(` ${w}`));
  };
  const found = slow.length > 1 && data && low ? data : null;

  const groups: Group[] = [
    {
      name: "Calendar",
      hits: (low ? readDates(low, today) : []).map(({ day, month: [y, m] }): Hit => {
        const first = bsToISO(y, m, 1);
        return day
          ? { key: day, icon: CalendarDays, title: formatBS(day), detail: `${formatADLong(day)} · every hall that day`, run: then(() => panel.day(day)) }
          : { key: first, icon: CalendarDays, title: `${BS_MONTHS[m - 1]} ${y}`, detail: `${adSpan(first, addDays(first, bsMonthDays(y, m) - 1))} · the whole month`, run: go(`/calendar?m=${y}-${String(m).padStart(2, "0")}`) };
      }),
    },
    { name: "Actions", hits: RECORD.filter((r) => can(r.perm) && match(r.label, r.also)).map((r): Hit => ({ key: r.flow, icon: r.icon, title: r.label, detail: r.hint, run: then(() => panel.record(r.flow)) })) },
    { name: "Go to", hits: [...MAIN, ...(low ? [...EVERYDAY, ...ACCOUNTANT] : [])].filter((n) => can(n.perm) && match(n.label)).map((n): Hit => ({ key: n.href, icon: n.icon, title: n.label, detail: "answer" in n ? String(n.answer) : undefined, run: go(n.href) })) },
    { name: "Bookings", hits: found?.events.map((e): Hit => ({ key: `e${e.id}`, icon: PartyPopper, title: e.customer_name, detail: `${e.event_type} · ${formatBS(e.event_date)} · ${e.booking_ref}`, run: go(`/events/${e.id}`) })) ?? [] },
    { name: "Suppliers", hits: found?.suppliers.map((s): Hit => ({ key: `s${s.id}`, icon: Truck, title: s.name, detail: s.phone, run: go(`/suppliers/${s.id}`) })) ?? [] },
    { name: "Bills", hits: found?.bills.map((b): Hit => ({ key: `b${b.id}`, icon: ReceiptText, title: b.bill_no, detail: b.supplier, right: rs(b.total), run: then(() => panel.bill(b.id)) })) ?? [] },
    { name: "Transactions", hits: found?.entries.map((e): Hit => ({ key: `t${e.id}`, icon: ScrollText, title: e.narration, detail: `${e.number} · ${formatBS(e.entry_date)}`, right: rs(e.amount), run: then(() => panel.entry(e.id)) })) ?? [] },
    { name: "Accounts", hits: found?.accounts.map((a): Hit => ({ key: `a${a.id}`, icon: BookOpen, title: a.name, detail: `Ledger · ${a.code}`, run: go(`/reports/ledger?account=${a.id}`) })) ?? [] },
  ].filter((g) => g.hits.length > 0);
  const hits = groups.flatMap((g) => g.hits);
  const sel = Math.min(at, hits.length - 1);
  const chosen = hits[sel];
  const waiting = finds && low.length > 1 && (isFetching || slow !== q.trim());
  useEffect(() => {
    list.current?.querySelector("[data-active=true]")?.scrollIntoView({ block: "nearest" });
  }, [sel]);
  return (
    <div
      onKeyDown={(e) => {
        if (e.key === "ArrowDown") (e.preventDefault(), setAt(Math.min(sel + 1, hits.length - 1)));
        if (e.key === "ArrowUp") (e.preventDefault(), setAt(Math.max(sel - 1, 0)));
        if (e.key === "Enter") (e.preventDefault(), chosen?.run());
      }}
    >
      <div className="command-input">
        <Search size={18} className="faint" aria-hidden />
        <input
          autoFocus
          data-autofocus
          value={q}
          onChange={(e) => (setQ(e.target.value), setAt(0))}
          placeholder={can("books.view") ? "Family, supplier, bill or date" : finds ? "Family, phone or date" : "A date, like 15 magh"}
          aria-label="Search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={hits.length > 0}
          aria-controls={hits.length ? `${id}-list` : undefined}
          aria-activedescendant={chosen ? `${id}-${chosen.key}` : undefined}
          autoComplete="off"
          spellCheck={false}
        />
        <button type="button" className="command-close" onClick={onClose}><Kbd>Esc</Kbd><X size={18} /><span className="sr-only">Close search</span></button>
      </div>
      {hits.length > 0 ? (
        <div ref={list} id={`${id}-list`} role="listbox" aria-label="Results" className="command-list">
          {groups.map((g) => (
            <div key={g.name} role="group" aria-label={g.name}>
              <div className="combo-group" aria-hidden>{g.name}</div>
              {g.hits.map((h) => (
                <button key={h.key} type="button" id={`${id}-${h.key}`} role="option" aria-selected={h === chosen} data-active={h === chosen} tabIndex={-1} onMouseMove={() => setAt(hits.indexOf(h))} onClick={h.run} className="combo-opt">
                  <h.icon size={16} strokeWidth={1.75} className="faint" />
                  <span className="grow">
                    <span className="truncate" title={h.title}>{h.title}</span>
                    {h.detail && <span className="caption truncate">{dots(h.detail)}</span>}
                  </span>
                  {h.right && <span className="num text-xs muted">{h.right}</span>}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <p className="command-none" role="status">{waiting ? "Searching…" : `Nothing found for “${q.trim()}”`}</p>
      )}
    </div>
  );
}
