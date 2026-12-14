import { AlertCircle, CalendarDays, Check, Clock, Inbox, Phone, Users } from "lucide-react";
import { npr } from "@/lib/venues";
import { halls, novExpenses, novIncome, payables, receivables, timelineDays, wedding, weddingTotal } from "@/lib/owner-demo";

const ic = { size: 16, strokeWidth: 1.5, "aria-hidden": true } as const;

export function AppWindow({ title, meta, children, className = "" }: { title: string; meta?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`app-window ${className}`}>
      <div className="app-bar"><span>{title}</span>{meta && <span className="mono muted">{meta}</span>}</div>
      <div className="app-body">{children}</div>
    </div>
  );
}

/* ---------- story visuals ---------- */

export function EnquiryVisual() {
  return (
    <AppWindow title="Enquiries" meta="3 new">
      <ul className="inbox">
        <li className="is-new">
          <span className="avatar">RS</span>
          <div>
            <div className="row-between"><strong>Ramesh Shrestha</strong><span className="mono muted">10:42</span></div>
            <span>Wedding · Sat 19 Dec · 450 guests</span>
            <span className="muted">Is the Garden Lawn free? We need dinner for everyone.</span>
          </div>
        </li>
        <li>
          <span className="avatar">AT</span>
          <div>
            <div className="row-between"><strong>Anu Tamang</strong><span className="mono muted">09:15</span></div>
            <span>Birthday · Sat 12 Dec · 80 guests</span>
          </div>
        </li>
        <li>
          <span className="avatar">BB</span>
          <div>
            <div className="row-between"><strong>Bishal Basnet</strong><span className="mono muted">Yesterday</span></div>
            <span>Engagement · Fri 18 Dec · 200 guests</span>
          </div>
        </li>
      </ul>
      <div className="source-row muted"><Inbox {...ic} /> From your Sewa listing, phone and walk-ins, in one inbox</div>
    </AppWindow>
  );
}

export function HoldVisual() {
  const booked = new Set([5, 6, 12, 13, 18, 20, 26, 27]);
  return (
    <AppWindow title="Garden Lawn" meta="December 2026">
      <div className="cal-grid big">
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => <span key={d} className="cal-dow">{d}</span>)}
        <span /><span />
        {Array.from({ length: 31 }, (_, i) => {
          const n = i + 1;
          const cls = n === 19 ? "is-new-hold" : booked.has(n) ? "is-booked" : "";
          return <span key={n} className={`cal-day ${cls}`}>{n}</span>;
        })}
      </div>
      <div className="hold-note">
        <span className="tag-hold">On hold</span>
        <span>Sat 19 Dec held for Shrestha wedding until Tue 15 Dec</span>
      </div>
    </AppWindow>
  );
}

export function ReceiptVisual() {
  return (
    <AppWindow title="Receipt R-1042" meta="Paid">
      <div className="receipt">
        <div className="receipt-row"><span className="muted">Received from</span><strong>Ramesh Shrestha</strong></div>
        <div className="receipt-row"><span className="muted">For</span><span>Advance, Shrestha wedding, 19 Dec</span></div>
        <div className="receipt-row"><span className="muted">Method</span><span>Bank transfer</span></div>
        <div className="receipt-amount"><span className="muted">Amount</span><strong className="mono">{npr(wedding.advance)}</strong></div>
        <div className="progress" role="img" aria-label={`${Math.round((wedding.advance / weddingTotal) * 100)}% of the booking paid`}>
          <span style={{ width: `${(wedding.advance / weddingTotal) * 100}%` }} />
        </div>
        <div className="row-between small-row"><span className="muted">Paid {npr(wedding.advance)} of {npr(weddingTotal)}</span><span className="muted">Balance {npr(weddingTotal - wedding.advance)}</span></div>
        <div className="posted"><Check {...ic} /> Posted to income, December</div>
      </div>
    </AppWindow>
  );
}

