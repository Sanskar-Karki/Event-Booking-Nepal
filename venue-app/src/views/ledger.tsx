"use client";

import { Fragment, useState } from "react";
import { BookOpen, Download, PartyPopper, ReceiptText } from "lucide-react";
import { Day, EmptyState, Failed, Loading, Money, Note, PageTitle, Section, Tag, Two } from "@/components/kit";
import { RangePicker, useRange, type Range } from "@/components/range";
import { usePanel } from "@/components/record/panel";
import { useSession } from "@/components/session";
import { DataTable, More } from "@/components/table";
import { toast } from "@/components/Toaster";
import { api, useGet } from "@/lib/api";
import { downloadCsv, type Cell } from "@/lib/csv";
import type { AccountsOverview, EventProfit, Journal, Vat } from "@/lib/types";
import { addDays, daysBetween, daysText, formatBS } from "@/shared/dates";
import { rs } from "@/shared/money";
import { Button } from "@/ui/button";
import { usePaged, useParam } from "./events";
import { Seg, Stat } from "./money";
import css from "./ledger.module.css";

// Accounts, as in the Mandap demo: four tabs over one ledger. Everything is added up from posted entries.
const TABS = [
  { value: "overview", label: "Overview" },
  { value: "ledger", label: "Ledger" },
  { value: "profit", label: "Profit per event" },
  { value: "vat", label: "VAT and exports" },
];

export function BooksView() {
  const [tab, setTab] = useParam("tab", "overview");
  const panel = usePanel();
  const { can } = useSession();
  const now = TABS.some((t) => t.value === tab) ? tab : "overview";
  return (
    <>
      <PageTitle title="Accounts" subtitle="One ledger, written by the front desk as they work" action={
        now === "overview" ? (
          <>
            {can("books.reverse") && <Button onClick={() => panel.record("count")}>Count cash</Button>}
            {can("books.post") && <Button onClick={() => panel.record("transfer")}>Move money</Button>}
          </>
        ) : now === "ledger" ? can("books.reverse") && <Button onClick={() => panel.record("journal")}>Journal entry</Button>
          : now === "vat" && can("books.post") && <Button onClick={() => panel.record("tax")}>Pay the tax office</Button>
      } />
      <Seg label="Accounts" value={now} onChange={setTab} options={TABS} />
      {now === "overview" ? <Overview /> : now === "ledger" ? <LedgerTab /> : now === "profit" ? <ProfitTab /> : <VatTab />}
    </>
  );
}
const failed = (q: { error: Error | null; refetch: () => unknown }) => (q.error ? <Failed error={q.error} retry={() => void q.refetch()} /> : <Loading rows={8} />);

// ---------- overview ----------

function Overview() {
  const q = useGet<AccountsOverview>("/books/overview");
  const d = q.data;
  if (!d) return failed(q);
  const cols = [...(d.before ? [d.before] : []), d.month];
  const cells = (now: number, before: number, show: (v: number) => React.ReactNode) => (
    <>{d.before && <td className="is-right">{show(before)}</td>}<td className="is-right">{show(now)}</td></>
  );
  const lines = (category: "Income" | "Expense") => d.pl.groups.filter((g) => g.category === category).flatMap((g) => g.accounts);
  return (
    <>
      <div className={css.stats}>
        <Stat label="Advances held" value={d.advances} note="Owed to coming events" />
        <Stat label="Customer dues" value={d.due} late={d.due > 0} note="Finished events, unpaid" />
        {d.money.map((m) => <Stat key={m.id} label={m.name} value={m.balance} />)}
      </div>
      <Section title="Profit and loss by month">
        <div className={css.scroll}>
          <table className="table">
            <thead><tr><th />{cols.map((m) => <th key={m.id} className="is-right">{m.label} <Tag label={{ open: "Open", review: "In review", closed: "Closed" }[m.status] ?? m.status} /></th>)}</tr></thead>
            <tbody>
              {lines("Income").map((a) => <tr key={a.id}><td>{a.name}</td>{cells(a.amount, a.previous, (v) => <Money value={v} />)}</tr>)}
              {lines("Expense").map((a) => <tr key={a.id}><td>{a.name}</td>{cells(-a.amount, -a.previous, (v) => (v ? <Money value={v} /> : <span className="ghost">–</span>))}</tr>)}
              <tr className="is-total"><td>Profit</td>{cells(d.pl.net, d.pl.previous.net, (v) => <Money value={v} strong />)}</tr>
              <tr><td>VAT collected on sales</td>{cells(d.month.vat, d.before?.vat ?? 0, (v) => <Money value={v} />)}</tr>
            </tbody>
          </table>
        </div>
      </Section>
      <Note className={css.after}>Income and VAT are recorded when the event is completed. Ask your accountant whether VAT is due earlier, when the advance is received.</Note>
    </>
  );
}

