"use client";

import { Banknote, CircleCheck, ReceiptText } from "lucide-react";
import { DateInput } from "@/components/fields";
import { Day, Dot, EmptyState, Failed, Loading, Money, Note, PageTitle, Section, Tag, Two } from "@/components/kit";
import { usePanel } from "@/components/record/panel";
import { useSession } from "@/components/session";
import { DataTable, More } from "@/components/table";
import { useGet } from "@/lib/api";
import type { Desk, Entry, EntryPage, Takings } from "@/lib/types";
import { daysBetween, daysText } from "@/shared/dates";
import { rs } from "@/shared/money";
import { Button } from "@/ui/button";
import { usePaged, useParam } from "./events";
import { useRange } from "@/components/range";
import css from "./ledger.module.css";

/** One figure in its own card */
export function Stat({ label, value, note, late }: { label: string; value: number; note?: string; late?: boolean }) {
  return (
    <dl className={`card ${css.stat}`} style={{ margin: 0 }}>
      <dt title={label}>{label}</dt>
      <dd className={late ? "num late" : "num"}>{rs(value)}</dd>
      {note && <p>{note}</p>}
    </dl>
  );
}
export function Seg<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div className={`${css.seg} no-print`} role="tablist" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" role="tab" aria-selected={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}
const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export function MoneyView() {
  const { can } = useSession();
  const [tab, setTab] = useParam("tab", "owed");
  const panel = usePanel();
  const q = useGet<Desk>("/money");
  const d = q.data;
  if (q.error && !d) return <Failed error={q.error} retry={() => void q.refetch()} />;
  if (!d) return <Loading title rows={9} />;
  const tabs = [{ value: "owed", label: "Owed" }, { value: "received", label: "Received" }, ...(can("reports.view") ? [{ value: "staff", label: "Cash check by staff" }] : [])];
  const now = tabs.some((t) => t.value === tab) ? tab : "owed";
  return (
    <>
      <PageTitle title="Money" subtitle="Advances, balances and receipts. Every rupee here is already in the ledger." action={can("money.collect") && <Button variant="primary" onClick={() => panel.record("collect")}>Take payment</Button>} />
      <div className={css.stats}>
        <Stat label={`Received in ${d.month.split(" ")[0]}`} value={d.received.total} note={`${n(d.received.n, "receipt")} so far`} />
        <Stat label="Late money" value={d.late.total} late={d.late.total > 0} note={`${n(d.late.n, "finished event")} not fully paid`} />
        <Stat label="Advances held" value={d.held} note="Not income until the event is done" />
        <Stat label="Taken today" value={d.takenToday.total} note={n(d.takenToday.n, "receipt")} />
      </div>
      <Seg label="Money" value={now} onChange={setTab} options={tabs} />
      {now === "owed" ? <Owed d={d} /> : now === "received" ? <Received label={d.month} /> : <Staff />}
    </>
  );
}

function Owed({ d }: { d: Desk }) {
  const panel = usePanel();
  const { can, today } = useSession();
  type E = Desk["owed"][number];
  const when = (e: E) => {
    const days = daysBetween(today, e.event_date);
    return days === 0 ? "today" : days > 0 ? `in ${daysText(days)}` : `${daysText(-days)} ago`;
  };
  if (!d.owed.length) return <div className="card"><EmptyState flat icon={CircleCheck} title="Nobody owes you money" /></div>;
  return (
    <>
      <DataTable<E> rows={d.owed} id={(e) => e.id} href={(e) => `/events/${e.id}`}
        cols={[
          { label: "Booking", cell: (e) => <Two top={`${e.customer_name} · ${e.event_type}`} bottom={[e.booking_ref, e.customer_phone].filter(Boolean).join(" · ")} /> },
          { label: "Event date", cell: (e) => <><Day date={e.event_date} /> <span className="caption">{when(e)}</span></> },
          { label: "Total", right: true, wide: true, cell: (e) => <Money value={e.billed} /> },
          { label: "Paid", right: true, cell: (e) => <Money value={e.received} /> },
          { label: "Balance", right: true, cell: (e) => <Money value={e.due} late={e.status === "completed"} strong /> },
          ...(can("money.collect") ? [{ label: "", right: true, cell: (e: E) => <Button size="sm" onClick={() => panel.record("collect", { event: e })}>Take payment</Button> }] : []),
        ]}
        phone={(e) => <><Two top={e.customer_name} bottom={<>{e.event_type} · <Day date={e.event_date} /></>} /><Money value={e.due} late={e.status === "completed"} className="text-sm" /></>}
      />
      <Note className={css.after}>Red is only for money that is late: the event is finished and the family still owes. Money for a coming event is plain.</Note>
    </>
  );
}

