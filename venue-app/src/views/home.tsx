"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, CalendarDays, CalendarPlus, Check, Circle, CircleCheck, CookingPot, PartyPopper, Printer, ReceiptText, WalletCards, type LucideIcon } from "lucide-react";
import { HoldDay, mealLines, Time, When } from "@/components/booking";
import { DateBlock, Dot, EmptyState, eventState, Failed, holdOver, Loading, Money, PageTitle, Row, Section, Two } from "@/components/kit";
import { usePanel } from "@/components/record/panel";
import { useSession } from "@/components/session";
import { useGet } from "@/lib/api";
import { formatAD, formatBS, formatBSShort, rs } from "@/lib/format";
import { lapsed } from "@/lib/register";
import type { CalendarBooking, CalendarData, EventRow, Overview } from "@/lib/types";
import { addDays, CUSTOMER_LATE_DAYS, weekday } from "@/shared/dates";
import { Button } from "@/ui/button";
import { useMedia } from "@/ui/overlay";
import { Register, WeekStrip } from "./calendar";
import css from "./home.module.css";

/**
 * The next seven days, what needs doing, and what is coming up. Balances, charts and the latest transactions
 * live in Money, Accounts and Reports, not here. The kitchen gets its own page: what to cook, day by day.
 */
export function HomeView() {
  const { can } = useSession();
  return can("events.view") ? <Desk /> : <Kitchen />;
}

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

function Desk() {
  const { data, error, refetch } = useGet<Overview>("/overview");
  const { today, can } = useSession();
  const panel = usePanel();
  if (error && !data) return <Failed title="Home" error={error} retry={() => void refetch()} />;
  if (!data) return <Loading title rows={9} />;
  const s = data.start;
  return (
    <>
      <PageTitle
        title="Home"
        subtitle={`${weekday(today)}, ${formatBS(today)} · ${formatAD(today)}`}
        action={
          <>
            {can("bookings.add") && <Button icon={<CalendarPlus size={16} />} onClick={() => panel.record("event")}>New booking</Button>}
            {can("money.collect") && <Button variant="primary" onClick={() => panel.record("collect")}>Take payment</Button>}
          </>
        }
      />
      <div className={css.page}>
        <Week />
        <div className={css.two}>
          {s && !(s.halls && s.opening && s.event && s.staff) ? <FirstSteps done={s} /> : <Todo data={data} />}
          <Section title="Coming up" footer={data.upcoming.length ? { href: "/events", label: "Everything coming up" } : undefined}>
            {data.upcoming.slice(0, 6).map((e) => <Coming key={e.id} e={e} today={today} />)}
            {!data.upcoming.length && <EmptyState icon={CalendarDays} title="Nothing is booked yet" />}
          </Section>
        </div>
      </div>
    </>
  );
}

/** Seven days of the register, or a line of small marks where the register does not fit */
function Week() {
  const { today } = useSession();
  const panel = usePanel();
  const wide = useMedia("(min-width: 1200px)");
  const last = addDays(today, 6);
  const { data } = useGet<CalendarData>(`/calendar?from=${today}&to=${last}`);
  // without halls there is nothing to draw; the first steps ask for them
  if (data && !data.halls.length && !data.bookings.length) return null;
  return (
    <Section title="Next 7 days" action={<Link href="/calendar" className="btn btn-ghost btn-sm">Open calendar</Link>}>
      {!data ? <div className={css.weekWait} aria-busy="true" /> : wide ? <div className={css.week}><Register data={data} first={today} last={last} /></div> : <WeekStrip data={data} days={Array.from({ length: 7 }, (_, i) => addDays(today, i))} pick={panel.day} />}
    </Section>
  );
}

function Coming({ e, today }: { e: EventRow; today: string }) {
  const left = Math.max(0, e.total - e.advances);
  const held = e.status === "tentative";
  return (
    <Row href={`/events/${e.id}`}>
      <DateBlock date={e.event_date} today={today} />
      <Two top={e.customer_name} bottom={<When e={e} />} />
      <div className="right text-sm">{held ? <><Dot {...eventState(e, today)} /><HoldDay e={e} today={today} /></> : left > 0 ? <><Money value={left} /><div className="caption">left to collect</div></> : <Dot label="Paid" tone="good" />}</div>
    </Row>
  );
}

