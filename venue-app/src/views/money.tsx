"use client";

import { useState } from "react";
import { CircleCheck, ReceiptText } from "lucide-react";
import { DateInput, useSlow } from "@/components/fields";
import { DateBlock, Day, dots, EmptyState, Failed, Figure, Figures, Loading, Money, Note, PageTitle, SearchBox, Tag, Two, Views } from "@/components/kit";
import { RangePicker, useRange } from "@/components/range";
import { usePanel } from "@/components/record/panel";
import { useSession } from "@/components/session";
import { DataTable, More } from "@/components/table";
import { qs, useGet } from "@/lib/api";
import { rs } from "@/lib/format";
import { useParam } from "@/lib/param";
import type { Desk, Entry, ReceivedPage, Takings } from "@/lib/types";
import { ago, daysBetween, inDays } from "@/shared/dates";
import { dial } from "@/shared/phone";
import { Button } from "@/ui/button";
import { Paid, usePaged } from "./events";
import { StaffTakings, TAKINGS_NOTE } from "./registers";
import css from "./money.module.css";

type Owed = Desk["owed"][number];
const n = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en-IN")} ${count === 1 ? one : many}`;

/** The front desk's money: who still has to pay, what came in, and who took it */
export function MoneyView() {
  const { can } = useSession();
  const [tab, setTab] = useParam("tab", "owed");
  const [find, setFind] = useState("");
  const slow = useSlow(find.trim(), 200);
  const panel = usePanel();
  const q = useGet<Desk>("/money");
  const d = q.data;
  if (q.error && !d) return <Failed title="Money" error={q.error} retry={() => void q.refetch()} />;
  if (!d) return <Loading title rows={9} />;
  const tabs = [{ value: "owed", label: "To collect" }, { value: "received", label: "Received" }, ...(can("reports.view") ? [{ value: "staff", label: "Cash check by staff" }] : [])];
  const now = tabs.some((t) => t.value === tab) ? tab : "owed";
  return (
    <>
      <PageTitle title="Money" subtitle="What families still have to pay, and what they have paid" action={can("money.collect") && <Button variant="primary" onClick={() => panel.record("collect")}>Take payment</Button>} />
      <div className="card pad"><Figures n={4}>
        <Figure label={`Received in ${d.month.split(" ")[0]}`} value={rs(d.received.total)} note={`${n(d.received.n, "receipt")} so far`} />
        <Figure label="Received today" value={rs(d.takenToday.total)} note={n(d.takenToday.n, "receipt")} />
        <Figure label="Late money" value={rs(d.late.total)} late={d.late.total > 0} note={d.late.n ? `${n(d.late.n, "completed event")} not fully paid` : "Every completed event is paid"} />
        <Figure label="Advances held" value={rs(d.held)} note="Not income until the event is done" />
      </Figures></div>
      <div className="filters">
        <Views label="Money" value={now} onChange={(v) => (setFind(""), setTab(v))} options={tabs} />
        {now !== "staff" && <SearchBox value={find} onChange={setFind} placeholder={now === "owed" ? "Name, phone or number" : "Name, receipt or booking"} />}
      </div>
      {now === "owed" ? <ToCollect d={d} find={slow} /> : now === "received" ? <Received find={slow} /> : <Staff />}
    </>
  );
}

// The same three names as the tabs on Bookings
const GROUP: Record<string, { title: string; why: string }> = {
  owe: { title: "Still owe", why: "The event is over" },
  complete: { title: "To complete", why: "The day has passed, and nobody has marked it completed" },
  coming: { title: "Coming up", why: "To be paid by the event day" },
};

function ToCollect({ d, find }: { d: Desk; find: string }) {
  const panel = usePanel();
  const { can, today } = useSession();
  const low = find.toLowerCase();
  const rows = d.owed.filter((e) => !low || `${e.customer_name} ${e.customer_phone} ${e.booking_ref}`.toLowerCase().includes(low));
  const group = (e: Owed) => (e.status === "completed" ? "owe" : e.event_date < today ? "complete" : "coming");
  const when = (e: Owed) => (e.event_date < today ? ago(daysBetween(e.event_date, today)) : inDays(daysBetween(today, e.event_date)));
  const late = (e: Owed) => e.status === "completed";
  if (!rows.length) return <div className="card"><EmptyState flat icon={CircleCheck} title={find ? `Nobody called “${find}” has anything to pay` : "Nobody owes you money"} hint={find ? "Try part of the name, or the last digits of the phone number" : undefined} /></div>;
  return (
    <DataTable<Owed> rows={rows} id={(e) => e.id} href={(e) => `/events/${e.id}`}
      groups={{ of: group, head: (key, all) => <>{GROUP[key].title}<span className="section-count num">{all.length}</span><span className="caption">{GROUP[key].why}</span></> }}
      cols={[
        { label: "Family", width: "28%", cell: (e) => <div className="flex items-center gap-12"><DateBlock date={e.event_date} today={today} /><Two className={css.owes} top={e.customer_name} bottom={`${e.event_type} · ${e.booking_ref}`} /></div> },
        { label: "Event", cell: (e) => <span className="nowrap muted">{when(e)}</span> },
        { label: "Phone", from: 910, cell: (e) => (e.customer_phone ? <a href={dial(e.customer_phone)} className="link-btn num">{e.customer_phone}</a> : <span className="ghost">–</span>) },
        { label: "Agreed", right: true, from: 1020, cell: (e) => <Money value={e.billed} /> },
        { label: "Paid", right: true, width: 140, from: 840, cell: (e) => <Paid e={e} /> },
        { label: "Left", right: true, cell: (e) => <Money value={e.due} late={late(e)} strong />, sum: (all) => <Money value={all.reduce((a, e) => a + e.due, 0)} late={all.some(late)} /> },
        ...(can("money.collect") ? [{ label: "Take payment", quiet: true, right: true, width: 146, cell: (e: Owed) => <Button size="sm" aria-label={`Take payment from ${e.customer_name}`} onClick={() => panel.record("collect", { event: e })}>Take payment</Button> }] : []),
      ]}
      phone={(e) => <><DateBlock date={e.event_date} today={today} /><Two top={e.customer_name} bottom={e.event_type} /><div className="right text-sm"><Money value={e.due} late={late(e)} /><div className="caption">{when(e)}</div></div></>}
    />
  );
}

