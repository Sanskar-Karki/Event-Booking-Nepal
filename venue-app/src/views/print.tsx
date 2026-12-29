"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Printer } from "lucide-react";
import { Failed, Loading } from "@/components/kit";
import { useGet, useSave } from "@/lib/api";
import { formatAD, formatBS, fullAddress, rs } from "@/lib/format";
import type { EntryDetail, EventDetail, VenueInfo } from "@/lib/types";
import { todayNepal } from "@/shared/dates";
import { amt, inWords } from "@/shared/money";
import { Button } from "@/ui/button";
import css from "./print.module.css";

/**
 * Paper for the customer: a receipt for money, or the statement for an event. Never a tax invoice: the VAT bill
 * comes from the venue's own bill book or billing software, and its number is shown here when it was given.
 * Every printout is counted, so the first says "Original" and every later one "Copy of original (n)".
 */
export function PrintView({ id }: { id: string }) {
  const q = useGet<EntryDetail>(`/entries/${id}`);
  const { save } = useSave();
  // the copy number on paper right now; null shows the count as loaded
  const [copy, setCopy] = useState<number | null>(null);
  const button = useRef(false);
  const loaded = !!q.data;
  const { refetch } = q;
  useEffect(() => {
    if (!loaded) return;
    // Ctrl+P or the browser menu: count it too
    const before = () => void (button.current || save("POST", `/entries/${id}/prints`, {}));
    // the label goes back to the count only once the print dialog is done, wherever print() does not wait
    const after = () => {
      button.current = false;
      setCopy(null);
      void refetch();
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, [loaded, id, save, refetch]);
  const printNow = async () => {
    const r = await save<{ copy: number }>("POST", `/entries/${id}/prints`, {});
    if (!r) return;
    flushSync(() => setCopy(r.copy));
    button.current = true;
    window.print();
  };
  const eventId = q.data?.entry.event_id;
  const ev = useGet<EventDetail>(eventId ? `/events/${eventId}` : null).data;
  const v = useGet<VenueInfo>("/venue").data?.venue;
  if (q.error) return <main className={css.pad}><Failed title="Print" error={q.error} retry={() => void q.refetch()} back={{ href: "/", label: "Go to Home" }} /></main>;
  if (!q.data || !v || (eventId && !ev)) return <div className={css.wait}><Loading rows={5} /></div>;
  const { entry: e } = q.data;
  const doc = ev?.documents.find((d) => d.entry_id === e.id);
  const E = ev?.event;
  const refund = e.type === "refund";
  const title = doc ? (doc.kind === "invoice" ? "Event statement" : "Credit note") : refund ? "Refund voucher" : "Money receipt";
  const n = copy ?? e.prints;
  const first = doc?.kind === "invoice" && e.type === "event_income" && E?.taxable === doc.taxable && E;
  const lines: [string, number][] = first
    ? ([["Hall rent", E.hall_amount], ["Catering", E.catering_amount], ["Other services", E.service_amount], ["Discount", -E.discount]] as [string, number][]).filter(([, a]) => a)
    : doc ? [[doc.reason || e.narration, doc.taxable]] : [[e.narration, e.amount]];
  const total = doc ? doc.total : e.amount;
  const left = E ? (E.status === "completed" ? E.receivable : Math.max(0, E.total - E.advances)) : 0;
  return (
    <div className={css.page}>
      <div className={`no-print ${css.bar}`}>
        <Button variant="primary" icon={<Printer size={16} />} onClick={() => void printNow()}>{n === 0 ? "Print" : `Print copy ${n}`}</Button>
      </div>
      <main className={css.paper}>
        <div className={css.head}>
          <div>
            <p className="h3">{v.name}</p>
            <p className="text-sm muted">{fullAddress(v)}</p>
            <p className="text-sm muted">{[v.phone, v.pan && `PAN ${v.pan}`].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="right">
            <h1 className="h3">{title}</h1>
            <p className="text-sm strong">{n === 0 ? "Original" : `Copy of original (${n})`}</p>
            <p className="caption">Not a tax invoice</p>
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
          {[e.method && `${refund ? "Paid" : "Received"} by ${e.method}`, e.reference && e.reference !== E?.booking_ref && `ref. ${e.reference}`, e.bill_book_no && `VAT bill no. ${e.bill_book_no} (from the venue's bill book)`, E && E.status !== "cancelled" && (left > 0 ? `Left to pay as of ${formatBS(todayNepal())}: ${rs(left)}` : "Nothing left to pay")].filter(Boolean).join(" · ")}
        </p>
        <div className={`flex justify-between text-xs muted ${css.sign}`}>
          <div className={css.signLine}>Customer</div>
          <div className={`right ${css.signLine}`}>{e.created_by_name}</div>
        </div>
        {v.vat_registered && <p className={`caption ${css.vat}`}>{doc ? "This is a statement of the amount." : "This receipt records money received."} The VAT bill is issued from the venue&apos;s approved bill book or billing software.</p>}
      </main>
    </div>
  );
}
