"use client";

import { useState } from "react";
import { BookOpen, ChartNoAxesColumn, Download, HandCoins, Stamp, Truck, WalletCards, type LucideIcon } from "lucide-react";
import { moneyIcon } from "@/components/fields";
import { Day, EmptyState, Failed, Loading, Money, Note, PageTitle, paisa, Row, Section, Tag, Two, Views } from "@/components/kit";
import { MonthsChart } from "@/components/months-chart";
import { RangePicker, useRange, type Range } from "@/components/range";
import { usePanel } from "@/components/record/panel";
import { useAccounts, useSession, useVenue } from "@/components/session";
import { More } from "@/components/table";
import { toast } from "@/components/Toaster";
import { api, useGet } from "@/lib/api";
import { downloadCsv, type Cell } from "@/lib/csv";
import { rs } from "@/lib/format";
import { useParam } from "@/lib/param";
import type { AccountsOverview, EventProfit, Journal, Vat } from "@/lib/types";
import { Button } from "@/ui/button";
import { usePaged } from "./events";
import { eventProfitCsv, EventProfitNote, EventProfitTable, purchaseRows, salesRows, VatBooks } from "./registers";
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
        ) : now === "ledger" && can("books.reverse") && <Button onClick={() => panel.record("journal")}>Add journal entry</Button>
      } />
      <div className="mb-16"><Views label="Accounts" value={now} onChange={setTab} options={TABS} /></div>
      {now === "overview" ? <Overview /> : now === "ledger" ? <LedgerTab /> : now === "profit" ? <ProfitTab /> : <VatTab />}
    </>
  );
}
const wait = (q: { error: Error | null; refetch: () => unknown }) => (q.error ? <Failed error={q.error} retry={() => void q.refetch()} /> : <Loading rows={8} />);

// ---------- overview ----------

function Overview() {
  const q = useGet<AccountsOverview>("/books/overview");
  const { today } = useSession();
  const accounts = useAccounts();
  const d = q.data;
  if (!d) return wait(q);
  const held = accounts.find((a) => a.system_key === "advances");
  const owed: { icon: LucideIcon; href: string; top: string; why: string; value: number; late?: boolean }[] = [
    { icon: WalletCards, href: "/money", top: "Customers owe", why: "After their event", value: d.due, late: d.due > 0 },
    { icon: Truck, href: "/bills", top: "Suppliers to pay", why: "Bills not fully paid", value: d.payable },
    { icon: Stamp, href: "/books?tab=vat", top: "Tax office", why: d.tax < 0 ? "VAT to claim back" : "VAT and TDS to pay", value: Math.abs(d.tax) },
    { icon: HandCoins, href: held ? `/reports/ledger?account=${held.id}` : "/money", top: "Advances held", why: "For events to come", value: d.advances },
  ];
  // a chart of one month compares nothing
  const compare = d.months.length > 1 && d.months.some((m) => m.income || m.expense);
  return (
    <div className={css.overview}>
      {compare && <MonthsChart months={d.months} today={today} />}
      <div className={`col gap-16 ${css.rail}`}>
        <Section title="Where the money is">
          {d.money.map((m) => {
            const Icon = moneyIcon(m);
            return (
              <Row key={m.id} href={`/reports/ledger?account=${m.id}`} className={css.box}>
                <Icon size={18} strokeWidth={1.75} className="faint" />
                <span className="grow truncate" title={m.name}>{m.name}</span>
                <Money value={m.balance} />
              </Row>
            );
          })}
          <div className={`flex items-center justify-between strong ${css.together}`}><span>Together</span><Money value={d.money.reduce((a, m) => a + m.balance, 0)} /></div>
        </Section>
        <Section title="Owed and held">
          {owed.map((o) => (
            <Row key={o.top} href={o.href}>
              <o.icon size={18} strokeWidth={1.75} className="faint" />
              <Two top={o.top} bottom={o.why} />
              <Money value={o.value} late={o.late} />
            </Row>
          ))}
        </Section>
      </div>
      <TwoMonths d={d} />
    </div>
  );
}

