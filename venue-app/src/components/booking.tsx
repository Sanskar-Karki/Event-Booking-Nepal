"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { useSave } from "@/lib/api";
import { formatBSShort, rs } from "@/lib/format";
import { halfStates, inTheWay, lapsed, type SlotState } from "@/lib/register";
import type { CalendarBooking, CalendarData, Hall } from "@/lib/types";
import { HALVES, hallPrice, halvesOf, SHIFTS, type Half, type Shift } from "@/shared/slots";
import type { EventStatus } from "@/shared/types";
import { Button } from "@/ui/button";
import css from "./booking.module.css";
import { Choice, Field, moveRadio, Switchy, TextInput } from "./fields";
import { Day, Two } from "./kit";
import { usePanel } from "./record/panel";
import { useSession } from "./session";
import { toast } from "./Toaster";

// What the calendar, the booking form and the booking page share.

/** Morning and evening of one hall: filled is booked, dashed is on hold, empty is free. Grey was booked, and is not any more. */
export function Halves({ morning, evening }: { morning: SlotState | "off"; evening: SlotState | "off" }) {
  return (
    <span className={css.halves} aria-hidden>
      <i data-s={morning} />
      <i data-s={evening} />
    </span>
  );
}

/** A booking's time, as the mark and in words */
export function Time({ shift, held, off, free, words = true }: { shift: string; held?: boolean; /** Cancelled: the time is not taken */ off?: boolean; /** Nobody has it */ free?: boolean; words?: boolean }) {
  const taken = halvesOf(shift);
  const state = (h: Half) => (free || !taken.includes(h) ? "free" : off ? "off" : held ? "held" : "booked");
  return (
    <span className={css.time}>
      <Halves morning={state("Morning")} evening={state("Evening")} />
      {words && (shift || "Time not set")}
    </span>
  );
}

/** The last day of a hold, or the day it ran out */
export function HoldDay({ e, today, className = "" }: { e: { hold_until: string | null }; today: string; className?: string }) {
  return e.hold_until ? <div className={`caption ${className}`}>{e.hold_until < today ? "on" : "until"} <Day date={e.hold_until} /></div> : null;
}

/** The second line of a booking in a list: when in the day, where, and what for */
export function When({ e }: { e: { shift: string; hall: string; event_type: string; status: EventStatus } }) {
  const place = [e.shift, e.hall].filter(Boolean).join(" · ");
  const all = [place, e.event_type].filter(Boolean).join(" · ");
  return (
    <span className={css.when}>
      <span className={css.whenMark}><Time shift={e.shift} held={e.status === "tentative"} off={e.status === "cancelled"} words={false} /></span>
      <span title={all}>{place || e.event_type}{place && <span className={css.type}> · {e.event_type}</span>}</span>
    </span>
  );
}

export function TimePicker({ value, onChange, error }: { value: string; onChange: (v: Shift) => void; error?: string }) {
  return <Choice<string> label="Time" value={value} onChange={(v) => onChange(v as Shift)} error={error} options={SHIFTS.map((s) => ({ value: s, label: <Time shift={s} /> }))} />;
}

const guestsText = (h: Hall) => (h.capacity ? `up to ${h.capacity.toLocaleString("en-IN")} guests` : h.kind);