function Received({ label }: { label: string }) {
  const panel = usePanel();
  const { today } = useSession();
  const month = useRange().range;
  const list = usePaged<EntryPage>((cursor) => `/money/received?from=${month?.from ?? today}&to=${month?.to ?? today}${cursor ? `&cursor=${cursor}` : ""}`);
  const rows = list.data?.pages.flatMap((p) => p.rows) ?? [];
  if (list.error && !list.data) return <Failed error={list.error} retry={() => void list.refetch()} />;
  if (!month || !list.data) return <Loading rows={8} />;
  const kind = (e: Entry) => (e.type === "refund" ? "Refund" : e.narration.split(" from ")[0].slice(0, 40));
  const amount = (e: Entry) => <span className={e.reversed_by ? css.struck : undefined}><Money value={e.type === "refund" ? -e.amount : e.amount} muted={!!e.reversed_by} /></span>;
  return (
    <>
      <Section title={`Received in ${label}`} action={<span className="caption">Money receipts · not tax invoices</span>}>
        <DataTable<Entry> card={false} rows={rows} id={(e) => e.id} open={(e) => panel.entry(e.id)} dim={list.isPlaceholderData}
          cols={[
            { label: "Receipt", cell: (e) => <span className={e.reversed_by ? css.struck : undefined}>{e.number}</span> },
            { label: "Date", cell: (e) => <Day date={e.entry_date} /> },
            { label: "From", cell: (e) => <Two top={e.payee} bottom={e.booking_ref} /> },
            { label: "For", cell: (e) => <span className="flex items-center gap-8">{kind(e)}{e.reversed_by && <Tag label="Reversed" />}</span> },
            { label: "Method", cell: (e) => e.method },
            { label: "Taken by", wide: true, cell: (e) => e.created_by_name },
            { label: "Amount", right: true, cell: amount },
          ]}
          phone={(e) => <><Two top={e.payee} bottom={<>{e.number} · <Day date={e.entry_date} />{e.reversed_by && " · Reversed"}</>} /><span className="text-sm">{amount(e)}</span></>}
        />
        {!rows.length && <EmptyState icon={ReceiptText} title="Nothing received yet this month" />}
      </Section>
      <More show={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />
    </>
  );
}

function Staff() {
  const { today } = useSession();
  const [date, setDate] = useParam("date", today);
  const q = useGet<Takings>(`/reports/takings?date=${date}`);
  const d = q.data;
  if (q.error && !d) return <Failed error={q.error} retry={() => void q.refetch()} />;
  if (!d) return <Loading rows={4} />;
  type R = Takings["staff"][number];
  const total = (id: number) => d.staff.reduce((a, s) => a + (s.byAccount[id] ?? 0), 0);
  return (
    <>
      <div className={css.tools}><div style={{ width: 252 }}><DateInput label="" value={date} onChange={setDate} /></div><span className="caption">Count the cash drawer against the cash column</span></div>
      {d.staff.length ? (
        <DataTable<R> rows={d.staff} id={(s) => s.name} dim={q.isPlaceholderData}
          cols={[
            { label: "Staff", cell: (s) => s.name },
            ...d.accounts.map((a) => ({ label: a.name, right: true, cell: (s: R) => <Money value={s.byAccount[a.id] ?? 0} /> })),
            { label: "Total", right: true, cell: (s) => <Money value={s.total} strong /> },
          ]}
          foot={<tr className="is-total"><td>All staff</td>{d.accounts.map((a) => <td key={a.id} className="is-right"><Money value={total(a.id)} /></td>)}<td className="is-right"><Money value={d.total} /></td></tr>}
          phone={(s) => <><Two top={s.name} bottom={`Cash ${rs(s.cash)}`} /><Money value={s.total} className="text-sm" /></>}
        />
      ) : <div className="card"><EmptyState flat icon={Banknote} title={date === today ? "Nothing taken today" : "Nothing taken on this day"} /></div>}
      <Note className={css.after}>Reversed receipts are left out. Refunds are not taken off. {d.staff.length > 0 && <Dot label={n(d.receipts, "receipt")} />}</Note>
    </>
  );
}