/** What a new venue does on its first day. It gives way to the to-do list once the books are in use */
function FirstSteps({ done }: { done: NonNullable<Overview["start"]> }) {
  const { can } = useSession();
  const panel = usePanel();
  const router = useRouter();
  const owner = can("settings.manage");
  const steps = [
    ...(owner ? [{ key: "h", done: done.halls, top: "Add your halls and prices", bottom: "The calendar and every new booking start from them", run: () => router.push("/settings?tab=halls") }] : []),
    { key: "o", done: done.opening, top: "Enter your starting balances", bottom: "Cash, bank, wallets and loans", run: () => panel.record("opening") },
    { key: "e", done: done.event, top: "Add the events already booked", bottom: "With the advance each family has paid", run: () => panel.record("event") },
    ...(owner ? [{ key: "s", done: done.staff, top: "Add your staff", bottom: "Each person gets their own login", run: () => router.push("/settings?tab=staff") }] : []),
  ];
  return (
    <Section title="Start here">
      {steps.map((s) => (
        <Row key={s.key} onClick={s.run}>
          {s.done ? <CircleCheck size={18} strokeWidth={1.75} className="good" /> : <Circle size={18} strokeWidth={1.75} className="faint" />}
          <Two className={s.done ? css.done : undefined} top={s.top} bottom={s.done ? "Done" : s.bottom} />
        </Row>
      ))}
    </Section>
  );
}

