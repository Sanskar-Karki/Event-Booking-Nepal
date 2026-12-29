"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, ChevronDown, ChevronLeft, ChevronRight, LandPlot, Plus, Printer, StickyNote } from "lucide-react";
import { DayHalls, DayMark, DayMarks, endedOn, slotsOf } from "@/components/booking";
import { EmptyState, Failed, Loading, PageTitle } from "@/components/kit";
import { usePanel } from "@/components/record/panel";
import { useSession } from "@/components/session";
import { toast } from "@/components/Toaster";
import { api, newKey, useGet } from "@/lib/api";
import { formatAD, formatADLong, formatBS, formatBSShort } from "@/lib/format";
import { inTheWay, lapsed } from "@/lib/register";
import type { CalendarBooking, CalendarData, Hall } from "@/lib/types";
import { addDays, adSpan, BS_MONTHS, bsMonthDays, bsToISO, fromISO, LAST_DAY, nextBSMonth, prevBSMonth, toBS, weekday } from "@/shared/dates";
import { halvesOf, type Half, type Shift } from "@/shared/slots";
import { Button, IconButton } from "@/ui/button";
import { Popover, useMedia } from "@/ui/overlay";
import css from "./calendar.module.css";

type Month = [year: number, month: number];
const keyOf = ([y, m]: Month) => `${y}-${String(m).padStart(2, "0")}`;
const lastMonth = toBS(LAST_DAY);
const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** The month and, on small screens, the chosen day are in the address, so Back returns to the same place */
function usePlace(today: string) {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const day = params.get("d") ?? "";
  const picked = params.get("m")?.match(/^(20\d\d)-(\d\d)$/);
  const now = toBS(today);
  const wanted: Month = picked ? [Number(picked[1]), Number(picked[2])] : [now.year, now.month];
  const ok = wanted[1] >= 1 && wanted[1] <= 12 && wanted[0] >= 2057 && keyOf(wanted) <= keyOf([lastMonth.year, lastMonth.month]);
  const month: Month = ok ? wanted : [now.year, now.month];
  const go = (m: Month, d?: string) => router.replace(`${path}?m=${keyOf(m)}${d ? `&d=${d}` : ""}`, { scroll: false });
  return { month, day, go };
}

export function CalendarView() {
  const { today, can, venue } = useSession();
  const panel = usePanel();
  const wide = useMedia("(min-width: 1200px)");
  const { month, day, go } = usePlace(today);
  const [marking, setMarking] = useState(false);
  const [y, m] = month;
  const first = bsToISO(y, m, 1);
  const last = addDays(first, bsMonthDays(y, m) - 1);
  // whole weeks, so a week that starts in one month is read in one line
  const from = addDays(first, -fromISO(first).getDay());
  const to = addDays(last, 6 - fromISO(last).getDay());
  const { data, error, refetch, isPlaceholderData } = useGet<CalendarData>(`/calendar?from=${from}&to=${to}`);
  const chosen = day >= first && day <= last ? day : today >= first && today <= last ? today : first;
  const add = can("bookings.add");
  const register = wide && !!data && data.halls.length > 0;
  return (
    <div className={wide ? "is-wide-page" : undefined}>
      <p className="print-only text-md strong mb-4">{venue.name}</p>
      <PageTitle
        title="Calendar"
        subtitle="Who has which hall, morning and evening"
        action={
          <>
            {register && <Button aria-label="Print this month" title="Print this month" onClick={() => window.print()} className="is-square"><Printer size={16} /></Button>}
            {register && add && <Button aria-pressed={marking} onClick={() => setMarking(!marking)}>Wedding dates</Button>}
            {add && <Button variant="primary" icon={<CalendarPlus size={16} />} onClick={() => panel.record("event", wide ? {} : { date: chosen < today ? undefined : chosen })}>New booking</Button>}
          </>
        }
      />
      <div className={css.bar}>
        <MonthNav month={month} today={today} go={(x) => go(x)} />
        {data && !isPlaceholderData && <Facts data={data} first={first} last={last} span={adSpan(first, last)} />}
      </div>
      {marking && wide && (
        <div className={css.strip}>
          <span>Press each day of {BS_MONTHS[m - 1]} that is a wedding date (saait)</span>
          <Button size="sm" onClick={() => setMarking(false)}>Done</Button>
        </div>
      )}
      {error && !data ? (
        <Failed error={error} retry={() => void refetch()} />
      ) : !data ? (
        <Loading rows={9} />
      ) : !data.halls.length && !data.bookings.length ? (
        <NoHalls />
      ) : wide ? (
        <>
          <div className={`card card-clip${isPlaceholderData ? " table-dim" : ""}`}><Register data={data} first={first} last={last} marking={marking} /></div>
          <Key />
        </>
      ) : (
        <Small data={data} first={first} last={last} chosen={chosen} pick={(d) => go(month, d)} dim={isPlaceholderData} />
      )}
    </div>
  );
}

