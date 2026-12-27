"use client";

import { useRouter } from "next/navigation";
import { CalendarDays, Check, Circle, CircleCheck, PartyPopper, ReceiptText, WalletCards, type LucideIcon } from "lucide-react";
import { Day, Dot, EmptyState, Failed, Loading, Money, PageTitle, Row, Section, Two } from "@/components/kit";
import { usePanel } from "@/components/record/panel";
import { useSession } from "@/components/session";
import { useGet } from "@/lib/api";
import type { Overview } from "@/lib/types";
import { addDays, CUSTOMER_LATE_DAYS, formatAD, formatBS } from "@/shared/dates";
import { rs } from "@/shared/money";
import { Button } from "@/ui/button";
import css from "./home.module.css";

/**
 * One short list, as in the Mandap demo: what needs doing, then what is coming up. Balances, charts and the
 * latest transactions live in Reports (Profit and loss, Balance sheet, Transactions), not here.
 */
export function HomeView() {
  const { data, error, refetch } = useGet<Overview>("/overview");
  const { today, can } = useSession();
  const panel = usePanel();
  if (error && !data) return <Failed error={error} retry={() => void refetch()} />;
  if (!data) return <Loading title rows={9} />;
  return (
    <>
      <PageTitle title="Home" subtitle={`${formatBS(today)} · ${formatAD(today)}`} action={can("money.collect") && <Button variant="primary" onClick={() => panel.record("collect")}>Take payment</Button>} />
      <div className={css.page}>
        {data.start && !(data.start.opening && data.start.event && data.start.staff) ? <FirstSteps done={data.start} /> : <Todo data={data} />}
        <Section title="Coming up" footer={data.upcoming.length ? { href: "/events?view=upcoming", label: "Everything coming up" } : undefined}>
          {data.upcoming.slice(0, 5).map((e) => {
            const left = e.total - e.advances;
            return (
              <Row key={e.id} href={`/events/${e.id}`}>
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
    </>
  );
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
  const owe = data.receivable;
  if (owe.count) items.push({ key: "o", icon: WalletCards, href: owe.count === 1 && owe.top[0] ? `/events/${owe.top[0].id}` : "/money", top: owe.count === 1 && owe.top[0] ? `Collect from ${owe.top[0].customer_name}` : `Collect from ${owe.count} families`, bottom: `${rs(owe.total)} still owed after their event`, late: owe.top.some((r) => r.days > CUSTOMER_LATE_DAYS) });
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
      {!items.length && <EmptyState icon={CircleCheck} title="All done" hint="Money to collect, late bills, finished events and months to close show up here." />}
    </Section>
  );
}
