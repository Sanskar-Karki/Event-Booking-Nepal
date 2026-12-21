"use client";

import { useRouter } from "next/navigation";
import { CalendarDays, Check, Circle, CircleCheck, PartyPopper, ReceiptText, type LucideIcon } from "lucide-react";
import { CashChart, MonthBars } from "@/components/charts";
import { moneyIcon } from "@/components/fields";
import { Day, Dot, EmptyState, Failed, Figure, Figures, InitialsAvatar, Loading, Money, PageTitle, Row, Section, Two } from "@/components/kit";
import { usePanel } from "@/components/record/panel";
import { useSession } from "@/components/session";
import { useGet } from "@/lib/api";
import type { Entry, Overview } from "@/lib/types";
import { addDays, ago, CUSTOMER_LATE_DAYS, formatAD, formatBS } from "@/shared/dates";
import { rs } from "@/shared/money";
import { ENTRY_LABEL } from "@/shared/types";
import { Button } from "@/ui/button";
import css from "./home.module.css";

export function HomeView() {
  const { data, error, refetch } = useGet<Overview>("/overview");
  const { today, can } = useSession();
  const router = useRouter();
  if (error && !data) return <Failed error={error} retry={() => void refetch()} />;
  if (!data) return <Loading title rows={9} />;
  const { month, pl } = data;
  return (
    <>
      <PageTitle title="Home" subtitle={`${formatBS(today)} · ${formatAD(today)}`} />
      <div className={css.grid}>
        <div className={css.column}>
        {data.money && data.cash && (
          <Section className={css.o2}>
            <div className={css.money}>
              <div className={css.moneyMain}>
                <Figure label="Cash, bank and wallets" value={<span className={css.moneyTotal}>{rs(data.money.reduce((a, m) => a + m.balance, 0))}</span>} />
                <div className="mt-12">
                  <CashChart data={data.cash} height={164} />
                </div>
              </div>
              <div className={css.moneyList}>
                {data.money.map((m) => {
                  const Icon = moneyIcon(m);
                  return (
                    <Row key={m.id} href={`/reports/ledger?account=${m.id}`}>
                      <Icon size={16} strokeWidth={1.75} className="faint" />
                      <span className="grow truncate text-sm">{m.name}</span>
                      <Money value={m.balance} late={m.balance < 0} className="text-sm" />
                    </Row>
                  );
                })}
              </div>
            </div>
          </Section>
        )}
        {pl && month && data.trend && (
          <Section title={`Income and expenses, ${month.label}`} action={<Button variant="ghost" size="sm" href="/reports/profit-loss">Full report</Button>} className={css.o3}>
            <div className="pad" style={{ paddingTop: 0 }}>
              <Figures className="mb-16">
                <Figure label="Income" value={rs(pl.income)} note={<Versus now={pl.income} was={pl.previous.income} from={data.previousMonth?.label} />} />
                <Figure label="Expenses" value={rs(pl.expense)} note={<Versus now={pl.expense} was={pl.previous.expense} from={data.previousMonth?.label} />} />
                <Figure label={pl.net < 0 ? "Loss so far" : "Profit so far"} value={rs(Math.abs(pl.net))} note={<Versus now={pl.net} was={pl.previous.net} from={data.previousMonth?.label} />} />
              </Figures>
              <MonthBars data={data.trend} onPick={(m) => { const t = data.trend!.find((x) => x.key === m.key)!; router.push(`/reports/profit-loss?from=${t.start_date}&to=${t.end_date}`); }} />
            </div>
          </Section>
        )}
        <Section title={can("books.view") ? "Latest transactions" : "Latest payments"} footer={can("books.view") && data.recent.length ? { href: "/transactions", label: "All transactions" } : undefined} className={css.o6}>
          {data.recent.map((e) => <EntryRow key={e.id} e={e} />)}
          {!data.recent.length && <EmptyState icon={ReceiptText} title="Nothing recorded yet" hint="Payments, bills and expenses show up here as you save them." />}
        </Section>
        </div>
        <div className={css.column}>
        <div className={css.o1}>
          {data.start && !(data.start.opening && data.start.event && data.start.staff) ? <FirstSteps done={data.start} /> : <Todo data={data} />}
        </div>
        <div className={`${css.o4} ${css.dues}`}>
          <Section title="Customers owe" count={data.receivable.count || undefined} action={<Money value={data.receivable.total} strong className="text-md" />} footer={data.receivable.count > 5 ? { href: "/events?view=owing", label: `All ${data.receivable.count}` } : undefined}>
            {data.receivable.top.map((r) => (
              <Row key={r.id} href={`/events/${r.id}`}>
                <Two top={r.customer_name} bottom={<>{r.event_type} · {ago(r.days)}</>} />
                <Money value={r.due} late={r.days > CUSTOMER_LATE_DAYS} className="text-sm" />
              </Row>
            ))}
            {!data.receivable.count && <EmptyState icon={CircleCheck} title="Nobody owes you money" />}
          </Section>
          {data.bills && (
            <Section title="Bills to pay" count={data.bills.open_count || undefined} action={<Money value={data.bills.open} strong className="text-md" />} footer={data.bills.open_count > data.bills.next.length ? { href: "/bills", label: `All ${data.bills.open_count}` } : undefined}>
              {data.bills.next.map((b) => <BillRow key={b.id} b={b} />)}
              {!data.bills.next.length && <EmptyState icon={CircleCheck} title="No bills waiting" />}
            </Section>
          )}
        </div>
        <Section title="Coming up" footer={{ href: "/events?view=upcoming", label: "All events" }} className={css.o5}>
          {data.upcoming.map((e) => {
            const left = e.total - e.advances;
            return (
              <Row key={e.id} href={`/events/${e.id}`}>
                <InitialsAvatar name={e.customer_name} size={30} />
                <Two top={e.customer_name} bottom={<>{e.event_type} · {e.event_date === today ? "Today" : e.event_date === addDays(today, 1) ? "Tomorrow" : <Day date={e.event_date} />}{e.hall && ` · ${e.hall}`}</>} />
                <div className="right text-sm">
                  {left > 0 ? <><Money value={left} /><div className="caption">left to collect</div></> : <Dot label="Paid in full" tone="good" />}
                </div>
              </Row>
            );
          })}
          {!data.upcoming.length && <EmptyState icon={CalendarDays} title="No upcoming events" />}
        </Section>
        </div>
      </div>
    </>
  );
}

