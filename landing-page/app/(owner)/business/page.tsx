import type { Metadata } from "next";
import Image from "next/image";
import HallWeeks from "@/components/HallWeeks";
import { ArrowDown, Plus } from "lucide-react";
import Shot, { HeroShot, type Pair } from "@/components/owner/Shot";
import Story, { type Step } from "@/components/owner/Story";
import { app } from "@/lib/app-pictures";
import { demo, site, start } from "@/lib/site";

export const metadata: Metadata = {
  title: "Sewa for Business: bookings and accounts for party palaces",
  description: "One app for party palaces in Nepal: a calendar with morning and evening for every hall, bookings, advances, supplier bills, profit per event and the books, in Nepali dates.",
  alternates: { canonical: "/business" },
};

const phone = (of: Pair, alt: string) => <Shot of={of} alt={alt} sizes="(max-width: 1023px) 300px, 340px" />;

const steps: Step[] = [
  {
    title: "A family calls about a date",
    text: "Open the day and see which halls are free in the morning and in the evening, and what each of them costs. Wedding dates stand out in yellow.",
    shot: phone(app.story.day, "One day in the calendar, with every hall, what is free and its price"),
  },
  {
    title: "Hold it while they decide",
    text: "Nobody else can take the hall until the day you choose. If the family has not decided by then, the date is free again by itself.",
    shot: phone(app.story.hold, "The form that holds the Grand Hall for the evening of 20 Magh"),
  },
  {
    title: "Take the advance",
    text: "In cash, at the bank, by eSewa or by Khalti. The receipt is ready to print. The money is kept apart, because it is not income until the event has taken place.",
    shot: phone(app.story.advance, "An advance of Rs 2,30,000, paid into the bank account"),
    paper: <Image src={app.paper.receipt} alt="" sizes="300px" quality={90} />,
  },
  {
    title: "Tell the kitchen what to cook",
    text: "The kitchen sees the dishes, the number of guests and the hall for the next 14 days. It never sees a price.",
    shot: phone(app.story.kitchen, "The list for the kitchen, with dishes and the number of plates"),
  },
  {
    title: "Put the costs where they belong",
    text: "Flowers, vegetables, wages, gas. Name the event on the bill, and the cost counts for that event.",
    shot: phone(app.story.bill, "A bill for stage flowers, entered for this wedding"),
  },
  {
    title: "See what the event earned",
    text: "Income, costs and profit of this one wedding. The same page adds up all the events of the month.",
    shot: phone(app.story.profit, "Profit per event: income Rs 8,14,500, costs Rs 3,63,500, profit Rs 4,51,000"),
  },
];

const bookings = [
  ["No double bookings", "A hall that is booked or on hold cannot be given away again, even when two people press Save at the same moment."],
  ["Prices you set once", "Halls, menus by the plate, and services such as decoration or a DJ. The booking adds them up and shows the advance to ask for."],
  ["Wedding dates", "Mark the saait days yourself. If you charge more on them, the extra is added to the price of the hall."],
  ["Families you know", "Type a name and the app offers the families who booked before, with their phone number and last event."],
  ["When plans change", "Another date, another hall or more guests: the price follows. The front desk cannot lower a price that was agreed."],
  ["The right view for everyone", "Owner, manager, accountant, front desk and kitchen each see what their work needs, and nothing more."],
];

const accounts = [
  ["Income on the right day", "An advance is not income yet. It counts when the event is completed, so no month looks better than it was."],
  ["Every rupee has a place", "Cash, bank, eSewa and Khalti are kept apart. Count the drawer and see what each person took in today."],
  ["Suppliers", "Every bill, what is left to pay and until when, and a statement for each supplier."],
  ["VAT and TDS", "Kept while you enter bills and events, with the registers your accountant asks for."],
  ["Months that stay closed", "The app says what is still open. After that only the owner can open the month again, and has to say why."],
  ["Reports on paper", "Profit and loss, balance sheet, cash flow and trial balance. Print them on A4 or download them for Excel."],
];

