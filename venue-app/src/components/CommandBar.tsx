"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "@/ui/overlay";
import { BookOpen, PartyPopper, ReceiptText, ScrollText, Search, Truck, type LucideIcon } from "lucide-react";
import { useGet } from "@/lib/api";
import type { SearchResult } from "@/lib/types";
import { formatBS } from "@/shared/dates";
import { rs } from "@/shared/money";
import { useSlow } from "./fields";
import { Kbd } from "./kit";
import { usePanel } from "./record/panel";
import { useSession } from "./session";
import { MAIN, RECORD, SETUP } from "./Shell";

interface Hit {
  key: string;
  group: string;
  icon: LucideIcon;
  title: string;
  detail?: string;
  right?: string;
  run: () => void;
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
  const { can } = useSession();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const slow = useSlow(q.trim(), 140);
  const { data, isFetching } = useGet<SearchResult>(slow.length > 1 ? `/search?q=${encodeURIComponent(slow)}` : null);
  const list = useRef<HTMLDivElement>(null);
  const go = (href: string) => () => (onClose(), router.push(href));
  const low = q.trim().toLowerCase();
  const match = (...s: string[]) => !low || s.some((x) => x.toLowerCase().includes(low));
  const hits: Hit[] = [
    ...(slow.length > 1 && data
      ? [
          ...data.events.map((e): Hit => ({ key: `e${e.id}`, group: "Events", icon: PartyPopper, title: e.customer_name, detail: `${e.event_type} · ${formatBS(e.event_date)} · ${e.booking_ref}`, run: go(`/events/${e.id}`) })),
          ...data.suppliers.map((s): Hit => ({ key: `s${s.id}`, group: "Suppliers", icon: Truck, title: s.name, detail: s.phone, run: go(`/suppliers/${s.id}`) })),
          ...data.bills.map((b): Hit => ({ key: `b${b.id}`, group: "Bills", icon: ReceiptText, title: b.bill_no, detail: b.supplier, right: rs(b.total), run: () => (onClose(), panel.bill(b.id)) })),
          ...data.entries.map((e): Hit => ({ key: `t${e.id}`, group: "Transactions", icon: ScrollText, title: e.narration, detail: `${e.number} · ${formatBS(e.entry_date)}`, right: rs(e.amount), run: () => (onClose(), panel.entry(e.id)) })),
          ...data.accounts.map((a): Hit => ({ key: `a${a.id}`, group: "Accounts", icon: BookOpen, title: a.name, detail: `Ledger · ${a.code}`, run: go(`/reports/ledger?account=${a.id}`) })),
        ]
      : []),
    ...RECORD.filter((r) => can(r.perm) && match(r.label, r.hint)).map((r): Hit => ({ key: r.flow, group: "Record", icon: r.icon, title: r.label, detail: r.hint, run: () => (onClose(), panel.record(r.flow)) })),
    ...[...MAIN, ...SETUP].filter((n) => can(n.perm) && match(n.label)).map((n): Hit => ({ key: n.href, group: "Go to", icon: n.icon, title: n.label, run: go(n.href) })),
  ];
  const sel = Math.min(at, hits.length - 1);
  useEffect(() => {
    list.current?.querySelector("[data-active=true]")?.scrollIntoView({ block: "nearest" });
  }, [sel]);
  return (
    <div
      onKeyDown={(e) => {
        if (e.key === "ArrowDown") (e.preventDefault(), setAt(Math.min(sel + 1, hits.length - 1)));
        if (e.key === "ArrowUp") (e.preventDefault(), setAt(Math.max(sel - 1, 0)));
        if (e.key === "Enter") (e.preventDefault(), hits[sel]?.run());
      }}
    >
      <div className="command-input">
        <Search size={18} className="faint" />
        <input autoFocus data-autofocus value={q} onChange={(e) => (setQ(e.target.value), setAt(0))} placeholder="Customer, supplier, bill, voucher or action" aria-label="Search" role="combobox" aria-expanded aria-controls="hits" aria-activedescendant={hits[sel] ? `hit-${hits[sel].key}` : undefined} />
        <Kbd>Esc</Kbd>
      </div>
      <div ref={list} id="hits" role="listbox" className="command-list">
        {hits.map((h, i) => (
          <div key={h.key}>
            {h.group !== hits[i - 1]?.group && <div className="combo-group">{h.group}</div>}
            <button type="button" id={`hit-${h.key}`} role="option" aria-selected={i === sel} data-active={i === sel} tabIndex={-1} onMouseMove={() => setAt(i)} onClick={h.run} className="combo-opt">
              <h.icon size={16} strokeWidth={1.75} className="faint" />
              <span className="grow">
                <span className="truncate" style={{ display: "block" }}>{h.title}</span>
                {h.detail && <span className="caption truncate" style={{ display: "block" }}>{h.detail}</span>}
              </span>
              {h.right && <span className="num text-xs muted">{h.right}</span>}
            </button>
          </div>
        ))}
        {!hits.length && <p className="text-sm muted center" style={{ padding: "40px 0" }}>{isFetching || slow !== q.trim() ? "Searching…" : `Nothing found for “${q}”`}</p>}
      </div>
    </div>
  );
}
