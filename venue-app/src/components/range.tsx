"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useGet } from "@/lib/api";
import type { Period } from "@/lib/types";
import { addDays, bsToISO, fiscalYearLabel, fiscalYearStart, formatBS } from "@/shared/dates";
import { Button, IconButton } from "@/ui/button";
import { Popover } from "@/ui/overlay";
import { DateInput } from "./fields";
import css from "./range.module.css";
import { useSession, useVenue } from "./session";

export interface Range {
  from: string;
  to: string;
  label: string;
  /** The same length of time just before, for comparing */
  before: { from: string; to: string; label: string };
}

/** The chosen period lives in the address, so a report can be bookmarked or sent to someone */
export function useRange(initial: "month" | "year" = "month"): { range: Range | null; set: (from: string, to: string) => void; months: Period[] } {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const { today } = useSession();
  const months = useGet<Period[]>("/periods", { staleTime: 60_000 }).data;
  const year = fiscalYearStart(today);
  const qFrom = params.get("from");
  const qTo = params.get("to");
  const range = useMemo<Range | null>(() => {
    if (!months) return null;
    const now = months.find((m) => today >= m.start_date && today <= m.end_date);
    const from = qFrom ?? (initial === "year" ? bsToISO(year, 4, 1) : (now?.start_date ?? today));
    const to = qTo ?? (initial === "year" ? today : (now?.end_date ?? today));
    const m = months.find((x) => x.start_date === from && x.end_date === to);
    const yearStart = [year, year - 1, year - 2].find((y) => bsToISO(y, 4, 1) === from);
    const label = m ? m.label : yearStart !== undefined && (to === today || to === addDays(bsToISO(yearStart + 1, 4, 1), -1)) ? `Fiscal year ${fiscalYearLabel(yearStart)}${to === today ? " so far" : ""}` : `${formatBS(from)} – ${formatBS(to)}`;
    const prev = m && months.find((x) => x.end_date === addDays(from, -1));
    const days = Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
    // this month so far is compared with the same days of last month, not with all of it
    const cut = m && prev && to > today ? addDays(prev.start_date, Math.round((Date.parse(today) - Date.parse(from)) / 864e5)) : null;
    const before = prev
      ? { from: prev.start_date, to: cut && cut < prev.end_date ? cut : prev.end_date, label: cut && cut < prev.end_date ? `${prev.label.split(" ")[0]}, same days` : prev.label }
      : { from: addDays(from, -days - 1), to: addDays(from, -1), label: "Period before" };
    return { from, to, label, before };
  }, [initial, months, qFrom, qTo, today, year]);
  const set = (from: string, to: string) => {
    const q = new URLSearchParams(params);
    q.set("from", from);
    q.set("to", to);
    router.replace(`${path}?${q}`, { scroll: false });
  };
  return { range, set, months: months ?? [] };
}

/** `first`: it begins a line, so its left arrow lines up with the page edge */
export function RangePicker({ range, set, months, first }: { range: Range | null; set: (from: string, to: string) => void; months: Period[]; first?: boolean }) {
  const { today } = useSession();
  const { venue } = useVenue();
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [custom, setCustom] = useState<{ from: string; to: string } | null>(null);
  // focus moves into the list when it opens, and back to the button once a period is chosen
  const inside = useRef<HTMLDivElement>(null);
  const isCustom = !!custom;
  useEffect(() => {
    if (el) requestAnimationFrame(() => (inside.current?.querySelector<HTMLElement>("[aria-current=true]") ?? inside.current?.querySelector<HTMLElement>("button"))?.focus());
  }, [el, isCustom]);
  if (!range) return <Button disabled>Loading…</Button>;
  const i = months.findIndex((m) => m.start_date === range.from && m.end_date === range.to);
  const close = () => (setEl(null), setCustom(null));
  // Escape or a press outside while a calendar is open closes only the calendar, not the typed dates
  const dismiss = () => {
    if (!inside.current?.querySelector(":popover-open")) close();
  };
  const pick = (from: string, to: string) => (set(from, to), el?.focus(), close());
  const y = fiscalYearStart(today);
  const yearFrom = bsToISO(y, 4, 1);
  const start = venue && venue.books_open_date > yearFrom ? venue.books_open_date : yearFrom;
  return (
    <div className={`flex items-center${i >= 0 ? ` ${css.arrows}` : ""}${first ? ` ${css.first}` : ""}`}>
      {i >= 0 && <IconButton small label="Month before" disabled={!months[i + 1]} onClick={() => set(months[i + 1].start_date, months[i + 1].end_date)}><ChevronLeft size={18} /></IconButton>}
      <Button onClick={(e) => (el ? close() : setEl(e.currentTarget))} icon={<CalendarDays size={15} />} aria-haspopup="dialog" className="is-period">{range.label}</Button>
      {i >= 0 && <IconButton small label="Month after" disabled={i === 0} onClick={() => set(months[i - 1].start_date, months[i - 1].end_date)}><ChevronRight size={18} /></IconButton>}
      <Popover open={!!el} anchor={el} onClose={dismiss} place="bottom-end" className={css.pop}>
        {custom ? (
          <div ref={inside} className={`col gap-12 ${css.custom}`}>
            <DateInput label="From" value={custom.from} onChange={(from) => setCustom({ ...custom, from })} quick="none" />
            <DateInput label="To" value={custom.to} min={custom.from} onChange={(to) => setCustom({ ...custom, to })} quick="none" />
            <Button variant="primary" disabled={custom.from > custom.to} onClick={() => pick(custom.from, custom.to)}>Show</Button>
          </div>
        ) : (
          <div ref={inside} className={css.list}>
            <Item label={`This fiscal year so far`} note={fiscalYearLabel(y)} on={range.to === today && range.from === yearFrom} run={() => pick(yearFrom, today)} />
            <Item label="Custom dates…" run={() => setCustom({ from: range.from < start ? start : range.from, to: range.to > today ? today : range.to })} />
            <div className={`caption ${css.group}`}>Months</div>
            {months.map((m) => <Item key={m.id} label={m.label} on={m.start_date === range.from && m.end_date === range.to} note={m.status === "closed" ? "Closed" : undefined} run={() => pick(m.start_date, m.end_date)} />)}
          </div>
        )}
      </Popover>
    </div>
  );
}
function Item({ label, note, on, run }: { label: string; note?: string; on?: boolean; run: () => void }) {
  return (
    <button type="button" onClick={run} aria-current={on || undefined} className={`menu-item ${css.item}`}>
      {label}
      {note && <span className={`ghost ${css.note}`}>{note}</span>}
    </button>
  );
}