export function ScheduleVisual() {
  const rows = [
    { t: "08:00", what: "Lawn cleaned, tents up", who: "Ground team, 4" },
    { t: "12:00", what: "Stage and flowers", who: "Himal Decor" },
    { t: "15:00", what: "Kitchen starts dinner for 450", who: "Kitchen, 6" },
    { t: "17:30", what: "Guests arrive, welcome drinks", who: "Service, 8" },
    { t: "22:30", what: "Music ends, clean-up", who: "All staff" },
  ];
  return (
    <AppWindow title="Run sheet · Shrestha wedding" meta="Sat 19 Dec">
      <ol className="runsheet">
        {rows.map((r) => (
          <li key={r.t}><span className="mono">{r.t}</span><div><strong>{r.what}</strong><span className="muted">{r.who}</span></div></li>
        ))}
      </ol>
    </AppWindow>
  );
}

export function ExpenseVisual() {
  return (
    <AppWindow title="Expenses · Shrestha wedding" meta={npr(wedding.costs.reduce((a, c) => a + c.amt, 0))}>
      <ul className="lines">
        {wedding.costs.map((c) => (
          <li key={c.label}><span>{c.label}</span><span className="mono">−{npr(c.amt)}</span></li>
        ))}
      </ul>
      <div className="posted"><Check {...ic} /> Each bill is filed against this event and the month</div>
    </AppWindow>
  );
}

export function MarginVisual() {
  const cost = wedding.costs.reduce((a, c) => a + c.amt, 0);
  const margin = weddingTotal - cost;
  return (
    <AppWindow title="Event result · Shrestha wedding" meta="Closed">
      <dl className="margin">
        <div><dt>Billed</dt><dd className="mono">{npr(weddingTotal)}</dd></div>
        <div><dt>Costs</dt><dd className="mono">−{npr(cost)}</dd></div>
        <div className="margin-total"><dt>Margin</dt><dd className="mono">{npr(margin)}</dd></div>
      </dl>
      <div className="split-bar" role="img" aria-label={`Costs ${Math.round((cost / weddingTotal) * 100)}%, margin ${Math.round((margin / weddingTotal) * 100)}%`}>
        <span className="cost" style={{ width: `${(cost / weddingTotal) * 100}%` }} />
        <span className="keep" style={{ width: `${(margin / weddingTotal) * 100}%` }} />
      </div>
      <div className="row-between small-row">
        <span className="with-icon"><i className="key key-cost" />Costs {Math.round((cost / weddingTotal) * 100)}%</span>
        <span className="with-icon"><i className="key key-keep" />Margin {Math.round((margin / weddingTotal) * 100)}%</span>
      </div>
    </AppWindow>
  );
}

/* ---------- booking section ---------- */