function Todo({ data }: { data: Overview }) {
  const { today, can } = useSession();
  const items: { key: string; icon: LucideIcon; href: string; top: string; bottom: string; late?: boolean }[] = [];
  const owe = data.receivable;
  if (owe.count) items.push({ key: "o", icon: WalletCards, href: owe.count === 1 && owe.top[0] ? `/events/${owe.top[0].id}` : "/money", top: owe.count === 1 && owe.top[0] ? `Collect from ${owe.top[0].customer_name}` : `Collect from ${owe.count} families`, bottom: `${rs(owe.total)} still owed after their event`, late: owe.top.some((r) => r.days > CUSTOMER_LATE_DAYS) });
  const [hold, ...moreHolds] = data.holds;
  if (hold && can("bookings.add")) {
    const ended = data.holds.filter((e) => holdOver(e, today)).length;
    const when = holdOver(hold, today) ? `Their hold ended on ${formatBSShort(hold.hold_until!)}` : hold.hold_until === today ? "Their hold ends today" : "Their hold ends tomorrow";
    items.push({ key: "h", icon: CalendarClock, href: moreHolds.length ? "/events?view=held" : `/events/${hold.id}`, top: moreHolds.length ? `Call ${data.holds.length} families about their hold` : `Call ${hold.customer_name}`, bottom: moreHolds.length ? (ended ? `${count(ended, "hold")} already ended` : "Their holds end by tomorrow") : `${when}, for ${formatBSShort(hold.event_date)}` });
  }
  if (data.waiting.length && can("events.manage")) items.push({ key: "w", icon: PartyPopper, href: data.waiting.length === 1 ? `/events/${data.waiting[0].id}` : "/events?view=waiting", top: `Mark ${data.waiting.length === 1 ? `${data.waiting[0].customer_name}'s event` : `${data.waiting.length} events`} completed`, bottom: `${rs(data.waiting.reduce((a, e) => a + e.total, 0))} is not counted as income yet` });
  const soon = data.upcoming.filter((e) => e.status === "confirmed" && e.event_date <= addDays(today, 3) && e.total > e.advances);
  if (soon.length) items.push({ key: "c", icon: CalendarDays, href: soon.length === 1 ? `/events/${soon[0].id}` : "/events", top: `Collect before ${soon.length === 1 ? `${soon[0].customer_name}'s event` : `${soon.length} events`}`, bottom: `${rs(soon.reduce((a, e) => a + e.total - e.advances, 0))} left, within 3 days` });
  if (data.bills?.overdue_count) items.push({ key: "b", icon: ReceiptText, href: "/bills", top: `Pay ${count(data.bills.overdue_count, "late bill")}`, bottom: `${rs(data.bills.overdue)} to suppliers`, late: true });
  if (data.toClose?.length) items.push({ key: "p", icon: Check, href: "/months", top: `Close ${data.toClose[0].label}`, bottom: data.toClose.length > 1 ? `and ${data.toClose.length - 1} more` : data.toClose[0].status === "review" ? "Waiting for your review" : "The month is over" });
  return (
    <Section title="To do" count={items.length || undefined}>
      {items.map((i) => (
        <Row key={i.key} href={i.href}>
          <i.icon size={18} strokeWidth={1.75} className="faint" />
          <Two top={i.top} bottom={i.late ? <span className="late">{i.bottom}</span> : i.bottom} />
        </Row>
      ))}
      {!items.length && <EmptyState icon={CircleCheck} title="All done" hint="Money to collect, holds that run out, finished events, late bills and months to close show up here" />}
    </Section>
  );
}

// ---------- the kitchen ----------

const DAYS = 14;

/** What to cook, for how many and in which hall. The server sends this page no prices. */
function Kitchen() {
  const { today, venue } = useSession();
  const last = addDays(today, DAYS - 1);
  const { data, error, refetch } = useGet<CalendarData>(`/calendar?from=${today}&to=${last}`);
  const title = `Next ${DAYS} days`;
  if (error && !data) return <Failed title={title} error={error} retry={() => void refetch()} />;
  if (!data) return <Loading title rows={8} />;
  const rows = data.bookings.filter((b) => !lapsed(b, today));
  const days = [...new Set(rows.map((b) => b.event_date))];
  const notes = new Map(data.days.map((d) => [d.day, d.note]));
  return (
    <>
      <p className="print-only text-md strong mb-4">{venue.name}</p>
      <div className={css.cookTitle}><PageTitle title={title} subtitle={`What to cook, for how many and where · ${formatBSShort(today)} to ${formatBS(last)}`} action={rows.length > 0 && <Button icon={<Printer size={16} />} onClick={() => window.print()}>Print</Button>} /></div>
      <div className={css.cook}>
        {days.map((day) => {
          const here = rows.filter((b) => b.event_date === day);
          const plates = here.reduce((a, b) => a + (b.food && b.status !== "tentative" ? b.guests : 0), 0);
          return (
            <section key={day} className={`card card-clip ${css.cookDay}`}>
              <div className={css.cookHead}>
                <DateBlock date={day} today={today} />
                <div className="grow">
                  <h2 className="section-title">{day === today ? "Today" : day === addDays(today, 1) ? "Tomorrow" : weekday(day)}</h2>
                  <p className="text-xs muted">{[formatBS(day), formatAD(day), notes.get(day)].filter(Boolean).join(" · ")}</p>
                </div>
                {plates > 0 && <p className="right"><span className={`num ${css.plates}`}>{plates.toLocaleString("en-IN")}</span><span className="caption"> plates</span></p>}
              </div>
              {here.map((b) => <Meal key={b.id} b={b} data={data} />)}
            </section>
          );
        })}
        {!rows.length && <div className="card"><EmptyState flat icon={CookingPot} title={`Nothing is booked in the next ${DAYS} days`} hint="New bookings show up here with their menu and number of guests" /></div>}
      </div>
    </>
  );
}

function Meal({ b, data }: { b: CalendarBooking; data: CalendarData }) {
  const held = b.status === "tentative";
  const [menu, ...more] = mealLines(b, data);
  return (
    <div className={css.meal}>
      <div>
        <p className="text-sm"><Time shift={b.shift} held={held} /></p>
        <p className="text-xs muted">{b.hall || "Hall not chosen"}</p>
      </div>
      <div>
        <p className="text-sm strong">{menu}</p>
        {more.map((t) => <p key={t} className={`text-sm ${css.mealNote}`}>{t}</p>)}
        <p className="text-xs muted mt-4">{[b.customer_name, b.event_type].join(" · ")}</p>
      </div>
      <div className="right">
        <p className="text-sm strong num">{b.guests ? b.guests.toLocaleString("en-IN") : "–"}</p>
        <p className="caption">{b.guests ? "guests" : "guests not known"}</p>
        {held && <Dot label="Not sure yet" tone="wait" />}
      </div>
    </div>
  );
}