function NoHalls() {
  const { can } = useSession();
  return (
    <div className="card">
      <EmptyState flat icon={LandPlot} title="Add your halls first" hint="The calendar shows each hall's mornings and evenings, and stops a date from being sold twice" action={can("settings.manage") ? <Button variant="primary" href="/settings?tab=halls">Add a hall</Button> : undefined} />
    </div>
  );
}

/** One quiet line: how full the month is, and what is still for sale on its wedding dates */
function Facts({ data, first, last, span }: { data: CalendarData; first: string; last: string; span: string }) {
  const mine = data.bookings.filter((b) => b.event_date >= first && b.event_date <= last && !lapsed(b, data.today));
  const held = mine.filter((b) => b.status === "tentative").length;
  const dates = data.days.filter((d) => d.wedding && d.day >= first && d.day <= last && d.day >= data.today);
  const halls = data.halls.filter((h) => h.active);
  const free = dates.reduce((a, d) => a + halls.filter((h) => !inTheWay(data.bookings, d.day, h.id, "Evening", data.today)).length, 0);
  return (
    <p className={css.facts}>
      <span>{span}</span>
      <span>{n(mine.length, "booking")}{held > 0 && `, ${held} on hold`}</span>
      {dates.length > 0 && <span>{free ? `${n(free, "evening")} free on ${n(dates.length, "wedding date")}` : `all ${n(dates.length, "wedding date")} sold`}</span>}
    </p>
  );
}

function MonthNav({ month: [y, m], today, go }: { month: Month; today: string; go: (m: Month) => void }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [year, setYear] = useState(y);
  const now = toBS(today);
  const here = now.year === y && now.month === m;
  const end = y === lastMonth.year && m === lastMonth.month;
  return (
    <div className={css.nav}>
      <IconButton label="Month before" onClick={() => go(prevBSMonth(y, m))}><ChevronLeft size={18} /></IconButton>
      <Button className={`is-period ${css.month}`} end={<ChevronDown size={15} />} aria-haspopup="dialog" aria-expanded={!!el} onClick={(e) => (setYear(y), setEl(el ? null : e.currentTarget))}>{BS_MONTHS[m - 1]} {y}</Button>
      <IconButton label="Month after" disabled={end} onClick={() => go(nextBSMonth(y, m))}><ChevronRight size={18} /></IconButton>
      {!here && <Button variant="ghost" onClick={() => go([now.year, now.month])}>Today</Button>}
      <Popover anchor={el} open={!!el} onClose={() => setEl(null)} role="dialog" label="Choose a month">
        <div className={css.months}>
          <div className={css.monthsHead}>
            <IconButton small label="Year before" onClick={() => setYear(year - 1)}><ChevronLeft size={18} /></IconButton>
            <span className="h5 num">{year}</span>
            <IconButton small label="Year after" disabled={year >= lastMonth.year} onClick={() => setYear(year + 1)}><ChevronRight size={18} /></IconButton>
          </div>
          <div className={css.monthsGrid}>
            {BS_MONTHS.map((name, i) => (
              <button key={name} type="button" disabled={year === lastMonth.year && i + 1 > lastMonth.month} aria-current={year === y && i + 1 === m ? "true" : undefined} data-now={(year === now.year && i + 1 === now.month) || undefined} onClick={() => (go([year, i + 1]), setEl(null), el?.focus())}>
                {name}
              </button>
            ))}
          </div>
        </div>
      </Popover>
    </div>
  );
}