/** Plain words for a change; green or red would judge a number that may be neither good nor bad */
function Versus({ now, was, from }: { now: number; was: number; from?: string }) {
  if (!from) return null;
  if (!was) return <>Nothing by now in {from.split(" ")[0]}</>;
  const pct = Math.round(((now - was) / Math.abs(was)) * 100);
  return <>{pct === 0 ? "Same as" : `${Math.abs(pct)}% ${pct > 0 ? "more" : "less"} than`} {from.split(" ")[0]} by now</>;
}

/** What a new venue does on its first day. It gives way to the to-do list once the books are in use */
function FirstSteps({ done }: { done: NonNullable<Overview["start"]> }) {
  const { can } = useSession();
  const panel = usePanel();
  const router = useRouter();
  const steps = [
    { key: "o", done: done.opening, top: "Enter your starting balances", bottom: "Cash, bank, wallets and loans", run: () => panel.record("opening") },
    { key: "e", done: done.event, top: "Add your booked events", bottom: "With the advance each customer has paid", run: () => panel.record("event") },
    ...(can("settings.manage") ? [{ key: "s", done: done.staff, top: "Add your staff", bottom: "Each person gets their own login", run: () => router.push("/settings?tab=staff") }] : []),
  ];
  return (
    <Section title="Start here">
      {steps.map((s) => (
        <Row key={s.key} onClick={s.run}>
          {s.done ? <CircleCheck size={18} strokeWidth={1.75} className="faint" /> : <Circle size={18} strokeWidth={1.75} className="faint" />}
          <Two className={s.done ? css.done : undefined} top={s.top} bottom={s.done ? "Done" : s.bottom} />
        </Row>
      ))}
    </Section>
  );
}

function Todo({ data }: { data: Overview }) {
  const { today, can } = useSession();
  const items: { key: string; icon: LucideIcon; href: string; top: string; bottom: string; n?: number; late?: boolean }[] = [];
  if (data.waiting.length && can("events.manage")) items.push({ key: "w", icon: PartyPopper, href: data.waiting.length === 1 ? `/events/${data.waiting[0].id}` : "/events?view=waiting", top: `Mark ${data.waiting.length === 1 ? `${data.waiting[0].customer_name}'s event` : `${data.waiting.length} events`} completed`, bottom: `${rs(data.waiting.reduce((a, e) => a + e.total, 0))} is not counted as income yet` });
  if (data.bills?.overdue_count) items.push({ key: "b", icon: ReceiptText, href: "/bills", top: `Pay ${data.bills.overdue_count} late ${data.bills.overdue_count === 1 ? "bill" : "bills"}`, bottom: rs(data.bills.overdue), late: true });
  const today7 = data.upcoming.filter((e) => e.event_date <= addDays(today, 3) && e.total > e.advances);
  if (today7.length) items.push({ key: "c", icon: CalendarDays, href: today7.length === 1 ? `/events/${today7[0].id}` : "/events?view=upcoming", top: `Collect before ${today7.length === 1 ? `${today7[0].customer_name}'s event` : `${today7.length} events`}`, bottom: `${rs(today7.reduce((a, e) => a + e.total - e.advances, 0))} left, within 3 days` });
  if (data.toClose?.length) items.push({ key: "p", icon: Check, href: "/months", top: `Close ${data.toClose[0].label}`, bottom: data.toClose.length > 1 ? `and ${data.toClose.length - 1} more` : data.toClose[0].status === "review" ? "Waiting for your review" : "The month is over" });
  return (
    <Section title="To do" count={items.length || undefined}>
      {items.map((i) => (
        <Row key={i.key} href={i.href}>
          <i.icon size={17} strokeWidth={1.75} className="faint" />
          <Two top={i.top} bottom={<span className={i.late ? "num late" : "num"}>{i.bottom}</span>} />
        </Row>
      ))}
      {!items.length && <EmptyState icon={CircleCheck} title="All done" hint="Late bills, finished events and months to close show up here." />}
    </Section>
  );
}

export function EntryRow({ e }: { e: Entry }) {
  const panel = usePanel();
  return (
    <Row onClick={() => panel.entry(e.id)}>
      <Two top={e.narration} bottom={<><Day date={e.entry_date} /> · {ENTRY_LABEL[e.type]}{e.method && ` · ${e.method}`}</>} />
      <Money value={e.amount} muted={!!e.reversed_by} className={e.reversed_by ? `text-sm ${css.reversed}` : "text-sm"} />
    </Row>
  );
}

export function BillRow({ b }: { b: NonNullable<Overview["bills"]>["next"][number] }) {
  const panel = usePanel();
  const { today } = useSession();
  const late = b.due_date < today;
  return (
    <Row onClick={() => panel.bill(b.id)}>
      <Two top={b.supplier} bottom={<span className={late ? "late" : undefined}>{late ? "Was due" : "Due"} <Day date={b.due_date} /></span>} />
      <Money value={b.due} className="text-sm" />
    </Row>
  );
}
