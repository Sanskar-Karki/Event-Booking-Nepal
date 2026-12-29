"use client";

import { Banknote, Download, PartyPopper, ReceiptText, Stamp } from "lucide-react";
import { Day, Dot, EmptyState, Figure, Figures, Loading, Money, Note, paisa, Section, Two } from "@/components/kit";
import type { Range } from "@/components/range";
import { usePanel } from "@/components/record/panel";
import { useSession, useVenue } from "@/components/session";
import { DataTable } from "@/components/table";
import { downloadCsv, type Cell } from "@/lib/csv";
import { formatBS, rs } from "@/lib/format";
import type { EventProfit, Period, Takings, Vat } from "@/lib/types";
import { addDays, daysBetween, inDays } from "@/shared/dates";
import { Button } from "@/ui/button";
import css from "./registers.module.css";

// What two pages share: Money and Accounts on one side, Reports on the other.
// The same question gets the same answer in the same columns, wherever it is asked.

const none = <span className="ghost">–</span>;

// ---------- who took how much on one day ----------

export function StaffTakings({ d, dim, today }: { d: Takings; dim?: boolean; today: string }) {
  type R = Takings["staff"][number];
  if (!d.staff.length) return <div className="card"><EmptyState flat icon={Banknote} title={d.date === today ? "Nothing taken yet today" : "Nothing taken on this day"} /></div>;
  const room = paisa(...d.staff.flatMap((s) => Object.values(s.byAccount)));
  const all = (id: number) => d.staff.reduce((a, s) => a + (s.byAccount[id] ?? 0), 0);
  return (
    <DataTable<R> rows={d.staff} id={(s) => s.name} dim={dim}
      cols={[
        { label: "Staff", cell: (s) => s.name },
        ...d.accounts.map((a) => ({ label: a.name, right: true, cell: (s: R) => (s.byAccount[a.id] ? <Money value={s.byAccount[a.id]} room={room} /> : none) })),
        { label: "Total", right: true, cell: (s) => <Money value={s.total} strong room={room} /> },
      ]}
      foot={<tr className="is-total"><td>All staff</td>{d.accounts.map((a) => <td key={a.id} className="is-right"><Money value={all(a.id)} room={room} /></td>)}<td className="is-right"><Money value={d.total} room={room} /></td></tr>}
      phone={(s) => <><Two top={s.name} bottom={s.cash ? `${rs(s.cash)} in cash` : "No cash"} /><Money value={s.total} className="text-sm" /></>}
    />
  );
}
export const TAKINGS_NOTE = "Customer payments, by the person who entered them. A reversed receipt is left out, and refunds are not taken off.";

// ---------- what each event earned ----------

/** An event nobody has entered a cost for has no margin yet, only an income */
const margin = (e: { income: number; costs: number; profit: number }) => (e.costs && e.income > 0 ? `${Math.round((e.profit / e.income) * 100)}%` : null);

export function EventProfitTable({ d, dim }: { d: EventProfit; dim?: boolean }) {
  type E = EventProfit["rows"][number];
  if (!d.rows.length) return <div className="card"><EmptyState flat icon={PartyPopper} title="No completed events in this period" /></div>;
  const room = paisa(...d.rows.flatMap((e) => [e.income, e.food, e.costs]));
  const cost = (v: number) => (v ? <Money value={-v} room={room} /> : none);
  const kept = (e: E) => margin(e) ?? <span className="ghost">{e.costs ? "–" : "No costs yet"}</span>;
  return (
    <DataTable<E> rows={d.rows} id={(e) => e.id} href={(e) => `/events/${e.id}`} dim={dim}
      cols={[
        { label: "Event", width: "28%", cell: (e) => <Two top={e.customer_name} bottom={[e.event_type, e.hall, e.guests ? `${e.guests.toLocaleString("en-IN")} guests` : ""].filter(Boolean).join(" · ")} /> },
        { label: "Date", cell: (e) => <Day date={e.event_date} /> },
        { label: "Income", right: true, cell: (e) => <Money value={e.income} room={room} /> },
        { label: "Food and supplies", right: true, from: 910, cell: (e) => cost(e.food) },
        { label: "Other costs", right: true, from: 910, cell: (e) => cost(e.costs - e.food) },
        { label: "Profit", right: true, cell: (e) => <Money value={e.profit} strong={!!e.costs} room={room} /> },
        { label: "Margin", right: true, cell: (e) => <span className="num">{kept(e)}</span> },
      ]}
      foot={<tr className="is-total"><td>Total</td><td /><td className="is-right"><Money value={d.income} room={room} /></td><td className="is-right from-910">{cost(d.food)}</td><td className="is-right from-910">{cost(d.costs - d.food)}</td><td className="is-right"><Money value={d.profit} room={room} /></td><td className="is-right"><span className="num">{margin(d) ?? "–"}</span></td></tr>}
      phone={(e) => <><Two top={e.customer_name} bottom={<>{e.event_type} · <Day date={e.event_date} /></>} /><div className="right text-sm"><Money value={e.profit} /><div className="caption">{margin(e) ? `${margin(e)} of income` : kept(e)}</div></div></>}
    />
  );
}
export const eventProfitCsv = (d: EventProfit, range: Range) =>
  downloadCsv(`Profit per event ${range.label}`, ["Customer", "Event", "Booking", "Date", "Hall", "Guests", "Income before VAT", "Food and supplies", "Other costs", "Profit"], d.rows.map((e): Cell[] => [e.customer_name, e.event_type, e.booking_ref, e.event_date, e.hall, e.guests ? String(e.guests) : "", e.income, e.food, e.costs - e.food, e.profit]));