// ---------- from 1200px: the register ----------

const about = (b: CalendarBooking) => [b.event_type, b.guests ? `${b.guests.toLocaleString("en-IN")} guests` : ""].filter(Boolean).join(" · ");

/** "Pramila Maharjan" is "Pramila M." in half a day's width: four Pramilas on one evening still read apart. Without room for the letter, it is left out. */
function ShortName({ name }: { name: string }) {
  const [first, ...rest] = name.split(/\s+/).filter((w) => !/^(pvt|ltd|inc|co)\.?$/i.test(w));
  return <span className={css.short} aria-hidden><span>{first}</span>{rest.length > 0 && <span>{rest.at(-1)![0]}.</span>}</span>;
}

/** Halls down the side, days across. The calendar draws a month of it, Home the next seven days. */
export function Register({ data, first, last, marking = false }: { data: CalendarData; first: string; last: string; marking?: boolean }) {
  const { can } = useSession();
  const panel = usePanel();
  const qc = useQueryClient();
  // what was just pressed shows at once; the saved list takes over when it arrives
  const [fresh, setFresh] = useState<Record<string, boolean>>({});
  const weeks = useMemo(() => {
    const out: string[][] = [];
    for (let d = data.from; d <= data.to; d = addDays(d, 7)) out.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
    return out;
  }, [data.from, data.to]);
  const marks = new Map(data.days.map((d) => [d.day, d]));
  const isWedding = (d: string) => fresh[d] ?? !!marks.get(d)?.wedding;
  const toggle = async (day: string) => {
    const wedding = !isWedding(day);
    setFresh((f) => ({ ...f, [day]: wedding }));
    try {
      await api("/calendar/day", { method: "PUT", body: { day, wedding, note: marks.get(day)?.note ?? "" }, key: newKey() });
      await qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/calendar") });
    } catch (e) {
      toast("The date was not marked", { detail: (e as Error).message, bad: true });
    }
    setFresh((f) => Object.fromEntries(Object.entries(f).filter(([d]) => d !== day)));
  };
  const count = data.halls.length;
  const row = count <= 1 ? 60 : count === 2 ? 48 : 33;
  const loose = data.bookings.some((b) => b.hall_id === null);
  return (
    <table className={`${css.register}${marking ? ` ${css.marking}` : ""}`} style={{ "--row": `${row}px`, "--weeks": weeks.length, "--halls": Math.max(1, count) } as React.CSSProperties}>
      <caption className="sr-only">Halls and bookings, {formatBS(first)} to {formatBS(last)}</caption>
      <colgroup>
        <col className={css.gutter} />
        {Array.from({ length: 14 }, (_, i) => <col key={i} />)}
      </colgroup>
      {weeks.map((week) => (
        <tbody key={week[0]}>
          <tr className={css.band}>
            <th scope="col"><span className="sr-only">Hall</span></th>
            {week.map((d, i) => {
              const wedding = isWedding(d);
              const note = marks.get(d)?.note;
              const bs = toBS(d);
              return (
                <th key={d} scope="colgroup" colSpan={2} data-wedding={wedding || undefined} data-out={d < first || d > last || undefined} data-today={d === data.today || undefined}>
                  <button type="button" className={css.dayBtn} aria-pressed={marking ? wedding : undefined} title={[`${formatBS(d)}, ${formatAD(d)}`, wedding && "Wedding date", note].filter(Boolean).join("\n")} onClick={() => (marking ? void toggle(d) : panel.day(d))}>
                    <span>{weekday(d, "short")}</span>
                    <b className="num">{bs.day}</b>
                    {(bs.day === 1 || (i === 0 && (d < first || d > last))) && <span>{BS_MONTHS[bs.month - 1]}</span>}
                    {wedding && <span className="sr-only">wedding date</span>}
                    {note && <StickyNote size={13} aria-label={note} />}
                    <span className={`${css.ad} num`} data-tight={bs.day === 1 || (i === 0 && (d < first || d > last)) || undefined}>{fromISO(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                  </button>
                </th>
              );
            })}
          </tr>
          {data.halls.map((h) => (
            <tr key={h.id} className={css.row} inert={marking}>
              <th scope="row"><span className="truncate" title={h.name}>{h.name}</span>{row > 40 && h.capacity > 0 && <span className="caption">{h.capacity.toLocaleString("en-IN")} guests</span>}</th>
              {week.map((d) => <HallDay key={d} data={data} day={d} hall={h} canAdd={can("bookings.add")} tall={row > 40} />)}
            </tr>
          ))}
          {loose && week.some((d) => data.bookings.some((b) => b.hall_id === null && b.event_date === d)) && (
            <tr className={css.row}>
              <th scope="row">No hall chosen</th>
              {week.map((d) => {
                const here = data.bookings.filter((b) => b.hall_id === null && b.event_date === d);
                return <td key={d} colSpan={2} data-start data-past={d < data.today || undefined}>{here.length > 0 && <div className="col gap-4">{here.map((b) => <Cell key={b.id} b={b} data={data} tall={false} />)}</div>}</td>;
              })}
            </tr>
          )}
        </tbody>
      ))}
    </table>
  );
}

function Key() {
  return (
    <div className={css.key} aria-hidden>
      <span><i data-k="booked" /> Booked</span>
      <span><i data-k="held" /> On hold</span>
      <span><i data-k="done" /> Completed</span>
      <span><i data-k="wedding" /> Wedding date</span>
      <span>The left half of a day is the morning, the right half the evening</span>
    </div>
  );
}

function HallDay({ data, day, hall, canAdd, tall }: { data: CalendarData; day: string; hall: Hall; canAdd: boolean; tall: boolean }) {
  const panel = usePanel();
  const past = day < data.today;
  const ended = endedOn(data, day, hall.id);
  const free = slotsOf(data, day, hall.id);
  const whole = free.every((s) => !s.b) && ended.some((x) => halvesOf(x.shift).length === 2);
  return (
    <>
      {(whole ? [{ time: "Whole day" as Shift, b: undefined }] : free).map(({ time, b }) => {
        // a hold that ran out still shows, struck through, until someone lets it go or books over it
        const shown = b ?? ended.find((x) => time === "Whole day" || halvesOf(x.shift).includes(time as Half));
        return (
          <td key={time} colSpan={time === "Whole day" ? 2 : 1} data-start={time !== "Evening" || undefined} data-past={past || undefined}>
            {shown ? (
              <Cell b={shown} data={data} tall={tall} />
            ) : (
              !past && canAdd && hall.active && (
                // the pointer's short way; with the keyboard, the day itself opens a list with the same buttons
                <button type="button" tabIndex={-1} className={css.free} aria-label={`Book ${hall.name}, ${time.toLowerCase()} of ${formatBSShort(day)}`} onClick={() => panel.record("event", { date: day, hallId: hall.id, shift: time })}>
                  <Plus size={15} />
                </button>
              )
            )}
          </td>
        );
      })}
    </>
  );
}

function Cell({ b, data, tall }: { b: CalendarBooking; data: CalendarData; tall: boolean }) {
  const { can } = useSession();
  const panel = usePanel();
  const state = lapsed(b, data.today) ? "ended" : b.status === "completed" ? "done" : b.status === "tentative" ? "held" : "booked";
  const words = { ended: `Hold ended ${b.hold_until ? formatBSShort(b.hold_until) : ""}`, done: "Completed", held: b.hold_until ? `On hold until ${formatBSShort(b.hold_until)}` : "On hold", booked: "" }[state];
  const props = { className: css.bk, "data-s": state, title: [b.customer_name, about(b), b.shift, words].filter(Boolean).join("\n") };
  const body = (
    <>
      <span><span className={css.full}>{b.customer_name}</span><ShortName name={b.customer_name} />{words && <span className="sr-only">, {words}</span>}</span>
      {tall && <span><small>{about(b)}</small></span>}
    </>
  );
  return can("events.view") ? <Link href={`/events/${b.id}`} {...props}>{body}</Link> : <button type="button" onClick={() => panel.day(b.event_date)} {...props}>{body}</button>;
}

// ---------- phone and tablet: a month of marks, and one day in words ----------

/** One day as a small square: its number, and each hall's morning and evening as marks */
export function DayCell({ data, day, chosen, pick }: { data: CalendarData; day: string; chosen?: boolean; pick: () => void }) {
  const count = data.bookings.filter((b) => b.event_date === day && !lapsed(b, data.today)).length;
  const wedding = data.days.some((d) => d.day === day && d.wedding);
  return (
    <button type="button" className={css.cell} aria-pressed={chosen} data-past={day < data.today || undefined} data-today={day === data.today || undefined} data-wedding={wedding || undefined} onClick={pick}>
      <span className="sr-only">{weekday(day)} {formatBSShort(day)}, {count ? n(count, "booking") : "nothing booked"}{wedding && ", wedding date"}</span>
      <span className={`${css.cellTop} num`} aria-hidden>
        <span>{toBS(day).day}</span>
        <span>{fromISO(day).getDate()}</span>
      </span>
      <DayMark data={data} day={day} className={css.marks} />
    </button>
  );
}

/** The next seven days in one line, for small screens */
export function WeekStrip({ data, days, pick }: { data: CalendarData; days: string[]; pick: (d: string) => void }) {
  return (
    <div className={css.grid}>
      {days.map((d) => <span key={d} className={css.dow} aria-hidden>{weekday(d, "short")}</span>)}
      {days.map((d) => <DayCell key={d} data={data} day={d} pick={() => pick(d)} />)}
    </div>
  );
}

function Small({ data, first, last, chosen, pick, dim }: { data: CalendarData; first: string; last: string; chosen: string; pick: (d: string) => void; dim: boolean }) {
  const lead = fromISO(first).getDay();
  const days: string[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d);
  const halls = data.halls.filter((h) => h.active);
  const part = useRef<HTMLElement>(null);
  const choose = (d: string) => {
    pick(d);
    // in one column the day in words is under the month: bring it up, and leave the month's last weeks in view
    if ((part.current?.getBoundingClientRect().top ?? 0) > window.innerHeight * 0.6) part.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  return (
    <div className={css.split}>
      <div>
        <div className={`card${dim ? " table-dim" : ""}`}>
          <div className={css.grid}>
            {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i} className={css.dow} aria-hidden>{d}</span>)}
            {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
            {days.map((d) => <DayCell key={d} data={data} day={d} chosen={d === chosen} pick={() => choose(d)} />)}
          </div>
        </div>
        {halls.length > 0 && <p className="caption mt-8">Each row of marks is a hall{halls.length > 1 && `, from the top: ${halls.map((h) => h.name).join(", ")}`}. Left is the morning, right the evening.</p>}
      </div>
      <section ref={part} className={css.dayPart} aria-label={formatBS(chosen)}>
        <div className={css.dayTitle}>
          <h2 className="h4">{formatBS(chosen)}</h2>
          <span className="text-xs muted">{formatADLong(chosen)}</span>
        </div>
        <div className="col gap-24">
          <DayHalls data={data} day={chosen} />
          <DayMarks key={chosen} data={data} day={chosen} />
        </div>
      </section>
    </div>
  );
}
