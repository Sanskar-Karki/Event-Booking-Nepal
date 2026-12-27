import type { Metadata } from "next";
import { site } from "@/lib/site";
import { ArrowDown, CalendarDays, FileBarChart, Receipt, Wallet } from "lucide-react";
import Story, { type Step } from "@/components/owner/Story";
import ProfitChart from "@/components/owner/ProfitChart";
import {
  BookingDetail, EnquiryVisual, ExpenseBreakdown, ExpenseVisual, HallTimeline, HoldVisual,
  MarginVisual, Payables, PnL, ReceiptVisual, Receivables, ScheduleVisual,
} from "@/components/owner/visuals";
import { months, novExpenses, novIncome } from "@/lib/owner-demo";
import { npr } from "@/lib/venues";

export const metadata: Metadata = {
  title: "Venue booking & accounting software",
  description: "One app for venue owners: enquiries, availability, bookings, advances, expenses, profit and loss, and money owed, all connected.",
  alternates: { canonical: "/business" },
};

const faqs = [
  ["Do I need to list my venue on Sewa to use the software?", "No. You can use the booking and accounting tools on their own. Listing your venue is optional and brings in booking requests from customers."],
  ["Can I manage more than one hall?", "Yes. Each hall, lawn or room gets its own calendar, and reports can be seen per space or for the whole venue."],
  ["How are advances and balances tracked?", "When you record an advance it is saved as income against that booking. The remaining balance shows on the booking until it is paid."],
  ["Can my staff use it?", "Yes. Add staff accounts and choose what each person can see, so a manager can take bookings without seeing the full accounts."],
  ["Can I export my accounts?", "Yes. Reports export to Excel and PDF for your accountant."],
];

const steps: Step[] = [
  { kicker: "Enquiry", title: "A customer asks about a date", text: "Requests from your Sewa listing, phone calls and walk-ins land in one inbox, with the date, event and guest count already filled in.", visual: <EnquiryVisual /> },
  { kicker: "Availability", title: "Check the calendar and hold the date", text: "See every hall at a glance. Put a hold on the date while the family decides, with an expiry so it frees itself if they don’t.", visual: <HoldVisual /> },
  { kicker: "Payment", title: "Take the advance, print the receipt", text: "Record the advance in a few taps. The receipt is ready to share and the money is already in your income for the month.", visual: <ReceiptVisual /> },
  { kicker: "Planning", title: "Plan the day", text: "A run sheet for setup, kitchen and service, with who is doing what. Everyone on staff sees the same plan.", visual: <ScheduleVisual /> },
  { kicker: "Expenses", title: "Pay vendors against the event", text: "Decor, food, wages and generator fuel are filed against this wedding, so nothing gets lost in a general pile of bills.", visual: <ExpenseVisual /> },
  { kicker: "Result", title: "See what the event earned", text: "When the balance is paid the event closes and you see its margin straight away. Then it rolls into your monthly reports.", visual: <MarginVisual /> },
];

const nov = months.find((m) => m.m === "Nov")!;
const oct = months.find((m) => m.m === "Oct")!;
const pct = (a: number, b: number) => `${a >= b ? "+" : "−"}${Math.abs(Math.round(((a - b) / b) * 100))}%`;

