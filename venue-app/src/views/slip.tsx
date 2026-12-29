"use client";

import { Printer } from "lucide-react";
import { Failed, Loading } from "@/components/kit";
import { useGet } from "@/lib/api";
import { formatADLong, formatBS, fullAddress, rs } from "@/lib/format";
import type { EventDetail, VenueInfo } from "@/lib/types";
import { todayNepal } from "@/shared/dates";
import { amt } from "@/shared/money";
import { Button } from "@/ui/button";
import css from "./print.module.css";

/**
 * What was agreed, on one sheet for the family: the date, the hall, the price line by line and what is paid.
 * It is not a receipt, so its copies are not counted. The notes stay out: they are the venue's own.
 */
export function SlipView({ id }: { id: string }) {
  const q = useGet<EventDetail>(`/events/${id}`);
  const v = useGet<VenueInfo>("/venue").data?.venue;
  if (q.error) return <main className={css.pad}><Failed title="Booking slip" error={q.error} retry={() => void q.refetch()} back={{ href: "/events", label: "Go to Bookings" }} /></main>;
  if (!q.data || !v) return <div className={css.wait}><Loading rows={5} /></div>;
  const { event: e, entries } = q.data;
  const held = e.status === "tentative";
  const left = Math.max(0, e.total - e.advances);
  const paid = entries.filter((x) => (x.type === "collection" || x.type === "refund") && !x.reversed_by).reverse();
  const lines: [string, string, number][] = [
    ["Hall rent", e.hall, e.hall_amount],
    ["Food", [e.menu, e.plate_rate > 0 && `${rs(e.plate_rate)} × ${e.guests.toLocaleString("en-IN")} guests`].filter(Boolean).join(", "), e.catering_amount],
    ...(e.services.length ? e.services.map((s): [string, string, number] => [s.name, "", s.amount]) : ([["Services", "", e.service_amount]] as [string, string, number][])),
    ["Discount", "", -e.discount],
    ["VAT", "", e.vat_amount],
  ];
  const facts: [string, React.ReactNode][] = [
    ["Event", e.event_type],
    ["Date", <>{formatBS(e.event_date)}<br /><span className="caption">{formatADLong(e.event_date)}</span></>],
    ["Time", e.shift || "Not decided"],
    ["Hall", e.hall || "Not decided"],
    ["Guests", e.guests ? e.guests.toLocaleString("en-IN") : "Not decided"],
  ];
  return (
    <div className={css.page}>
      <div className={`no-print ${css.bar}`}>
        <Button variant="primary" icon={<Printer size={16} />} onClick={() => window.print()}>Print</Button>
      </div>
      <main className={css.paper}>
        <div className={css.head}>
          <div>
            <p className="h3">{v.name}</p>
            <p className="text-sm muted">{fullAddress(v)}</p>
            <p className="text-sm muted">{[v.phone, v.pan && `PAN ${v.pan}`].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="right">
            <h1 className="h3">Booking slip</h1>
            <p className="text-sm num">{e.booking_ref}</p>
            <p className="text-sm muted">{formatBS(todayNepal())}</p>
            <p className="caption">Not a tax invoice</p>
          </div>
        </div>
        {held && <p className="text-sm strong mt-16">{e.hold_until ? `On hold until ${formatBS(e.hold_until)}. ` : "On hold. "}The booking is confirmed when the advance is paid.</p>}
        <div className={css.who}>
          <p className="text-sm muted">For</p>
          <p className="text-md strong">{e.customer_name}</p>
          {(e.customer_phone || e.customer_pan) && <p className="text-sm muted">{[e.customer_phone, e.customer_pan && `PAN ${e.customer_pan}`].filter(Boolean).join(" · ")}</p>}
        </div>
        <dl className={css.facts}>
          {facts.map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}
        </dl>
        <table className={css.lines}>
          <caption className="sr-only">Price</caption>
          <tbody>
            {lines.filter(([, , a]) => a).map(([l, more, a], i) => <tr key={i}><td>{l}{more && <span className="caption"> {more}</span>}</td><td>{amt(a)}</td></tr>)}
            <tr className={css.total}><td>Total</td><td>{e.total ? rs(e.total) : "Not agreed yet"}</td></tr>
          </tbody>
        </table>
        {e.total > 0 && (
          <table className={`${css.lines} mt-24`}>
            <caption className="sr-only">Payments</caption>
            <tbody>
              {paid.map((x) => <tr key={x.id}><td>{x.type === "refund" ? "Given back" : "Paid"} on {formatBS(x.entry_date)}{x.method && `, ${x.method}`}<span className="caption"> {x.number}</span></td><td>{amt(x.type === "refund" ? -x.amount : x.amount)}</td></tr>)}
              {!paid.length && <tr><td>Paid so far</td><td>{amt(0)}</td></tr>}
              <tr className={css.total}><td>Left to pay</td><td>{left ? rs(left) : "Nothing"}</td></tr>
            </tbody>
          </table>
        )}
        <div className={`flex justify-between text-xs muted ${css.sign}`}>
          <div className={css.signLine}>Customer</div>
          <div className={`right ${css.signLine}`}>For {v.name}</div>
        </div>
      </main>
    </div>
  );
}