/** The venue's halls for one day and time: what each costs, and who has it if it is gone */
export function HallPicker({ data, day, shift, value, onChange, guests, except, error }: { data: CalendarData | undefined; day: string; shift: string; value: number | null; onChange: (id: number) => void; guests: number; except?: number; error?: string }) {
  const { can } = useSession();
  const halls = data?.halls.filter((h) => h.active || h.id === value) ?? [];
  const wedding = !!data?.days.some((d) => d.day === day && d.wedding);
  const extra = wedding ? (data?.weddingExtraBp ?? 0) : 0;
  const rows = halls.map((h) => ({ h, b: inTheWay(data!.bookings, day, h.id, shift, data!.today, except) }));
  const none = rows.length > 0 && rows.every((r) => r.b);
  const other = shift === "Morning" ? "Evening" : "Morning";
  const elsewhere = none && shift !== "Whole day" ? halls.filter((h) => !inTheWay(data!.bookings, day, h.id, other, data!.today, except)).length : 0;
  const first = rows.find((r) => !r.b)?.h.id;
  return (
    <Field label="Hall" error={error} hint={wedding && extra > 0 && can("events.view") ? `Wedding date, ${extra / 100}% added` : undefined} help={none ? `Every hall is taken${elsewhere ? `, but ${elsewhere === 1 ? "one is" : `${elsewhere} are`} free in the ${other.toLowerCase()}` : " that day"}` : undefined}>
      <div role="radiogroup" aria-label="Hall" className={css.halls} data-bad={!!error || undefined} onKeyDown={moveRadio}>
        {rows.map(({ h, b }) => {
          const on = h.id === value;
          const over = !!h.capacity && guests > h.capacity;
          return (
            <button key={h.id} type="button" role="radio" aria-checked={on} disabled={!!b && !on} tabIndex={on || (!value && h.id === first) ? 0 : -1} className={css.hall} onClick={() => onChange(h.id)}>
              <span className={css.pick} aria-hidden />
              <span>
                <span className={`${css.hallName} truncate`}>{h.name}</span>
                <span className={`${css.hallSub}${over ? ` ${css.over}` : ""}`}>{guestsText(h)}</span>
              </span>
              <span className={css.hallRight}>
                {b ? (
                  <>
                    <span className="truncate" style={{ maxWidth: 170 }}>{b.customer_name}</span>
                    <span className={css.hallSub}>{b.status === "tentative" ? (b.hold_until ? `on hold until ${formatBSShort(b.hold_until)}` : "on hold") : "has it"}</span>
                  </>
                ) : (
                  hallPrice(h, shift, extra) > 0 && <span className="num">{rs(hallPrice(h, shift, extra))}</span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </Field>
  );
}

// ---------- one day ----------

interface Slot {
  time: Shift;
  b?: CalendarBooking;
}
/** A hall's day in one or two parts. A booking for the whole day is one. */
export function slotsOf(data: CalendarData, day: string, hallId: number): Slot[] {
  const whole = inTheWay(data.bookings, day, hallId, "Morning", data.today);
  if (whole && halvesOf(whole.shift).length === 2) return [{ time: "Whole day", b: whole }];
  return HALVES.map((h) => ({ time: h, b: inTheWay(data.bookings, day, hallId, h, data.today) }));
}
export const endedOn = (data: CalendarData, day: string, hallId: number) => data.bookings.filter((b) => b.event_date === day && b.hall_id === hallId && lapsed(b, data.today));

const about = (b: CalendarBooking) => [b.event_type, b.guests ? `${b.guests.toLocaleString("en-IN")} guests` : ""].filter(Boolean).join(" · ");

/** Every hall on one day: who has it, or its price and a way to book it */
export function DayHalls({ data, day }: { data: CalendarData; day: string }) {
  const { can } = useSession();
  const panel = usePanel();
  const open = day >= data.today && can("bookings.add");
  const wedding = data.days.some((d) => d.day === day && d.wedding);
  const extra = wedding ? data.weddingExtraBp : 0;
  const loose = data.bookings.filter((b) => b.event_date === day && b.hall_id === null);
  return (
    <div className={css.day}>
      {data.halls.map((h) => (
        <section key={h.id} className={css.dayHall} aria-label={h.name}>
          <div className={css.dayHead}>
            <h3>{h.name}</h3>
            <span className="caption">{guestsText(h)}</span>
          </div>
          {slotsOf(data, day, h.id).map(({ time, b }) =>
            b ? (
              <Booked key={time} b={b} time={time} data={data} />
            ) : (
              <div key={time} className={css.slot} data-free={open || undefined}>
                <span className={css.slotTime}><Time shift={time} free /></span>
                <span className="text-sm muted num">{day < data.today ? "Was free" : hallPrice(h, time, extra) > 0 ? rs(hallPrice(h, time, extra)) : "Free"}</span>
                {open && h.active && (
                  <Button size="sm" aria-label={`Book ${h.name}, ${time.toLowerCase()}`} onClick={() => panel.record("event", { date: day, hallId: h.id, shift: time })}>
                    Book
                  </Button>
                )}
              </div>
            ),
          )}
          {endedOn(data, day, h.id).map((b) => <Booked key={b.id} b={b} time={b.shift} data={data} />)}
        </section>
      ))}
      {loose.length > 0 && (
        <section className={css.dayHall} aria-label="No hall chosen">
          <div className={css.dayHead}><h3>No hall chosen</h3></div>
          {loose.map((b) => <Booked key={b.id} b={b} time={b.shift} data={data} />)}
        </section>
      )}
      {!data.halls.length && !loose.length && <p className="text-sm muted">Nothing is booked on this day</p>}
    </div>
  );
}

function Booked({ b, time, data }: { b: CalendarBooking; time: string; data: CalendarData }) {
  const { can } = useSession();
  const money = can("events.view");
  const ended = lapsed(b, data.today);
  const state = ended ? `hold ended ${formatBSShort(b.hold_until!)}` : b.status === "tentative" ? (b.hold_until ? `on hold until ${formatBSShort(b.hold_until)}` : "on hold") : "";
  const body = (
    <>
      <span className={css.slotTime}><Time shift={time} held={b.status === "tentative"} /></span>
      <Two top={b.customer_name} bottom={[about(b), state].filter(Boolean).join(" · ")} />
      {money ? (
        <span className={css.slotEnd}>
          {!ended && b.total > 0 && <span className="num">{b.due > 0 ? `${rs(b.due)} left` : "Paid"}</span>}
          <ChevronRight size={16} className="faint" aria-hidden />
        </span>
      ) : (
        <span />
      )}
      {!money && <span className={css.kitchen}>{mealLines(b, data).map((t) => <span key={t}>{t}</span>)}</span>}
    </>
  );
  return money ? <Link href={`/events/${b.id}`} className={css.slot}>{body}</Link> : <div className={css.slot}>{body}</div>;
}

/** What the kitchen needs to know about one booking: the menu, the dishes in it, and the notes */
export const mealLines = (b: CalendarBooking, data: CalendarData): string[] => [b.food ? b.menu || "Menu not chosen yet" : "No food from us", data.menus.find((m) => m.name === b.menu)?.details ?? "", b.notes].filter(Boolean);

/** Whether the day is a wedding date, and a note everyone sees */
export function DayMarks({ data, day }: { data: CalendarData; day: string }) {
  const { can } = useSession();
  const { settled } = usePanel();
  const { save, saving, error } = useSave();
  const mark = data.days.find((d) => d.day === day);
  const [typed, setTyped] = useState<string | null>(null);
  const note = typed ?? mark?.note ?? "";
  const put = async (wedding: boolean, words: string) => {
    const ok = await save("PUT", "/calendar/day", { day, wedding, note: words });
    if (ok) (setTyped(null), settled());
    return ok;
  };
  if (!can("bookings.add")) return mark?.note ? <p className="text-sm muted">{mark.note}</p> : null;
  return (
    <div className="col gap-16">
      <Switchy on={!!mark?.wedding} onChange={(on) => void put(on, mark?.note ?? "")} label="Wedding date (saait)" hint={data.weddingExtraBp ? `Hall prices go up by ${data.weddingExtraBp / 100}%` : "Shown in marigold on the calendar"} />
      <form className={css.noteRow} onSubmit={(e) => (e.preventDefault(), void put(!!mark?.wedding, note.trim()).then((ok) => ok && toast("Note saved")))}>
        <TextInput label="Note for this day" optional value={note} onChange={setTyped} placeholder="Generator service in the morning" error={error?.message} />
        {typed !== null && typed.trim() !== (mark?.note ?? "") && <Button type="submit" disabled={saving}>Save</Button>}
      </form>
    </div>
  );
}

/** One line of small marks for a day: each hall's morning and evening */
export function DayMark({ data, day, className }: { data: CalendarData; day: string; className?: string }) {
  return (
    <span className={className} aria-hidden>
      {data.halls.filter((h) => h.active).map((h) => {
        const s = halfStates(data, day, h.id);
        return <span key={h.id}>{HALVES.map((x) => <i key={x} data-s={s[x]} />)}</span>;
      })}
    </span>
  );
}