const STATUS: Record<string, string> = { open: "Open", review: "In review", closed: "Closed" };
/** This month beside the whole of the one before, by kind. The report behind it lists every account. */
function TwoMonths({ d }: { d: AccountsOverview }) {
  const { today } = useSession();
  const { venue } = useVenue();
  const { pl, month, before } = d;
  const vat = !!venue?.vat_registered || !!month.vat || !!before?.vat;
  const side = (g: { category: string }) => (g.category === "Income" ? 1 : -1);
  const rows = pl.groups.filter((g) => g.amount || g.previous).map((g) => ({ key: g.key, label: g.label, now: side(g) * g.amount, then: side(g) * g.previous }));
  const room = paisa(pl.net, pl.previous.net, month.vat, before?.vat ?? 0, ...rows.flatMap((r) => [r.now, r.then]));
  const pair = (now: number, then: number, strong?: boolean) => (
    <>{before && <td className="is-right"><Money plain value={then} room={room} strong={strong} /></td>}<td className="is-right"><Money plain value={now} room={room} strong={strong} /></td></>
  );
  const head = (m: { label: string; status: string; end_date: string }) => (
    <th scope="col" className="is-right"><span className={css.month}>{m.label}<Tag label={m.end_date >= today && m.status === "open" ? "So far" : (STATUS[m.status] ?? m.status)} /></span></th>
  );
  return (
    <div className="col gap-16">
      <Section title="Profit and loss" footer={{ href: `/reports/profit-loss?from=${month.start_date}&to=${month.end_date}`, label: "Every account, and other months" }}>
        {rows.length ? <table className={`table ${css.two}`}>
          <thead><tr><th scope="col"><span className="sr-only">Kind</span></th>{before && head(before)}{head(month)}</tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.key}><td>{r.label}</td>{pair(r.now, r.then)}</tr>)}
            <tr className="is-total"><td>{pl.net < 0 ? "Loss" : "Profit"}</td>{pair(pl.net, pl.previous.net, true)}</tr>
            {vat && <tr className={`muted ${css.aside}`}><td>VAT collected on sales, not income</td>{pair(month.vat, before?.vat ?? 0)}</tr>}
          </tbody>
        </table> : <EmptyState icon={ChartNoAxesColumn} title="Nothing earned or spent yet" hint="Income shows here when an event is completed, costs when you enter a bill or an expense" />}
      </Section>
      <Note>{vat ? "Income and VAT are recorded when the event is completed. Ask your accountant whether VAT is due earlier, when the advance is received." : "Income is recorded when the event is completed, not when an advance is paid"}</Note>
    </div>
  );
}

// ---------- ledger ----------

const journalPath = (r: Range | null, cursor?: string) => `/books/journal?from=${r?.from}&to=${r?.to}${cursor ? `&cursor=${cursor}` : ""}`;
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
  const { busy, run } = useDownload();
  const list = usePaged<Journal>((cursor) => journalPath(R, cursor), !!R);
  const totals = list.data?.pages[0].totals;
  const rows = list.data?.pages.flatMap((p) => p.rows) ?? [];
  if (!R || !list.data || !totals) return wait(list);
  const even = totals.debit === totals.credit;
  return (
    <>
      <div className={css.tools}>
        <RangePicker {...r} first />
        <span className={`text-xs muted ${css.count}`}>{totals.entries.toLocaleString("en-IN")} {totals.entries === 1 ? "entry" : "entries"} · <span className="nowrap">debits {rs(totals.debit)}</span> {even ? "=" : "≠"} <span className="nowrap">credits {rs(totals.credit)}</span></span>
        <Button disabled={busy || !rows.length} icon={<Download size={15} />} aria-label="Download for Excel" onClick={() => run(async () => downloadCsv(`Ledger ${R.label}`, ["No.", "Date", "What happened", "Account", "Debit", "Credit"], (await wholeJournal(R)).flatMap((e) => e.lines.map((l): Cell[] => [e.number, e.entry_date, e.narration, l.account, l.debit, l.credit]))))}>Excel</Button>
      </div>
      {rows.length ? <Entries rows={rows} dim={list.isPlaceholderData} /> : <div className="card"><EmptyState flat icon={BookOpen} title="No entries in this period" /></div>}
      <More show={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} />
      <Note className="mt-16">Nothing is ever deleted or edited. A mistake is fixed with a reversal, and both entries stay.</Note>
    </>
  );
}