const questions = [
  ["Does my venue have to be on the public list?", "No. The app works without it. The list for guests is a separate part of Sewa."],
  ["I have several halls, or a second venue. Does that work?", "Yes. A venue can have as many halls and lawns as it needs, each sold by the morning, the evening or the whole day. If you run more than one venue, one login opens all of them."],
  ["What happens to the advance when a family cancels?", "You decide. Give it back, keep a part of it as your terms say, or keep all of it. The books follow what you choose."],
  ["Can my accountant use it?", "Yes. Accountants get a login of their own, which opens all the books but not your settings. Every report can also be printed or downloaded for Excel."],
  ["Nepali or English dates?", "Nepali dates come first, with the English date beside them. The financial year runs from Shrawan to Ashadh."],
  ["Does it replace my VAT bill book?", "No. The VAT bill still comes from your approved bill book or billing software. The app prints receipts and statements, and keeps the number of the bill with the event."],
  ["Can another venue see my data?", "No. Every venue sees only its own bookings, customers and money. The database itself refuses everything else."],
  ["What happens when the trial is over?", "Everything you entered can still be opened, printed and downloaded. To enter new things, your venue needs a plan."],
];

const Claims = ({ of }: { of: string[][] }) => <dl className="claims">{of.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>;

export default function BusinessPage() {
  return (
    <>
      <section className="wrap hero">
        <h1 className="display">Bookings and accounts in one app</h1>
        <div className="hero-side">
          <p className="lead">Made for party palaces in Nepal: halls sold by the morning and the evening, Nepali dates, and books that fill themselves in while the front desk works.</p>
          <div className="actions">
            <a href={start.href} className="btn btn-primary">{start.label}</a>
            <a href="#how" className="btn btn-secondary">See how it works<ArrowDown size={16} strokeWidth={1.5} aria-hidden /></a>
          </div>
        </div>
        <figure>
          <div className="hero-stage"><HeroShot {...app.calendar} alt="The calendar of the app for one month, with four halls and every morning and evening" /></div>
          <figcaption>One month of a venue with four halls. The left half of a day is the morning, the right half the evening, and a yellow day is a wedding date.</figcaption>
        </figure>
      </section>

      <section id="how" className="wrap part">
        <header className="part-head">
          <h2 className="display-sm">From the first call to the final profit</h2>
          <p className="lead">One wedding, followed through the app</p>
        </header>
        <Story steps={steps} />
      </section>

      <section id="bookings" className="wrap part bookings">
        <div>
          <header className="part-head">
            <h2 className="display-sm">Every hall, every date, every family</h2>
            <p className="lead">The front desk fills in one form. The calendar, the kitchen and the accounts know about it at once.</p>
          </header>
          <Claims of={bookings} />
        </div>
        <div className="window"><Shot of={app.booking} alt="The form for a new booking: date, time and the halls with their prices. One hall is already taken." sizes="(max-width: 1023px) 92vw, 460px" /></div>
      </section>

      <section id="accounts" className="wrap part">
        <header className="part-head">
          <h2 className="display-sm">Know where every rupee went</h2>
          <p className="lead">Payments, bills and events become entries in the books by themselves. Your accountant can check them, and you can read them.</p>
        </header>
        <div className="ledger">
          <div className="window ledger-desk"><Shot of={app.accounts.desk} alt="The accounts: income and expenses by month, where the money is, and what is owed" sizes="(max-width: 1440px) 84vw, 1100px" /></div>
          <div className="phone ledger-phone"><Shot of={app.accounts.phone} alt="The accounts on a phone: income and expenses by month" sizes="300px" /></div>
          <div className="paper"><Image src={app.paper.profitLoss} alt="A printed profit and loss statement for one month" sizes="(max-width: 1023px) 300px, 340px" quality={90} /></div>
        </div>
        <Claims of={accounts} />
      </section>

      <section id="questions" className="wrap part questions" aria-labelledby="questions-title">
        <h2 id="questions-title" className="display-sm">Questions owners ask</h2>
        <div>
          {questions.map(([q, a]) => (
            <details key={q}>
              <summary>{q}<Plus size={20} strokeWidth={1.5} aria-hidden /></summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: questions.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
        }) }} />
      </section>

      <section id="contact" className="wrap part">
        <div className="last">
          <div>
            <h2 className="display-sm">Want to try it at your venue?</h2>
            <p>{site.appUrl ? "Open an account, add your halls and enter the next booking. It runs in the browser, on a phone and on a computer." : "Write to us, and we show it to you with your own halls and prices. It runs in the browser, on a phone and on a computer."}</p>
            <div className="actions">
              <a href={start.href} className="btn btn-dark">{start.label}</a>
              {start !== demo && <a href={demo.href} className="btn btn-line">{demo.label}</a>}
            </div>
          </div>
          <HallWeeks />
        </div>
      </section>
    </>
  );
}
