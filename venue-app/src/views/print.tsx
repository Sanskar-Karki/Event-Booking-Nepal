"use client";

import { Printer } from "lucide-react";
import { Failed, Loading } from "@/components/kit";
import { useGet } from "@/lib/api";
import type { EntryDetail, EventDetail, VenueInfo } from "@/lib/types";
import { formatAD, formatBS } from "@/shared/dates";
import { amt, inWords, rs } from "@/shared/money";
import { Button } from "@/ui/button";
import css from "./print.module.css";

/** Paper for the customer: a receipt for money, or the bill for an event */
export function PrintView({ id }: { id: string }) {
  const q = useGet<EntryDetail>(`/entries/${id}`);
  const eventId = q.data?.entry.event_id;
  const ev = useGet<EventDetail>(eventId ? `/events/${eventId}` : null).data;
  const v = useGet<VenueInfo>("/venue").data?.venue;
  if (q.error) return <div className={css.pad}><Failed error={q.error} retry={() => void q.refetch()} /></div>;
  if (!q.data || !v || (eventId && !ev)) return <div className={css.wait}><Loading rows={5} /></div>;
  const { entry: e } = q.data;
  const doc = ev?.documents.find((d) => d.entry_id === e.id);
  const E = ev?.event;
  const refund = e.type === "refund";
  const title = doc ? (doc.kind === "invoice" ? "Bill" : "Credit note") : refund ? "Refund voucher" : "Receipt";
  const first = doc?.kind === "invoice" && e.type === "event_income" && E?.taxable === doc.taxable && E;
  const lines: [string, number][] = first
    ? ([["Hall rent", E.hall_amount], ["Catering", E.catering_amount], ["Other services", E.service_amount], ["Discount", -E.discount]] as [string, number][]).filter(([, a]) => a)
    : doc ? [[doc.reason || e.narration, doc.taxable]] : [[e.narration, e.amount]];
  const total = doc ? doc.total : e.amount;
  const left = E ? (E.status === "completed" ? E.receivable : Math.max(0, E.total - E.advances)) : 0;
  return (
    <div className={css.page}>
      <div className={`no-print ${css.bar}`}>
        <Button variant="primary" icon={<Printer size={16} />} onClick={() => window.print()}>Print</Button>
      </div>
      <div className={css.paper}>
        <div className={css.head}>
          <div>
            <p className="h3">{v.name}</p>
            <p className="text-sm muted">{v.address.includes(v.city) ? v.address : [v.address, v.city].filter(Boolean).join(", ")}</p>
            <p className="text-sm muted">{[v.phone, v.pan && `PAN ${v.pan}`].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="right">
            <p className="h3">{title}</p>
            <p className="text-sm num">{doc?.number ?? e.number}</p>
            <p className="text-sm muted">{formatBS(e.entry_date)}</p>
            <p className="caption">{formatAD(e.entry_date)}</p>
          </div>
        </div>
        {e.reversed_by && <p className="text-md strong late mt-16">Cancelled. Replaced by {e.reversed_by_number}.</p>}
        <div className={css.who}>
          <p className="text-sm muted">{refund ? "Paid to" : doc ? "For" : "Received from"}</p>
          <p className="text-md strong">{e.customer_name ?? e.payee}</p>
          {E && <p className="text-sm muted">{[E.customer_phone, E.customer_pan && `PAN ${E.customer_pan}`].filter(Boolean).join(" · ")}<br />{E.event_type} on {formatBS(E.event_date)} · {E.booking_ref}</p>}
        </div>
        <table className={css.lines}>
          <tbody>
            {lines.map(([l, a]) => <tr key={l}><td>{l}</td><td>{amt(a)}</td></tr>)}
            {doc && doc.vat > 0 && <tr><td>VAT</td><td>{amt(doc.vat)}</td></tr>}
            <tr className={css.total}><td>Total</td><td>{rs(total)}</td></tr>
          </tbody>
        </table>
        <p className="text-sm muted mt-8">{inWords(total)}</p>
        <p className="text-sm muted mt-16">
          {[e.method && `${refund ? "Paid" : "Received"} by ${e.method}`, e.reference && e.reference !== E?.booking_ref && `ref. ${e.reference}`, E && E.status !== "cancelled" && (left > 0 ? `${rs(left)} left to pay today` : "Nothing left to pay")].filter(Boolean).join(" · ")}
        </p>
        <div className={`flex justify-between text-xs muted ${css.sign}`}>
          <div className={css.signLine}>Customer</div>
          <div className={`right ${css.signLine}`}>{e.created_by_name}</div>
        </div>
        {doc && v.vat_registered && <p className={`caption ${css.vat}`}>This is a statement of the amount. The VAT invoice is issued from the venue&apos;s approved billing book or software.</p>}
      </div>
    </div>
  );
}