export function EventProfitNote({ d }: { d: EventProfit }) {
  const bare = d.rows.length - d.withCosts;
  return (
    <Note>
      Income is before VAT. Costs come from the bills and expenses entered “For an event”.
      {bare > 0 && ` ${bare === d.rows.length ? "None of these events has" : bare === 1 ? "One event has" : `${bare} events have`} a cost entered yet, so all of ${bare === 1 ? "its" : "their"} income shows as profit.`}
    </Note>
  );
}

// ---------- the VAT books ----------

const sign = (kind: string) => (kind === "invoice" ? 1 : -1);
export const salesRows = (d: Vat): Cell[][] => d.sales.map((s) => [s.doc_date, s.buyer_name, s.buyer_pan, s.bill_book_no, s.number, sign(s.kind) * s.taxable, sign(s.kind) * s.vat]);
export const purchaseRows = (d: Vat): Cell[][] => d.purchases.map((p) => [p.entry_date, p.payee, p.pan, p.reference, p.number, p.value, p.vat]);

/** Both registers and what is to pay, for one period */
export function VatBooks({ d, range, months, dim }: { d: Vat; range: Range; months: Period[]; dim?: boolean }) {
  const { can, today } = useSession();
  const { venue } = useVenue();
  const panel = usePanel();
  // the return for a BS month is due by the 25th of the next one
  const due = months.some((m) => m.start_date === range.from && m.end_date === range.to) ? addDays(range.to, 25) : null;
  const left = due ? daysBetween(today, due) : 0;
  const open = can("books.view");
  const unsettled = [d.unpaid.output > d.unpaid.input && `VAT ${rs(d.unpaid.output - d.unpaid.input)}`, d.unpaid.tds > 0 && `TDS ${rs(d.unpaid.tds)}`].filter(Boolean).join(" and ");
  const room = paisa(...d.sales.flatMap((s) => [s.taxable, s.vat]), ...d.purchases.flatMap((p) => [p.value, p.vat]));
  const excel = (name: string, head: string[], rows: Cell[][]) => rows.length > 0 && (
    <Button size="sm" variant="ghost" icon={<Download size={14} />} aria-label={`${name}, download for Excel`} onClick={() => downloadCsv(`${name} ${range.label}`, head, rows)} className="no-print">Excel</Button>
  );
  const settle = (
    <>
      <p className="text-sm muted">{unsettled ? `Not paid to the tax office yet, from all periods: ${unsettled}` : "Nothing is waiting for the tax office"}</p>
      {unsettled && can("books.post") && <Button onClick={() => panel.record("tax")}>Pay tax office</Button>}
    </>
  );
  if (!venue) return <Loading rows={6} />;
  // most small venues; a venue that was registered earlier still sees its registers
  if (!venue.vat_registered && !d.sales.length && !d.purchases.length)
    return (
      <div className={`col gap-16${dim ? " table-dim" : ""}`}>
        <div className="card">
          <EmptyState flat icon={Stamp} title="This venue is not registered for VAT" hint="When it registers, switch it on in Settings. New bookings then carry VAT, and this page adds it up for the return." action={can("settings.manage") && <Button href="/settings">Open settings</Button>} />
        </div>
        {unsettled && <div className="card pad flex items-center justify-between wrap gap-12 no-print">{settle}</div>}
      </div>
    );
  const name = (words: string, under: string, pan: string) => <Two top={words || "–"} bottom={[under, pan && `PAN ${pan}`].filter(Boolean).join(" · ") || undefined} />;
  return (
    <div className={`col gap-16${dim ? " table-dim" : ""}`}>
      <div className="card pad">
        <Figures>
          <Figure label="Collected on sales" value={rs(d.output)} note={`On ${rs(d.taxableSales)} before VAT`} />
          <Figure label="Paid on purchases" value={rs(d.input)} note={`On ${rs(d.purchaseValue)} before VAT`} />
          <Figure label={d.net >= 0 ? "To pay for this period" : "Carried forward"} value={rs(Math.abs(d.net))} note={due && (left < 0 ? `The return was due by ${formatBS(due)}` : `Return due by ${formatBS(due)}, ${inDays(left)}`)} />
        </Figures>
        <div className={`flex items-center justify-between wrap gap-12 no-print ${css.settle}`}>{settle}</div>
      </div>
      <Section title="Sales register" count={d.sales.length || undefined} action={excel("VAT sales register", ["Date", "Customer", "PAN", "VAT bill no.", "Our number", "Before VAT", "VAT"], salesRows(d))}>
        {d.sales.length ? (
          <DataTable card={false} rows={d.sales} id={(s) => s.id} open={(s) => panel.entry(s.entry_id)}
            cols={[
              { label: "Date", width: 104, cell: (s) => <Day date={s.doc_date} /> },
              { label: "Customer", width: "28%", cell: (s) => name(s.buyer_name, s.kind === "invoice" ? "" : "Credit note", s.buyer_pan) },
              { label: "VAT bill no.", cell: (s) => s.bill_book_no || <Dot label="Not given" tone="wait" /> },
              { label: "Our number", from: 910, cell: (s) => <span className="muted nowrap">{s.number}</span> },
              { label: "Before VAT", right: true, cell: (s) => <Money value={sign(s.kind) * s.taxable} room={room} /> },
              { label: "VAT", right: true, cell: (s) => <Money value={sign(s.kind) * s.vat} room={room} /> },
            ]}
            foot={<tr className="is-total"><td>Total</td><td /><td /><td className="from-910" /><td className="is-right"><Money value={d.taxableSales} room={room} /></td><td className="is-right"><Money value={d.output} room={room} /></td></tr>}
            phone={(s) => <><Two top={s.buyer_name} bottom={<><Day date={s.doc_date} /> · {s.kind === "invoice" ? (s.bill_book_no ? `Bill ${s.bill_book_no}` : "No VAT bill no.") : "Credit note"}</>} /><div className="right text-sm"><Money value={sign(s.kind) * s.vat} /><div className="caption num">on {rs(sign(s.kind) * s.taxable)}</div></div></>}
          />
        ) : <EmptyState icon={ReceiptText} title="No sales in this period" hint="An event goes in the register when it is marked completed" />}
      </Section>
      <Section title="Purchase register" count={d.purchases.length || undefined} action={excel("VAT purchase register", ["Date", "Supplier", "PAN", "Bill no.", "Our number", "Before VAT", "VAT"], purchaseRows(d))}>
        {d.purchases.length ? (
          <DataTable card={false} rows={d.purchases} id={(p) => p.entry_id} open={open ? (p) => panel.entry(p.entry_id) : undefined}
            cols={[
              { label: "Date", width: 104, cell: (p) => <Day date={p.entry_date} /> },
              { label: "Supplier", width: "28%", cell: (p) => name(p.payee, p.type === "reversal" ? "Reversed" : "", p.pan) },
              { label: "Bill no.", cell: (p) => <span className="flex wrap items-center gap-8"><span className="nowrap">{p.reference || "–"}</span>{!p.pan && p.type !== "reversal" && <Dot label="No PAN" tone="wait" />}</span> },
              { label: "Our number", from: 910, cell: (p) => <span className="muted nowrap">{p.number}</span> },
              { label: "Before VAT", right: true, cell: (p) => <Money value={p.value} room={room} /> },
              { label: "VAT", right: true, cell: (p) => <Money value={p.vat} room={room} /> },
            ]}
            foot={<tr className="is-total"><td>Total</td><td /><td /><td className="from-910" /><td className="is-right"><Money value={d.purchaseValue} room={room} /></td><td className="is-right"><Money value={d.input} room={room} /></td></tr>}
            phone={(p) => <><Two top={p.payee || "–"} bottom={<><Day date={p.entry_date} /> · {p.reference || p.number}</>} /><div className="right text-sm"><Money value={p.vat} /><div className="caption num">on {rs(p.value)}</div></div></>}
          />
        ) : <EmptyState icon={ReceiptText} title="No bills with VAT in this period" />}
      </Section>
      <Note>A working paper for the VAT return. The VAT bill itself comes from your approved bill book, and the register keeps its number. Check it with your accountant before filing.</Note>
    </div>
  );
}
