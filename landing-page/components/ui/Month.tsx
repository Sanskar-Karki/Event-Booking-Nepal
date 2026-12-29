"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Step from "@/components/ui/Step";
import { DAYS_AHEAD } from "@/lib/availability";
import { BS_MONTHS, WEEKDAYS, addDays, adShort, bsDay, daysOf, monthFrom, monthName, monthNameAD, monthOf, todayISO, weekday } from "@/lib/dates";

/**
 * One Nepali month, from today to a year ahead. The arrow keys go by day and week, Page Up and Page Down by month.
 * Render it in the browser only: which day is today is not known when the page is built.
 */
export default function Month({ value, onPick, day, autoFocus = false }: {
  value: string;
  onPick: (iso: string) => void;
  /** What a day shows under its number, and the same in words */
  day?: (iso: string) => { mark: React.ReactNode; words: string };
  autoFocus?: boolean;
}) {
  const today = todayISO();
  const last = addDays(today, DAYS_AHEAD - 1);
  // The day the keyboard is on. The month on show is the one it lies in.
  const [on, setOn] = useState(value || today);
  const [shown, setShown] = useState(value);
  if (value !== shown) { setShown(value); if (value) setOn(value); }
  const grid = useRef<HTMLDivElement>(null);
  const byKey = useRef(autoFocus);
  const month = monthOf(on);
  const before = monthFrom(month, -1), after = monthFrom(month, 1);
  const go = (iso: string) => setOn(iso < today ? today : iso > last ? last : iso);
  const turn = (to?: typeof month) => { if (to) go(addDays(to.first, Math.min(bsDay(on), to.days) - 1)); };

  useEffect(() => {
    if (byKey.current) grid.current?.querySelector<HTMLElement>("[tabindex='0']")?.focus({ preventScroll: true });
    byKey.current = false;
  }, [on]);

  const onKey = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (step === undefined && e.key !== "PageUp" && e.key !== "PageDown") return;
    e.preventDefault();
    byKey.current = true;
    if (step !== undefined) go(addDays(on, step));
    else turn(e.key === "PageUp" ? before : after);
  };

  return (
    <div className="month">
      <div className="month-head">
        <Step label="Previous month" end={month.first <= today} onClick={() => turn(before)}><ChevronLeft size={20} strokeWidth={1.5} aria-hidden /></Step>
        <p className="month-name" aria-live="polite">{monthName(month)} <small>{monthNameAD(month)}</small></p>
        <Step label="Next month" end={!after || after.first > last} onClick={() => turn(after)}><ChevronRight size={20} strokeWidth={1.5} aria-hidden /></Step>
      </div>
      <div className="month-days" ref={grid} role="group" aria-label={monthName(month)} onKeyDown={onKey}>
        {WEEKDAYS.map((w) => <span key={w} className="month-dow" aria-hidden>{w.slice(0, 1)}</span>)}
        {daysOf(month).map((iso, i) => {
          const out = iso < today || iso > last;
          const more = out ? undefined : day?.(iso);
          return (
            <button
              key={iso}
              type="button"
              className="day"
              style={i ? undefined : { gridColumnStart: weekday(iso) + 1 }}
              disabled={out}
              tabIndex={iso === on ? 0 : -1}
              aria-pressed={iso === value}
              aria-current={iso === today ? "date" : undefined}
              onClick={() => { setOn(iso); onPick(iso); }}
            >
              {/* read out as "Sunday 19 Poush, 3 Jan, free all day" */}
              <span className="day-num">
                <span><span className="sr-only">{WEEKDAYS[weekday(iso)]} </span>{bsDay(iso)}<span className="sr-only"> {BS_MONTHS[month.m - 1]}, </span></span>
                <small>{+iso.slice(8)}<span className="sr-only"> {adShort(iso).split(" ")[1]}{more && `, ${more.words}`}</span></small>
              </span>
              {more?.mark}
            </button>
          );
        })}
      </div>
    </div>
  );
}