/** Every entry with its debit and credit lines: a wide table where it fits, a slip for each entry on a phone */
function Entries({ rows, dim }: { rows: Journal["rows"]; dim: boolean }) {
  const panel = usePanel();
  const room = paisa(...rows.flatMap((e) => e.lines.flatMap((l) => [l.debit, l.credit])));
  // the whole entry can be pressed; its story is the real button
  const press = (id: number) => (e: React.MouseEvent) => {
    if (!(e.target as HTMLElement).closest("button") && !window.getSelection()?.toString()) panel.entry(id);
  };
  const story = (e: Journal["rows"][number]) => <><button type="button" className={css.story} onClick={() => panel.entry(e.id)}>{e.narration}</button>{e.reversal_of && <Tag label="Reversal" />}</>;
  return (
    <div className={`card card-clip table-box${dim ? " table-dim" : ""}`}>
      <table className={`table as-table ${css.journal}`}>
        <thead><tr><th scope="col">No.</th><th scope="col">Date</th><th scope="col">What happened</th><th scope="col">Account</th><th scope="col" className="is-right">Debit</th><th scope="col" className="is-right">Credit</th></tr></thead>
        {rows.map((e) => (
          <tbody key={e.id} onClick={press(e.id)}>
            {e.lines.map((l, i) => (
              <tr key={l.line_no}>
                {i === 0 && <><td rowSpan={e.lines.length} className={css.no}>{e.number}</td><td rowSpan={e.lines.length}><Day date={e.entry_date} /></td><td rowSpan={e.lines.length} className={css.what}>{story(e)}</td></>}
                <td className={l.credit ? css.credit : undefined}>{l.account}</td>
                <td className="is-right">{l.debit > 0 && <Money value={l.debit} room={room} />}</td>
                <td className="is-right">{l.credit > 0 && <Money value={l.credit} room={room} />}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      <div className={`as-list ${css.slips}`}>
        <div className={`${css.line} ${css.lineHead}`}><span>Account</span><span>Debit</span><span>Credit</span></div>
        {rows.map((e) => (
          <div key={e.id} className={css.entry} onClick={press(e.id)}>
            <div className="text-sm strong">{story(e)}</div>
            <div className="caption">{e.number} · <Day date={e.entry_date} /></div>
            {e.lines.map((l) => <div key={l.line_no} className={css.line}><span className={l.credit ? css.credit : undefined}>{l.account}</span><span>{l.debit > 0 && <Money plain value={l.debit} />}</span><span>{l.credit > 0 && <Money plain value={l.credit} />}</span></div>)}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- profit per event ----------

function ProfitTab() {
  const r = useRange("year");
  const R = r.range;
  const q = useGet<EventProfit>(R && `/reports/event-profit?from=${R.from}&to=${R.to}`);
  const d = q.data;
  if (!d || !R) return wait(q);
  return (
    <>
      <div className={css.tools}>
        <RangePicker {...r} first />
        <Button disabled={!d.rows.length} icon={<Download size={15} />} aria-label="Download for Excel" onClick={() => eventProfitCsv(d, R)}>Excel</Button>
      </div>
      <EventProfitTable d={d} dim={q.isPlaceholderData} />
      <div className="mt-16"><EventProfitNote d={d} /></div>
    </>
  );
}

// ---------- VAT and exports ----------

function VatTab() {
  const r = useRange();
  const R = r.range;
  const { busy, run } = useDownload();
  const q = useGet<Vat>(R && `/reports/vat?from=${R.from}&to=${R.to}`);
  const d = q.data;
  if (!d || !R) return wait(q);
  const all = () => run(async () => {
    const journal = await wholeJournal(R);
    const book = (name: string, rows: Cell[][]) => rows.map(([date, who, pan, bill, ours, net, vat]): Cell[] => [name, date, ours, bill, who, pan, "", net, vat, null, null]);
    downloadCsv(`For the accountant ${R.label}`, ["Book", "Date", "Our number", "VAT bill no.", "Name or details", "PAN", "Account", "Before VAT", "VAT", "Debit", "Credit"], [
      ...book("Sales", salesRows(d)),
      ...book("Purchases", purchaseRows(d)),
      ...journal.flatMap((e) => e.lines.map((l): Cell[] => ["Ledger", e.entry_date, e.number, "", e.narration, "", l.account, null, null, l.debit, l.credit])),
    ]);
  });
  return (
    <>
      <div className={css.tools}>
        <RangePicker {...r} first />
        <Button icon={<Download size={15} />} onClick={all} disabled={busy}>Everything for the accountant</Button>
      </div>
      <VatBooks d={d} range={R} months={r.months} dim={q.isPlaceholderData} />
    </>
  );
}