export function HallTimeline() {
  return (
    <AppWindow title="All spaces" meta="14 – 20 Dec 2026" className="timeline-window">
      <div className="timeline" role="table" aria-label="Bookings by space, 14 to 20 December">
        <div className="tl-row tl-head" role="row">
          <span role="columnheader" className="tl-name" />
          {timelineDays.map((d) => <span key={d} role="columnheader" className={`tl-day ${d.startsWith("Sat") ? "is-today" : ""}`}>{d}</span>)}
        </div>
        {halls.map((h) => (
          <div key={h.name} className="tl-row" role="row">
            <span role="rowheader" className="tl-name">{h.name}</span>
            <div className="tl-track">
              {h.events.map((e) => (
                <span key={e.label} className={`tl-event${"hold" in e && e.hold ? " is-hold" : ""}`} style={{ gridColumn: `${e.start + 1} / span ${e.len}` }}>{e.label}</span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </AppWindow>
  );
}

export function BookingDetail() {
  const paid = wedding.advance / weddingTotal;
  return (
    <AppWindow title="Booking B-2291" meta="Confirmed">
      <div className="bd">
        <strong className="bd-title">{wedding.name}</strong>
        <ul className="bd-facts">
          <li><CalendarDays {...ic} />{wedding.date} · {wedding.space}</li>
          <li><Users {...ic} />{wedding.guests} guests · {npr(wedding.perPlate)} / plate</li>
          <li><Phone {...ic} />{wedding.contact} · <span className="mono">{wedding.phone}</span></li>
          <li><Clock {...ic} />Setup from 08:00 · music until 22:30</li>
        </ul>
        <div className="bd-pay">
          <div className="row-between"><span className="muted">Payment</span><span className="mono">{Math.round(paid * 100)}% paid</span></div>
          <div className="progress"><span style={{ width: `${paid * 100}%` }} /></div>
          <div className="row-between small-row"><span>{npr(wedding.advance)} received</span><span className="muted">{npr(weddingTotal - wedding.advance)} due 19 Dec</span></div>
        </div>
      </div>
    </AppWindow>
  );
}

/* ---------- accounting section ---------- */

export function ExpenseBreakdown() {
  const total = novExpenses.reduce((a, e) => a + e.amt, 0);
  const max = Math.max(...novExpenses.map((e) => e.amt));
  return (
    <AppWindow title="Where the money went" meta="November">
      <ul className="ranked">
        {novExpenses.map((e) => (
          <li key={e.label}>
            <div className="row-between"><span>{e.label}</span><span className="mono">{npr(e.amt)} <span className="muted">{((e.amt / total) * 100).toFixed(0)}%</span></span></div>
            <div className="ranked-bar"><span style={{ width: `${(e.amt / max) * 100}%` }} /></div>
          </li>
        ))}
      </ul>
      <div className="row-between total-row"><span>Total expenses</span><strong className="mono">{npr(total)}</strong></div>
    </AppWindow>
  );
}

export function PnL() {
  const inc = novIncome.reduce((a, e) => a + e.amt, 0);
  const exp = novExpenses.reduce((a, e) => a + e.amt, 0);
  return (
    <AppWindow title="Profit and loss" meta="November 2026">
      <table className="pnl">
        <tbody>
          <tr className="pnl-group"><th colSpan={2}>Income</th></tr>
          {novIncome.map((r) => <tr key={r.label}><td>{r.label}</td><td className="mono num">{npr(r.amt)}</td></tr>)}
          <tr className="pnl-sub"><td>Total income</td><td className="mono num">{npr(inc)}</td></tr>
          <tr className="pnl-group"><th colSpan={2}>Expenses</th></tr>
          {novExpenses.map((r) => <tr key={r.label}><td>{r.label}</td><td className="mono num">−{npr(r.amt)}</td></tr>)}
          <tr className="pnl-sub"><td>Total expenses</td><td className="mono num">−{npr(exp)}</td></tr>
          <tr className="pnl-net"><td>Net profit</td><td className="mono num">{npr(inc - exp)}</td></tr>
        </tbody>
      </table>
    </AppWindow>
  );
}

export function Receivables() {
  const total = receivables.reduce((a, r) => a + r.amt, 0);
  return (
    <AppWindow title="Customers owe you" meta={npr(total)}>
      <ul className="dues">
        {receivables.map((r) => (
          <li key={r.who}>
            <div><strong>{r.who}</strong><span className="muted">{r.note}</span></div>
            <div className="dues-end">
              <span className="mono">{npr(r.amt)}</span>
              <span className={`status status-${r.status}`}>
                {r.status === "overdue" ? <AlertCircle size={14} strokeWidth={1.5} aria-hidden /> : <Clock size={14} strokeWidth={1.5} aria-hidden />}
                {r.when}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </AppWindow>
  );
}

export function Payables() {
  const total = payables.reduce((a, r) => a + r.amt, 0);
  return (
    <AppWindow title="You owe" meta={npr(total)}>
      <ul className="dues">
        {payables.map((r) => (
          <li key={r.who}>
            <div><strong>{r.who}</strong><span className="muted">{r.note}</span></div>
            <div className="dues-end"><span className="mono">{npr(r.amt)}</span><span className="status status-ok"><Clock size={14} strokeWidth={1.5} aria-hidden />{r.when}</span></div>
          </li>
        ))}
      </ul>
    </AppWindow>
  );
}
