"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, fmtDate, fromISO, MONTHS, toISO, todayISO } from "@/lib/availability";

type Props = {
  value?: string;
  onChange: (iso: string) => void;
  min?: string;
  /** Days that cannot be picked, such as fully booked ones. */
  isUnavailable?: (iso: string) => boolean;
  unavailableLabel?: string;
};

const WEEK = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

/** A month grid with roving focus: arrows move by day and week, Page Up and Page Down by month. */
export default function Calendar({ value, onChange, min, isUnavailable, unavailableLabel = "Booked" }: Props) {
  const today = todayISO();
  const [focus, setFocus] = useState(value ?? (min && min > today ? min : today));
  const [view, setView] = useState(() => { const d = fromISO(focus); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    // Keep the focused day's month in view, and move real focus only after a key press.
    const d = fromISO(focus);
    if (d.getMonth() !== view.getMonth() || d.getFullYear() !== view.getFullYear()) setView(new Date(d.getFullYear(), d.getMonth(), 1));
    if (moved.current) grid.current?.querySelector<HTMLElement>(`[data-iso="${focus}"]`)?.focus();
  }, [focus, view]);

  useEffect(() => { grid.current?.querySelector<HTMLElement>(`[data-iso="${focus}"]`)?.focus({ preventScroll: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const blocked = (iso: string) => (min ? iso < min : false) || !!isUnavailable?.(iso);
  const first = view.getDay();
  const count = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const days = Array.from({ length: count }, (_, i) => toISO(new Date(view.getFullYear(), view.getMonth(), i + 1)));
  const canBack = !min || toISO(new Date(view.getFullYear(), view.getMonth(), 0)) >= min;
  const shiftMonth = (n: number) => {
    const d = fromISO(focus);
    const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
    const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    let iso = toISO(new Date(t.getFullYear(), t.getMonth(), Math.min(d.getDate(), last)));
    if (min && iso < min) iso = min;
    setFocus(iso);
    setView(new Date(t.getFullYear(), t.getMonth(), 1));
  };

  const onKey = (e: React.KeyboardEvent) => {
    const map: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key in map) {
      e.preventDefault();
      const next = addDays(focus, map[e.key]);
      if (!min || next >= min) { moved.current = true; setFocus(next); }
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault(); moved.current = true; shiftMonth(e.key === "PageUp" ? -1 : 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault(); if (!blocked(focus)) onChange(focus);
    }
  };

  return (
    <div className="cal">
      <div className="cal-head">
        <button type="button" className="icon-btn" aria-label="Previous month" disabled={!canBack} onClick={() => shiftMonth(-1)}>
          <ChevronLeft size={16} strokeWidth={1.5} aria-hidden />
        </button>
        <span className="cal-title" aria-live="polite">{MONTHS[view.getMonth()]} {view.getFullYear()}</span>
        <button type="button" className="icon-btn" aria-label="Next month" onClick={() => shiftMonth(1)}>
          <ChevronRight size={16} strokeWidth={1.5} aria-hidden />
        </button>
      </div>
      <div className="cal-grid" role="grid" ref={grid} onKeyDown={onKey}>
        {WEEK.map((w) => <span key={w} className="cal-wd" aria-hidden>{w}</span>)}
        {Array.from({ length: first }, (_, i) => <span key={`b${i}`} />)}
        {days.map((iso) => {
          const off = blocked(iso);
          const booked = !(min && iso < min) && off;
          return (
            <button
              key={iso}
              type="button"
              data-iso={iso}
              tabIndex={iso === focus ? 0 : -1}
              aria-pressed={iso === value}
              aria-disabled={off || undefined}
              aria-label={`${fmtDate(iso)}${booked ? `, ${unavailableLabel.toLowerCase()}` : ""}`}
              className={`cal-day${iso === today ? " is-today" : ""}${booked ? " is-booked" : ""}`}
              onClick={() => { if (!off) { setFocus(iso); onChange(iso); } }}
            >
              {fromISO(iso).getDate()}
            </button>
          );
        })}
      </div>
      {isUnavailable && <p className="cal-note"><span className="cal-day is-booked" aria-hidden>8</span>{unavailableLabel}</p>}
    </div>
  );
}