// ---------- ledger ----------

const journalPath = (r: Range, cursor?: string) => `/books/journal?from=${r.from}&to=${r.to}${cursor ? `&cursor=${cursor}` : ""}`;
/** Every page of the period, for a download */
async function wholeJournal(r: Range) {
  const rows: Journal["rows"] = [];
  for (let cursor: string | undefined, more = true; more; ) {
    const p: Journal = await api<Journal>(journalPath(r, cursor));
    rows.push(...p.rows);
    cursor = p.next ?? undefined;
    more = !!cursor;
  }
  return rows;
}
function useDownload() {
  const [busy, setBusy] = useState(false);
  const run = (make: () => Promise<void>) => {
    setBusy(true);
    make().catch((e: Error) => toast("Could not download", { detail: e.message, bad: true })).finally(() => setBusy(false));
  };
  return { busy, run };
}

function LedgerTab() {
  const r = useRange();
  const R = r.range;
  const { today } = useSession();
  const panel = usePanel();
  const { busy, run } = useDownload();
  const list = usePaged<Journal>((cursor) => (R ? journalPath(R, cursor) : `/books/journal?from=${today}&to=${today}`));
  const totals = list.data?.pages[0].totals;
  const rows = list.data?.pages.flatMap((p) => p.rows) ?? [];
  if (!R || !list.data || !totals) return failed(list);
  return (
    <>
      <div className={css.tools}>
        <RangePicker {...r} />
        <span className="caption num">{totals.entries} {totals.entries === 1 ? "entry" : "entries"} · debits {rs(totals.debit)} {totals.debit === totals.credit ? "=" : "≠"} credits {rs(totals.credit)}</span>
        <Button disabled={busy} icon={<Download size={15} />} onClick={() => run(async () => downloadCsv(`Ledger ${R.label}`, ["No.", "Date", "What happened", "Account", "Debit", "Credit"], (await wholeJournal(R)).flatMap((e) => e.lines.map((l): Cell[] => [e.number, e.entry_date, e.narration, l.account, l.debit, l.credit]))))}>Excel</Button>
      </div>
      <Note className={css.before}>Nothing is ever deleted or edited. A mistake is fixed with a reversal, and both entries stay.</Note>
      {rows.length ? (
        <div className={`card card-clip${list.isPlaceholderData ? " table-dim" : ""}`}>
          <div className={css.scroll}>
            <table className={`table ${css.journal}`}>
              <thead><tr><th>No.</th><th>Date</th><th>What happened</th><th>Account</th><th className="is-right">Debit</th><th className="is-right">Credit</th></tr></thead>
              <tbody>
                {rows.map((e) => (
                  <Fragment key={e.id}>
                    {e.lines.map((l, i) => (
                      <tr key={l.line_no} className={[i === 0 && css.first, i === e.lines.length - 1 && css.last].filter(Boolean).join(" ") || undefined}>
                        <td className={css.no}>{i === 0 && e.number}</td>
                        <td>{i === 0 && <Day date={e.entry_date} />}</td>
                        <td className={css.what}>{i === 0 && <><button type="button" onClick={() => panel.entry(e.id)}>{e.narration}</button> {e.reversal_of && <Tag label="Reversal" />}</>}</td>
                        <td>{l.account}</td>
                        <td className="is-right">{l.debit > 0 && <Money value={l.debit} />}</td>
                        <td className="is-right">{l.credit > 0 && <Money value={l.credit} />}</td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : <div className="card"><EmptyState flat icon={BookOpen} title="No entries in this period" /></div>}
      <More show={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />
    </>
  );
}

// ---------- profit per event ----------

function ProfitTab() {
  const r = useRange("year");
  const R = r.range;
  const q = useGet<EventProfit>(R && `/reports/event-profit?from=${R.from}&to=${R.to}`);
  const d = q.data;
  type E = EventProfit["rows"][number];
  if (!d || !R) return failed(q);
  const margin = (e: { income: number; profit: number }) => (e.income > 0 ? `${Math.round((e.profit / e.income) * 100)}%` : "–");
  const cost = (v: number) => (v ? <Money value={-v} /> : <span className="ghost">–</span>);
  return (
    <>
      <div className={css.tools}><RangePicker {...r} /></div>
      {d.rows.length ? (
        <DataTable<E> rows={d.rows} id={(e) => e.id} href={(e) => `/events/${e.id}`} dim={q.isPlaceholderData}
          cols={[
            { label: "Event", cell: (e) => <Two top={`${e.customer_name} · ${e.event_type}`} bottom={[e.hall, e.guests ? `${e.guests} guests` : ""].filter(Boolean).join(" · ")} /> },
            { label: "Date", cell: (e) => <Day date={e.event_date} /> },
            { label: "Income (before VAT)", right: true, cell: (e) => <Money value={e.income} /> },
            { label: "Food and supplies", right: true, cell: (e) => cost(e.food) },
            { label: "Other costs", right: true, cell: (e) => cost(e.costs - e.food) },
            { label: "Profit", right: true, cell: (e) => <Money value={e.profit} strong /> },
            { label: "Margin", right: true, wide: true, cell: (e) => <span className="num">{margin(e)}</span> },
          ]}
          foot={<tr className="is-total"><td>Total</td><td /><td className="is-right"><Money value={d.income} /></td><td className="is-right">{cost(d.food)}</td><td className="is-right">{cost(d.costs - d.food)}</td><td className="is-right"><Money value={d.profit} /></td><td className="is-right is-wide">{margin(d)}</td></tr>}
          phone={(e) => <><Two top={e.customer_name} bottom={<>{e.event_type} · <Day date={e.event_date} /></>} /><div className="right text-sm"><Money value={e.profit} /><div className="caption">{margin(e)}</div></div></>}
        />
      ) : <div className="card"><EmptyState flat icon={PartyPopper} title="No completed events in this period" /></div>}
      <Note className={css.after}>Costs come from bills and expenses entered “For an event”. {d.withCosts} of {d.rows.length} events have costs entered; the rest show all their income as profit.</Note>
    </>
  );
}

// ---------- VAT and exports ----------

const sign = (kind: string) => (kind === "invoice" ? 1 : -1);

function VatTab() {
  const r = useRange();
  const R = r.range;
  const { today } = useSession();
  const panel = usePanel();
  const { busy, run } = useDownload();
  const q = useGet<Vat>(R && `/reports/vat?from=${R.from}&to=${R.to}`);
  const d = q.data;
  if (!d || !R) return failed(q);
  // the return for a BS month is due by the 25th of the next one
  const due = r.months.some((m) => m.start_date === R.from && m.end_date === R.to) ? addDays(R.to, 25) : null;
  const left = due ? daysBetween(today, due) : -1;
  const sales = () => downloadCsv(`VAT sales register ${R.label}`, ["Date", "Customer", "PAN", "VAT bill no.", "Our number", "Taxable", "VAT"], d.sales.map((s): Cell[] => [s.doc_date, s.buyer_name, s.buyer_pan, s.bill_book_no, s.number, sign(s.kind) * s.taxable, sign(s.kind) * s.vat]));
  const purchases = () => downloadCsv(`VAT purchase register ${R.label}`, ["Date", "Supplier", "PAN", "Bill no.", "Our number", "Before VAT", "VAT"], d.purchases.map((p): Cell[] => [p.entry_date, p.payee, p.pan, p.reference, p.number, p.value, p.vat]));
  const all = () => run(async () => {
    const journal = await wholeJournal(R);
    downloadCsv(`For the accountant ${R.label}`, ["Book", "Date", "Number", "VAT bill no.", "Name or details", "PAN", "Account", "Before VAT", "VAT", "Debit", "Credit"], [
      ...d.sales.map((s): Cell[] => ["Sales", s.doc_date, s.number, s.bill_book_no, s.buyer_name, s.buyer_pan, "", sign(s.kind) * s.taxable, sign(s.kind) * s.vat, null, null]),
      ...d.purchases.map((p): Cell[] => ["Purchases", p.entry_date, p.number, p.reference, p.payee, p.pan, "", p.value, p.vat, null, null]),
      ...journal.flatMap((e) => e.lines.map((l): Cell[] => ["Ledger", e.entry_date, e.number, "", e.narration, "", l.account, null, null, l.debit, l.credit])),
    ]);
  });
  return (
    <>
      <div className={css.tools}>
        <RangePicker {...r} />
        <div className="flex wrap gap-8">
          <Button size="sm" icon={<Download size={14} />} onClick={sales}>Sales register</Button>
          <Button size="sm" icon={<Download size={14} />} onClick={purchases}>Purchase register</Button>
          <Button size="sm" icon={<Download size={14} />} onClick={all} disabled={busy}>All, for the accountant</Button>
        </div>
      </div>
      <Section title={`VAT sales register · ${R.label}`} action={due && <span className="caption">Return due by {formatBS(due)}{left >= 0 && ` · in ${daysText(left)}`}</span>}>
        <DataTable card={false} rows={d.sales} id={(s) => s.id} open={(s) => panel.entry(s.entry_id)} dim={q.isPlaceholderData}
          cols={[
            { label: "Date", cell: (s) => <Day date={s.doc_date} /> },
            { label: "Customer", cell: (s) => <Two top={s.buyer_name} bottom={s.kind === "invoice" ? undefined : "Credit note"} /> },
            { label: "VAT bill no. (your bill book)", cell: (s) => s.bill_book_no || <span className="ghost">Not given</span> },
            { label: "Taxable", right: true, cell: (s) => <Money value={sign(s.kind) * s.taxable} /> },
            { label: "VAT", right: true, cell: (s) => <Money value={sign(s.kind) * s.vat} /> },
          ]}
          foot={d.sales.length ? <tr className="is-total"><td>Total</td><td /><td /><td className="is-right"><Money value={d.taxableSales} /></td><td className="is-right"><Money value={d.output} /></td></tr> : undefined}
          phone={(s) => <><Two top={s.buyer_name} bottom={<>{s.bill_book_no || "No VAT bill no."} · <Day date={s.doc_date} /></>} /><Money value={sign(s.kind) * s.vat} className="text-sm" /></>}
        />
        {!d.sales.length && <EmptyState icon={ReceiptText} title="No finished events in this period" />}
      </Section>
      <Note className={css.after}>VAT on sales {rs(d.output)}, less VAT on purchases {rs(d.input)}: {d.net >= 0 ? `${rs(d.net)} to pay` : `${rs(-d.net)} carried forward`}. VAT bills come from your approved bill book; each receipt keeps that number.</Note>
    </>
  );
}