export default function BusinessPage() {
  const inc = novIncome.reduce((a, e) => a + e.amt, 0);
  const exp = novExpenses.reduce((a, e) => a + e.amt, 0);

  return (
    <>
      {/* 1. hero: the product up front */}
      <section className="biz-top wrap">
        <div className="biz-hero-text reveal">
          <p className="eyebrow">Sewa for Business</p>
          <h1 className="display">Bookings and accounts in one app</h1>
          <p className="lead">From the first enquiry to the month’s profit. Every booking you take updates your calendar, your income and your reports on its own.</p>
          <div className="actions">
            <a href="#contact" className="btn btn-primary">Request a demo</a>
            <a href="#story" className="btn btn-secondary">See how it works <ArrowDown size={16} strokeWidth={1.5} aria-hidden /></a>
          </div>
        </div>
        <div className="biz-collage" aria-hidden>
          <div className="collage-a"><HallTimeline /></div>
          <div className="collage-b"><BookingDetail /></div>
          <div className="collage-c"><ReceiptVisual /></div>
        </div>
      </section>

      <nav className="biz-tabs wrap" aria-label="On this page">
        <a href="#story"><span className="mono">01</span>How a booking flows</a>
        <a href="#bookings"><CalendarDays size={16} strokeWidth={1.5} aria-hidden />Booking management</a>
        <a href="#accounts"><Wallet size={16} strokeWidth={1.5} aria-hidden />Accounting and finance</a>
        <a href="#faq"><FileBarChart size={16} strokeWidth={1.5} aria-hidden />Questions</a>
      </nav>

      {/* 2. scroll story */}
      <section id="story" className="wrap section story-section">
        <header className="section-intro reveal">
          <p className="eyebrow">How a booking flows</p>
          <h2 className="display-sm">From the first call to the final profit</h2>
          <p className="lead">Follow one wedding through Sewa. Scroll, and the screen on the right follows along.</p>
        </header>
        <Story steps={steps} />
      </section>

      {/* 3. booking management */}
      <section id="bookings" className="wrap section">
        <header className="section-intro reveal">
          <p className="eyebrow">Booking management</p>
          <h2 className="display-sm">Every hall, every date, every customer</h2>
          <p className="lead">One timeline for all your spaces. Click any booking for the customer, the guest count, the run sheet and what is still owed.</p>
        </header>
        <div className="reveal"><HallTimeline /></div>
        <div className="bm-grid">
          <div className="reveal"><BookingDetail /></div>
          <ul className="bm-list reveal">
            <li><strong>No double bookings</strong><span>A date that is booked or on hold can’t be given away twice, even by two staff at once.</span></li>
            <li><strong>Holds that expire</strong><span>Hold a date for a few days. If the customer doesn’t confirm, it opens up again on its own.</span></li>
            <li><strong>Customer history</strong><span>See past events for a family or company before you quote, with what they paid last time.</span></li>
            <li><strong>Packages and menus</strong><span>Set per-plate prices, hall rent and add-ons once. Quotes add up by themselves.</span></li>
            <li><strong>Reminders</strong><span>Balance reminders go out before the event so you are not chasing money on the day.</span></li>
            <li><strong>Staff roles</strong><span>Managers take bookings. Only you see the full accounts.</span></li>
          </ul>
        </div>
      </section>

      {/* 4. accounting & finance */}
      <section id="accounts" className="wrap section">
        <header className="section-intro reveal">
          <p className="eyebrow">Accounting and finance</p>
          <h2 className="display-sm">Know where every rupee went</h2>
          <p className="lead">Income comes in from bookings, expenses are filed against events, and the books stay in order without a separate ledger.</p>
        </header>

        <div className="stat-row reveal">
          <div className="stat"><span>Income, November</span><strong className="mono">{npr(inc)}</strong><em>{pct(nov.income, oct.income)} vs October</em></div>
          <div className="stat"><span>Expenses, November</span><strong className="mono">{npr(exp)}</strong><em>{pct(nov.expenses, oct.expenses)} vs October</em></div>
          <div className="stat"><span>Net profit, November</span><strong className="mono">{npr(inc - exp)}</strong><em>{pct(nov.profit, oct.profit)} vs October</em></div>
          <div className="stat"><span>Margin, November</span><strong className="mono">{Math.round(((inc - exp) / inc) * 100)}%</strong><em>{Math.round((oct.profit / oct.income) * 100)}% in October</em></div>
        </div>

        <div className="acc-main">
          <div className="reveal"><ProfitChart /></div>
          <div className="reveal"><ExpenseBreakdown /></div>
        </div>

        <div className="acc-second">
          <div className="reveal"><PnL /></div>
          <div className="acc-dues">
            <div className="reveal"><Receivables /></div>
            <div className="reveal"><Payables /></div>
            <ul className="acc-points reveal">
              <li><Receipt size={16} strokeWidth={1.5} aria-hidden />Receipts and invoices with your venue’s name</li>
              <li><FileBarChart size={16} strokeWidth={1.5} aria-hidden />Profit and loss, cash flow and per-event margin</li>
              <li><Wallet size={16} strokeWidth={1.5} aria-hidden />Cash, bank and wallet accounts kept apart</li>
            </ul>
          </div>
        </div>
      </section>

      {/* 5. faq */}
      <section id="faq" className="wrap section faq" aria-labelledby="faq-title">
        <h2 id="faq-title" className="display-sm reveal">Questions owners ask</h2>
        <div className="faq-list">
          {faqs.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faqs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
          }) }}
        />
      </section>

      {/* 6. cta */}
      <section id="contact" className="wrap section">
        <div className="cta-band reveal">
          <div>
            <h2 className="display-sm">Want to try it at your venue?</h2>
            <p className="muted">We’ll set it up with your halls, prices and this month’s bookings</p>
          </div>
          <a href={`mailto:${site.contactEmail}`} className="btn btn-primary">Request a demo</a>
        </div>
      </section>
    </>
  );
}