function Received({ find }: { find: string }) {
  const panel = usePanel();
  const r = useRange();
  const R = r.range;
  // a search looks through every month
  const list = usePaged<ReceivedPage>((cursor) => `/money/received${qs({ q: find, ...(find ? {} : { from: R?.from, to: R?.to }), cursor })}`, !!R);
  const rows = list.data?.pages.flatMap((p) => p.rows) ?? [];
  const totals = list.data?.pages[0].totals;
  if (list.error && !list.data) return <Failed error={list.error} retry={() => void list.refetch()} />;
  if (!R || !list.data) return <Loading rows={8} />;
  // "Advance from Sita Shrestha" says who as well, and the table has that in its own column
  const what = (e: Entry) => (e.type === "refund" ? "Refund" : e.narration.split(" from ")[0]);
  const amount = (e: Entry) => <Money value={e.type === "refund" ? -e.amount : e.amount} muted={!!e.reversed_by} className={e.reversed_by ? css.struck : undefined} />;
  return (
    <>
      <div className={css.day}>
        {find ? <span className="text-sm muted">From every month</span> : <RangePicker {...r} first />}
        {!!totals?.n && <span className="text-xs muted">{dots([n(totals.n, "receipt"), rs(totals.total), totals.refunded > 0 && `${rs(totals.refunded)} given back`].filter(Boolean).join(" · "))}</span>}
      </div>
      <div className="card card-clip">
        {rows.length ? (
          <DataTable<Entry> card={false} rows={rows} id={(e) => e.id} open={(e) => panel.entry(e.id)} dim={list.isPlaceholderData}
            cols={[
              { label: "Receipt", cell: (e) => <span className={`nowrap${e.reversed_by ? ` ${css.struck}` : ""}`}>{e.number}</span> },
              { label: "Date", cell: (e) => <Day date={e.entry_date} /> },
              { label: "Family", width: "20%", cell: (e) => <Two className={css.family} top={e.payee} bottom={e.booking_ref} /> },
              { label: "For", cell: (e) => <span className="flex wrap items-center gap-8">{what(e)}{e.reversed_by && <Tag label="Reversed" />}</span> },
              { label: "Method", cell: (e) => e.method },
              { label: "Taken by", from: 910, cell: (e) => e.created_by_name },
              { label: "Amount", right: true, cell: amount },
            ]}
            phone={(e) => <><Two top={e.payee} bottom={<><Day date={e.entry_date} /> · {what(e)}</>} /><div className="right text-sm">{amount(e)}<div className="caption">{e.reversed_by ? "Reversed" : e.method}</div></div></>}
          />
        ) : <EmptyState flat icon={ReceiptText} title={find ? `No receipts for “${find}”` : `Nothing received in ${R.label}`} hint={find ? "Try part of the name, the receipt number or the booking number" : undefined} />}
      </div>
      <More show={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />
      <Note className="mt-16">Money receipts, not tax invoices. A receipt is never deleted: a wrong one is reversed, and stays in the list crossed out.</Note>
    </>
  );
}

function Staff() {
  const { today } = useSession();
  const [date, setDate] = useParam("date", today);
  const q = useGet<Takings>(`/reports/takings?date=${date}`);
  const d = q.data;
  if (q.error && !d) return <Failed error={q.error} retry={() => void q.refetch()} />;
  return (
    <>
      <div className={css.day}>
        <div className={css.date}><DateInput label="Day" quiet value={date} onChange={setDate} /></div>
        {!!d?.receipts && <span className="text-xs muted">{n(d.receipts, "receipt")} · {d.cash ? `count the cash drawer against ${rs(d.cash)}` : "no cash taken"}</span>}
      </div>
      {d ? <StaffTakings d={d} today={today} dim={q.isPlaceholderData} /> : <Loading rows={3} />}
      <Note className="mt-16">{TAKINGS_NOTE}</Note>
    </>
  );
}
