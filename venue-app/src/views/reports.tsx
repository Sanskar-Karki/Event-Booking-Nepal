"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment } from "react";
import { ArrowDownUp, BookOpen, Banknote, ChartNoAxesColumn, ChevronRight, CircleCheck, Download, HandCoins, PartyPopper, Printer, ReceiptText, Scale, Stamp, WalletCards, type LucideIcon } from "lucide-react";
import { AccountPicker, DateInput } from "@/components/fields";
import { Day, Dot, EmptyState, Fact, Failed, Figure, Figures, Loading, Money, Note, PageTitle, Row, Section, Two } from "@/components/kit";
import { RangePicker, useRange } from "@/components/range";
import { usePanel } from "@/components/record/panel";
import { useAccounts, useSession, useVenue } from "@/components/session";
import { DataTable } from "@/components/table";
import { downloadCsv, type Cell } from "@/lib/csv";
import { useGet } from "@/lib/api";
import type { BalanceSheet, CashFlow, EventProfit, Ledger, Payables, ProfitLoss, Receivables, Takings, TrialBalance, Vat } from "@/lib/types";
import { CUSTOMER_LATE_DAYS, formatBS } from "@/shared/dates";
import { amt, rs } from "@/shared/money";
import { ENTRY_LABEL, type EntryType } from "@/shared/types";
import { Button } from "@/ui/button";
import { BOOKS } from "@/components/Shell";
import type { Permission } from "@/shared/permissions";
import { useParam } from "./events";
import css from "./reports.module.css";

// ---------- the list ----------

type Item = { href: string; icon: LucideIcon; title: string; answer: string; perm?: Permission };
// the everyday questions first; the accountant's books below, with the pages that are not in the menu
const EVERYDAY: Item[] = [
  { href: "/reports/profit-loss", icon: ChartNoAxesColumn, title: "Profit and loss", answer: "Did we make money?" },
  { href: "/reports/event-profit", icon: PartyPopper, title: "Profit per event", answer: "What did each event really earn?" },
  { href: "/reports/receivables", icon: WalletCards, title: "Customers who owe", answer: "Who should we call?" },
  { href: "/reports/takings", icon: Banknote, title: "Cash check by staff", answer: "Who took how much today, and does the drawer match?" },
  { href: "/reports/payables", icon: HandCoins, title: "Suppliers to pay", answer: "Whom do we owe, and since when?" },
  { href: "/reports/vat", icon: Stamp, title: "VAT", answer: "What goes on this month's VAT return?" },
];
const ANSWER: Record<string, string> = {
  "/transactions": "Everything recorded, newest first",
  "/accounts": "Balances, and the boxes every rupee is sorted into",
  "/months": "Check a finished month and lock it",
  "/activity": "Who did what, and when",
};
const ACCOUNTANT: Item[] = [
  ...BOOKS.map((b) => ({ href: b.href, icon: b.icon, title: b.label, answer: ANSWER[b.href] ?? "", perm: b.perm })),
  { href: "/reports/cash-flow", icon: ArrowDownUp, title: "Cash flow", answer: "Where did the cash come from and go?" },
  { href: "/reports/balance-sheet", icon: Scale, title: "Balance sheet", answer: "What do we have and what do we owe?" },
  { href: "/reports/ledger", icon: BookOpen, title: "Account ledger", answer: "Every movement in one account", perm: "books.view" },
  { href: "/reports/trial-balance", icon: ReceiptText, title: "Trial balance", answer: "For the accountant and auditor" },
];
export function ReportsView() {
  const { can } = useSession();
  return (
    <>
      <PageTitle title="Reports" subtitle="Added up from the transactions each time you open one" />
      <div className={`col gap-24 ${css.index}`}>
        {([["Everyday", EVERYDAY], ["For your accountant", ACCOUNTANT]] as const).map(([title, items]) => (
          <Section key={title} title={title}>
            {items.filter((r) => !r.perm || can(r.perm)).map((r) => (
              <Row key={r.href} href={r.href}>
                <r.icon size={18} strokeWidth={1.75} className="faint" />
                <Two top={r.title} bottom={r.answer} />
                <ChevronRight size={16} className="ghost" />
              </Row>
            ))}
          </Section>
        ))}
      </div>
    </>
  );
}

// ---------- shared frame ----------

function Report({ title, when, controls, csv, children }: { title: string; when?: React.ReactNode; controls?: React.ReactNode; csv?: () => void; children: React.ReactNode }) {
  const { venue } = useSession();
  const full = useVenue().venue;
  return (
    <>
      <div className="print-only mb-16">
        <p className="text-md strong">{venue.name}</p>
        <p className="caption">{[full?.address, full?.city, full?.pan && `PAN ${full.pan}`].filter(Boolean).join(" · ")}</p>
      </div>
      <PageTitle
        back={{ href: "/reports", label: "Reports" }}
        title={title}
        subtitle={when && <div className="print-only">{when}</div>}
        action={
          <>
            {controls}
            {csv && <Button aria-label="Download for Excel" onClick={csv} icon={<Download size={15} />}>Excel</Button>}
            <Button aria-label="Print" onClick={() => window.print()} className={`hide-phone ${css.print}`}><Printer size={16} /></Button>
          </>
        }
      />
      {children}
    </>
  );
}
function Wait({ q }: { q: { error: Error | null; refetch: () => unknown } }) {
  return q.error ? <Failed error={q.error} retry={() => void q.refetch()} /> : <Loading rows={8} />;
}
const dim = (on: boolean) => (on ? `${css.fade} ${css.dimmed}` : css.fade);
const ledgerLink = (id: number, from: string, to: string) => `/reports/ledger?account=${id}&from=${from}&to=${to}`;

function AccountName({ id, name, from, to }: { id: number | null; name: string; from: string; to: string }) {
  const { can } = useSession();
  if (!id || !can("books.view")) return <>{name}</>;
  return <Link href={ledgerLink(id, from, to)} className={css.name}>{name}</Link>;
}

// ---------- profit and loss ----------

export function ProfitLossView() {
  const r = useRange();
  const R = r.range;
  const q = useGet<ProfitLoss>(R && `/reports/profit-loss?from=${R.from}&to=${R.to}&compareFrom=${R.before.from}&compareTo=${R.before.to}`);
  const d = q.data;
  const csv = () => d && R && downloadCsv(`Profit and loss ${R.label}`, ["Account", R.label, R.before.label], [...d.groups.flatMap((g): Cell[][] => [...g.accounts.map((a) => [a.name, a.amount, a.previous]), [g.label, g.amount, g.previous]]), ["Profit", d.net, d.previous.net]]);
  return (
    <Report title="Profit and loss" when={R?.label} controls={<RangePicker {...r} />} csv={csv}>
      {!d || !R ? <Wait q={q} /> : (
        <div className={`col gap-16 ${css.w860} ${dim(q.isPlaceholderData)}`}>
          <div className="card pad"><Figures>
            <Figure label="Income" value={rs(d.income)} />
            <Figure label="Expenses" value={rs(d.expense)} />
            <Figure label={d.net < 0 ? "Loss" : "Profit"} value={rs(Math.abs(d.net))} note={d.income > 0 && d.net > 0 ? `${Math.round((d.net / d.income) * 100)} paisa kept from each rupee` : undefined} />
          </Figures></div>
          <div className="card card-clip">
            <div className={css.scroll}>
              <table className={`table ${css.t}`}>
                <thead><tr><th /><th className="is-right">{R.label}</th><th className="is-right hide-phone">{R.before.label}</th></tr></thead>
                <tbody>
                  {(["Income", "Expense"] as const).map((c) => (
                    <Fragment key={c}>
                      {d.groups.filter((g) => g.category === c && g.accounts.length).map((g) => (
                        <Fragment key={g.key}>
                          <tr className={css.group}><td colSpan={3}>{g.label}</td></tr>
                          {g.accounts.map((a) => (
                            <tr key={a.id} className={css.row}>
                              <td className={css.indent}><AccountName id={a.id} name={a.name} from={R.from} to={R.to} /></td>
                              <td className="is-right"><Money plain value={a.amount} /></td>
                              <td className="is-right muted hide-phone"><Money plain value={a.previous} /></td>
                            </tr>
                          ))}
                        </Fragment>
                      ))}
                      <tr className="is-total">
                        <td>{c === "Income" ? "Total income" : "Total expenses"}</td>
                        <td className="is-right"><Money plain strong value={c === "Income" ? d.income : d.expense} /></td>
                        <td className="is-right muted hide-phone"><Money plain value={c === "Income" ? d.previous.income : d.previous.expense} /></td>
                      </tr>
                    </Fragment>
                  ))}
                  <tr className={`is-total ${css.shade} ${css.net}`}>
                    <td className={css.big}>{d.net < 0 ? "Loss" : "Profit"}</td>
                    <td className={`is-right ${css.big}`}><Money plain strong value={d.net} /></td>
                    <td className="is-right muted hide-phone"><Money plain value={d.previous.net} /></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <Note>Income counts on the day of the event, not the day money arrives. Advances are not income yet.</Note>
        </div>
      )}
    </Report>
  );
}

// ---------- balance sheet ----------

function useAsOf() {
  const { today } = useSession();
  const [asOf, set] = useParam("asOf", today);
  return { asOf, control: <div className={css.asOf}><DateInput label="" value={asOf} onChange={set} /></div> };
}

export function BalanceSheetView() {
  const { asOf, control } = useAsOf();
  const open = useVenue().venue?.books_open_date ?? asOf;
  const q = useGet<BalanceSheet>(`/reports/balance-sheet?asOf=${asOf}`);
  const d = q.data;
  type G = BalanceSheet["assets"][number];
  const side = (title: string, groups: G[], sum: [string, number][]) => (
    <div className="card card-clip">
      <h2 className={`h5 ${css.sideTitle}`}>{title}</h2>
      <div className={css.sideBody}>
        {groups.filter((g) => g.accounts.length).map((g) => (
          <div key={g.label} className={css.grp}>
            <div className={`flex justify-between text-sm strong ${css.grpHead}`}><div>{g.label}</div><Money plain value={g.amount} strong /></div>
            {g.accounts.map((a) => <Fact key={a.name} label={<div className={css.sub}><AccountName id={a.id} name={a.name} from={open} to={asOf} /></div>}>{amt(a.amount)}</Fact>)}
          </div>
        ))}
      </div>
      {sum.map(([l, v], i) => <div key={l} className={`flex justify-between strong text-md ${css.sum} ${i === sum.length - 1 ? css.sumLast : ""}`}><div>{l}</div><Money value={v} strong /></div>)}
    </div>
  );
  const csv = () => d && downloadCsv(`Balance sheet ${asOf}`, ["Account", "Rs"], [...[...d.assets, ...d.liabilities, ...d.equity].flatMap((g): Cell[][] => [...g.accounts.map((a) => [a.name, a.amount]), [g.label, g.amount]]), ["Total assets", d.totalAssets], ["Total owed and equity", d.totalLiabilities + d.totalEquity]]);
  return (
    <Report title="Balance sheet" when={`On ${formatBS(asOf)}`} controls={control} csv={csv}>
      {!d ? <Wait q={q} /> : (
        <div className={`${css.sheet} ${dim(q.isPlaceholderData)}`}>
          {side("What the venue has", d.assets, [["Total assets", d.totalAssets]])}
          {side("What it owes, and what is the owner's", [...d.liabilities, ...d.equity], [["Total owed", d.totalLiabilities], ["Owner's share", d.totalEquity], ["Together", d.totalLiabilities + d.totalEquity]])}
          <div className={css.full}>
            {d.totalAssets === d.totalLiabilities + d.totalEquity ? <Note>Both sides are equal, as they must be.</Note> : <Note bad>The two sides differ by {rs(Math.abs(d.totalAssets - d.totalLiabilities - d.totalEquity))}. Please report this.</Note>}
          </div>
        </div>
      )}
    </Report>
  );
}

// ---------- trial balance ----------

/** A column that only fits beside the others on a wider screen */
const wide = "hide-phone";
export function TrialBalanceView() {
  const { asOf, control } = useAsOf();
  const open = useVenue().venue?.books_open_date ?? asOf;
  const q = useGet<TrialBalance>(`/reports/trial-balance?asOf=${asOf}`);
  const d = q.data;
  return (
    <Report title="Trial balance" when={`On ${formatBS(asOf)}`} controls={control} csv={() => d && downloadCsv(`Trial balance ${asOf}`, ["Code", "Account", "Debit", "Credit"], [...d.rows.map((r): Cell[] => [r.code, r.name, r.debit, r.credit]), ["", "Total", d.debit, d.credit]])}>
      {!d ? <Wait q={q} /> : (
        <div className={`card card-clip ${css.w860} ${dim(q.isPlaceholderData)}`}>
          <div className={css.scroll}>
            <table className={`table ${css.t} ${css.tb}`}>
              <thead><tr><th className={wide} style={{ width: 70 }}>Code</th><th>Account</th><th className="is-right">Debit</th><th className="is-right">Credit</th></tr></thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.id} className={css.row}>
                    <td className={`muted num ${wide}`}>{r.code}</td>
                    <td><AccountName id={r.id} name={r.name} from={open} to={asOf} /></td>
                    <td className="is-right">{r.debit ? <Money plain value={r.debit} /> : null}</td>
                    <td className="is-right">{r.credit ? <Money plain value={r.credit} /> : null}</td>
                  </tr>
                ))}
                <tr className={`is-total ${css.shade}`}>
                  <td className={wide} /><td>{d.debit === d.credit ? "Total, both sides equal" : "Total, NOT equal"}</td>
                  <td className="is-right"><Money plain strong value={d.debit} /></td><td className="is-right"><Money plain strong value={d.credit} /></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Report>
  );
}

// ---------- cash flow ----------

const FLOW: Partial<Record<EntryType, string>> = { collection: "From customers", refund: "Given back to customers", bill_payment: "To suppliers", expense: "Expenses paid on the spot", tax_payment: "To the tax office", bill: "Bills paid at once", transfer: "Transfer fees", adjustment: "Cash count differences", journal: "Journal entries", credit_note: "Refunds with credit notes" };
export function CashFlowView() {
  const r = useRange();
  const R = r.range;
  const q = useGet<CashFlow>(R && `/reports/cash-flow?from=${R.from}&to=${R.to}`);
  const d = q.data;
  const label = (t: string) => FLOW[t as EntryType] ?? ENTRY_LABEL[t as EntryType];
  const parts = d ? ([["Money in", d.rows.filter((x) => x.amount > 0)], ["Money out", d.rows.filter((x) => x.amount < 0).reverse()]] as const) : [];
  return (
    <Report title="Cash flow" when={R?.label} controls={<RangePicker {...r} />} csv={() => d && R && downloadCsv(`Cash flow ${R.label}`, ["", "Rs"], [["At the start", d.opening], ...d.rows.map((x): Cell[] => [label(x.type), x.amount]), ["At the end", d.closing]])}>
      {!d || !R ? <Wait q={q} /> : (
        <div className={`card card-clip ${css.w620} ${dim(q.isPlaceholderData)}`}>
          <div className={`flex justify-between gap-16 text-md ${css.end}`}><div>At the start</div><Money value={d.opening} strong /></div>
          {parts.map(([title, rows]) => (
            <div key={title} className={css.part}>
              <div className={`flex justify-between strong text-sm ${css.grpHead}`}><div>{title}</div><Money value={rows.reduce((a, x) => a + x.amount, 0)} strong /></div>
              {rows.map((x) => <Fact key={x.type} label={<div className={css.sub}>{label(x.type)} <span className="ghost">{x.n}</span></div>}>{amt(x.amount)}</Fact>)}
              {!rows.length && <p className="text-sm muted">Nothing</p>}
            </div>
          ))}
          <div className={`flex justify-between strong text-md ${css.end} ${css.close}`}><div>At the end</div><Money value={d.closing} strong /></div>
        </div>
      )}
    </Report>
  );
}

// ---------- who owes whom ----------

function Buckets({ d }: { d: { buckets: { label: string; amount: number }[]; total: number } }) {
  return (
    <div className="card pad mb-16">
      <Figure label="Total" value={rs(d.total)} />
      {d.total > 0 && (
        <div className={css.buckets} style={{ "--n": d.buckets.length } as React.CSSProperties}>
          {d.buckets.map((b) => (
            <div key={b.label}>
              <div className={css.track}><span style={{ width: `${(b.amount / d.total) * 100}%` }} /></div>
              <div className={css.bucket}><span className="caption">{b.label}</span><Money value={b.amount} className="text-sm" /></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
const late = (days: number) => (days > 0 ? `${days} ${days === 1 ? "day" : "days"}` : "Not due");

export function ReceivablesView() {
  const q = useGet<Receivables>("/reports/receivables");
  const d = q.data;
  type R = Receivables["rows"][number];
  return (
    <Report title="Customers who owe" csv={() => d && downloadCsv("Customers who owe", ["Customer", "Phone", "Booking", "Event date", "Days", "Owes"], d.rows.map((r) => [r.customer_name, r.customer_phone, r.booking_ref, r.event_date, String(r.days), r.due]))}>
      {!d ? <Wait q={q} /> : (
        <>
          <Buckets d={{ ...d, buckets: d.buckets.slice(1) }} />
          {d.rows.length ? (
            <DataTable<R> rows={d.rows} id={(r) => r.id} href={(r) => `/events/${r.id}`}
              cols={[
                { label: "Customer", cell: (r) => <Two top={r.customer_name} bottom={`${r.event_type} · ${r.booking_ref}`} /> },
                { label: "Phone", cell: (r) => <a href={`tel:${r.customer_phone}`} className="link-btn">{r.customer_phone}</a> },
                { label: "Event", cell: (r) => <Day date={r.event_date} /> },
                { label: "Waiting", right: true, cell: (r) => late(r.days) },
                { label: "Owes", right: true, cell: (r) => <Money value={r.due} late={r.days > CUSTOMER_LATE_DAYS} /> },
              ]}
              phone={(r) => <><Two top={r.customer_name} bottom={`${r.customer_phone} · ${late(r.days)}`} /><Money value={r.due} late={r.days > CUSTOMER_LATE_DAYS} className="text-sm" /></>}
            />
          ) : <div className="card"><EmptyState flat icon={CircleCheck} title="Nobody owes you money" /></div>}
        </>
      )}
    </Report>
  );
}

export function PayablesView() {
  const q = useGet<Payables>("/reports/payables");
  const panel = usePanel();
  const { can } = useSession();
  const d = q.data;
  type R = Payables["rows"][number];
  return (
    <Report title="Suppliers to pay" csv={() => d && downloadCsv("Suppliers to pay", ["Supplier", "Bill", "Bill date", "Pay by", "Days late", "To pay"], d.rows.map((r) => [r.supplier, r.bill_no, r.bill_date, r.due_date, String(Math.max(0, r.days)), r.due]))}>
      {!d ? <Wait q={q} /> : (
        <>
          <Buckets d={d} />
          {d.rows.length ? (
            <DataTable<R> rows={d.rows} id={(r) => r.id} open={can("books.view") ? (r) => panel.bill(r.id) : undefined}
              cols={[
                { label: "Supplier", cell: (r) => r.supplier },
                { label: "Bill", cell: (r) => r.bill_no },
                { label: "Pay by", cell: (r) => <Day date={r.due_date} /> },
                { label: "Late by", right: true, cell: (r) => <span className={r.days > 0 ? "late" : "muted"}>{late(r.days)}</span> },
                { label: "To pay", right: true, cell: (r) => <Money value={r.due} /> },
              ]}
              phone={(r) => <><Two top={r.supplier} bottom={`${r.bill_no} · ${r.days > 0 ? `${late(r.days)} late` : "not due"}`} /><Money value={r.due} late={r.days > 0} className="text-sm" /></>}
            />
          ) : <div className="card"><EmptyState flat icon={CircleCheck} title="No bills waiting" /></div>}
        </>
      )}
    </Report>
  );
}

// ---------- VAT ----------

export function VatView() {
  const r = useRange();
  const R = r.range;
  const q = useGet<Vat>(R && `/reports/vat?from=${R.from}&to=${R.to}`);
  const panel = usePanel();
  const { can } = useSession();
  const d = q.data;
  const minus = (k: string) => (k === "invoice" ? 1 : -1);
  const csv = () => {
    if (!d || !R) return;
    downloadCsv(`VAT ${R.label}`, ["Book", "Date", "Number", "VAT bill no.", "Name", "PAN", "Before VAT", "VAT"], [
      ...d.sales.map((s): Cell[] => ["Sales", s.doc_date, s.number, s.bill_book_no, s.buyer_name, s.buyer_pan, minus(s.kind) * s.taxable, minus(s.kind) * s.vat]),
      ...d.purchases.map((p): Cell[] => ["Purchases", p.entry_date, p.number, p.reference, p.payee, p.pan, p.value, p.vat]),
    ]);
  };
  return (
    <Report title="VAT" when={R?.label} controls={<RangePicker {...r} />} csv={csv}>
      {!d || !R ? <Wait q={q} /> : (
        <div className={`col gap-16 ${dim(q.isPlaceholderData)}`}>
          <div className="card pad">
            <Figures>
              <Figure label="Collected on sales" value={rs(d.output)} note={`on ${rs(d.taxableSales)}`} />
              <Figure label="Paid on purchases" value={rs(d.input)} note={`on ${rs(d.purchaseValue)}`} />
              <Figure label={d.net >= 0 ? "To pay for this period" : "Carried forward"} value={rs(Math.abs(d.net))} />
            </Figures>
            <div className={`flex items-center gap-16 wrap no-print ${css.vatFoot}`}>
              <p className={`text-sm muted ${css.vatNote}`}>Not yet settled with the tax office, all periods: VAT {rs(Math.max(0, d.unpaid.output - d.unpaid.input))}, TDS {rs(d.unpaid.tds)}</p>
              {can("books.post") && <Button onClick={() => panel.record("tax")}>Pay the tax office</Button>}
            </div>
          </div>
          <Section title="Sales" count={d.sales.length}>
            <DataTable card={false} rows={d.sales} id={(s) => s.id} open={(s) => panel.entry(s.entry_id)}
              cols={[
                { label: "Number", cell: (s) => s.number }, { label: "VAT bill no.", cell: (s) => s.bill_book_no || <span className="ghost">Not given</span> }, { label: "Date", cell: (s) => <Day date={s.doc_date} /> }, { label: "Customer", cell: (s) => s.buyer_name }, { label: "PAN", cell: (s) => s.buyer_pan || "–", wide: true },
                { label: "Before VAT", right: true, cell: (s) => <Money plain value={minus(s.kind) * s.taxable} /> }, { label: "VAT", right: true, cell: (s) => <Money plain value={minus(s.kind) * s.vat} /> },
              ]}
              phone={(s) => <><Two top={s.buyer_name} bottom={<>{s.number} · <Day date={s.doc_date} /></>} /><Money value={minus(s.kind) * s.vat} className="text-sm" /></>} />
            {!d.sales.length && <EmptyState icon={ReceiptText} title="No sales in this period" />}
          </Section>
          <Section title="Purchases with VAT" count={d.purchases.length}>
            <DataTable card={false} rows={d.purchases} id={(p) => p.entry_id} open={can("books.view") ? (p) => panel.entry(p.entry_id) : undefined}
              cols={[
                { label: "Bill", cell: (p) => p.reference || p.number }, { label: "Date", cell: (p) => <Day date={p.entry_date} /> }, { label: "Supplier", cell: (p) => p.payee || "–" }, { label: "PAN", cell: (p) => p.pan || <Dot label="Missing" tone="wait" />, wide: true },
                { label: "Before VAT", right: true, cell: (p) => <Money plain value={p.value} /> }, { label: "VAT", right: true, cell: (p) => <Money plain value={p.vat} /> },
              ]}
              phone={(p) => <><Two top={p.payee || "–"} bottom={<>{p.reference || p.number} · <Day date={p.entry_date} /></>} /><Money value={p.vat} className="text-sm" /></>} />
            {!d.purchases.length && <EmptyState icon={ReceiptText} title="No VAT bills in this period" />}
          </Section>
          <Note>A working paper for the VAT return. Check it with your accountant before filing.</Note>
        </div>
      )}
    </Report>
  );
}

// ---------- one account ----------

export function LedgerView() {
  const r = useRange();
  const R = r.range;
  const params = useSearchParams();
  const accounts = useAccounts();
  const [, setAccount] = useParam("account", "");
  const panel = usePanel();
  const { can } = useSession();
  const fallback = accounts.find((a) => a.system_key === "cash")?.id;
  const id = Number(params.get("account")) || fallback || null;
  const q = useGet<Ledger>(R && id ? `/reports/ledger/${id}?from=${R.from}&to=${R.to}` : null);
  const d = q.data;
  type L = Ledger["rows"][number] & { i: number };
  const rows = d?.rows.map((x, i) => ({ ...x, i })).reverse() ?? [];
  const cash = d?.account.profile === "Cash";
  const money = cash || d?.account.profile === "Bank / Wallet";
  return (
    <Report
      title={d?.account.name ?? "Account ledger"}
      when={R?.label}
      controls={<><div className={css.account}><AccountPicker ariaLabel="Account" value={id} onChange={(v) => v && setAccount(String(v))} /></div><RangePicker {...r} /></>}
      csv={() => d && R && downloadCsv(`${d.account.name} ${R.label}`, ["Date", "Voucher", "Details", "Reference", "Debit", "Credit", "Balance"], [[R.from, "", "Balance before", "", null, null, d.opening], ...d.rows.map((x): Cell[] => [x.entry_date, x.number, x.narration, x.reference, x.debit, x.credit, x.balance])])}
    >
      {!d || !R ? <Wait q={q} /> : (
        <div className={`col gap-16 ${dim(q.isPlaceholderData)}`}>
          <div className="card pad"><Figures n={4}>
            <Figure label="Before" value={rs(d.opening)} />
            <Figure label={money ? "In" : "Debit"} value={rs(d.debit)} />
            <Figure label={money ? "Out" : "Credit"} value={rs(d.credit)} />
            <Figure label="After" value={rs(d.closing)} />
          </Figures></div>
          {money && can("books.post") && (
            <div className="flex gap-8 no-print">
              {cash && can("books.reverse") && <Button size="sm" onClick={() => panel.record("count", { moneyId: d.account.id })}>Count this cash</Button>}
              <Button size="sm" onClick={() => panel.record("transfer", { moneyId: d.account.id })}>Move money</Button>
            </div>
          )}
          {rows.length ? (
            <DataTable<L> rows={rows} id={(x) => x.i} open={(x) => panel.entry(x.entry_id)}
              cols={[
                { label: "Date", width: 92, cell: (x) => <Day date={x.entry_date} /> },
                { label: "What", cell: (x) => <Two top={x.narration} bottom={[ENTRY_LABEL[x.type as EntryType], x.number].join(" · ")} className={css.what} /> },
                { label: money ? "In" : "Debit", right: true, cell: (x) => (x.debit ? <Money plain value={x.debit} /> : null) },
                { label: money ? "Out" : "Credit", right: true, cell: (x) => (x.credit ? <Money plain value={x.credit} /> : null) },
                { label: "Balance", right: true, cell: (x) => <Money plain value={x.balance} /> },
              ]}
              phone={(x) => <><Two top={x.narration} bottom={<><Day date={x.entry_date} /> · {x.number}</>} /><div className="right text-sm"><Money value={x.debit - x.credit} sign /><div className="caption num">{amt(x.balance)}</div></div></>}
            />
          ) : <div className="card"><EmptyState flat icon={BookOpen} title="No movements in this period" /></div>}
        </div>
      )}
    </Report>
  );
}

// ---------- the desk ----------

/** What each person took on one day, by account: count the cash drawer against the cash column */
export function TakingsView() {
  const { today } = useSession();
  const [date, set] = useParam("date", today);
  const q = useGet<Takings>(`/reports/takings?date=${date}`);
  const d = q.data;
  type R = Takings["staff"][number];
  const inAccount = (id: number) => (d?.staff ?? []).reduce((a, s) => a + (s.byAccount[id] ?? 0), 0);
  const csv = () =>
    d && downloadCsv(`Cash check ${date}`, ["Staff", ...d.accounts.map((a) => a.name), "Total"], [...d.staff.map((s): Cell[] => [s.name, ...d.accounts.map((a) => s.byAccount[a.id] ?? 0), s.total]), ["Total", ...d.accounts.map((a) => inAccount(a.id)), d.total]]);
  return (
    <Report title="Cash check by staff" when={`On ${formatBS(date)}`} controls={<div className={css.asOf}><DateInput label="" value={date} onChange={set} /></div>} csv={csv}>
      {!d ? <Wait q={q} /> : (
        <div className={`col gap-16 ${css.w860} ${dim(q.isPlaceholderData)}`}>
          <div className="card pad"><Figures>
            <Figure label="Taken" value={rs(d.total)} note={`${d.receipts} ${d.receipts === 1 ? "receipt" : "receipts"}`} />
            <Figure label="In cash" value={rs(d.cash)} note="Count the drawer against this" />
            <Figure label="Into bank and wallets" value={rs(d.total - d.cash)} />
          </Figures></div>
          {d.staff.length ? (
            <DataTable<R> rows={d.staff} id={(s) => s.name}
              cols={[
                { label: "Staff", cell: (s) => s.name },
                ...d.accounts.map((a) => ({ label: a.name, right: true, cell: (s: R) => (s.byAccount[a.id] ? <Money plain value={s.byAccount[a.id]} /> : <span className="ghost">–</span>) })),
                { label: "Total", right: true, cell: (s) => <Money value={s.total} /> },
              ]}
              foot={<tr className="is-total"><td>Total</td>{d.accounts.map((a) => <td key={a.id} className="is-right"><Money plain value={inAccount(a.id)} /></td>)}<td className="is-right"><Money value={d.total} /></td></tr>}
              phone={(s) => <><Two top={s.name} bottom={`Cash ${rs(s.cash)}`} /><Money value={s.total} className="text-sm" /></>}
            />
          ) : <div className="card"><EmptyState flat icon={Banknote} title="Nothing taken on this day" /></div>}
          <Note>Customer payments only, by the person who entered them. A receipt that was reversed is left out; refunds are not taken off.</Note>
        </div>
      )}
    </Report>
  );
}

/** Income before VAT for each completed event, less the bills and expenses entered for it */
export function EventProfitView() {
  const r = useRange();
  const R = r.range;
  const q = useGet<EventProfit>(R && `/reports/event-profit?from=${R.from}&to=${R.to}`);
  const d = q.data;
  type E = EventProfit["rows"][number];
  const margin = (e: { income: number; profit: number }) => (e.income > 0 ? `${Math.round((e.profit / e.income) * 100)}%` : "–");
  const csv = () =>
    d && R && downloadCsv(`Profit per event ${R.label}`, ["Customer", "Event", "Booking", "Date", "Income before VAT", "Costs", "Profit"], d.rows.map((e): Cell[] => [e.customer_name, e.event_type, e.booking_ref, e.event_date, e.income, e.costs, e.profit]));
  return (
    <Report title="Profit per event" when={R?.label} controls={<RangePicker {...r} />} csv={csv}>
      {!d || !R ? <Wait q={q} /> : (
        <div className={`col gap-16 ${dim(q.isPlaceholderData)}`}>
          <div className="card pad"><Figures>
            <Figure label="Income before VAT" value={rs(d.income)} note={`${d.rows.length} completed ${d.rows.length === 1 ? "event" : "events"}`} />
            <Figure label="Costs entered for them" value={rs(d.costs)} />
            <Figure label={d.profit < 0 ? "Loss" : "Profit"} value={rs(Math.abs(d.profit))} note={d.income > 0 ? `${margin(d)} of income` : undefined} />
          </Figures></div>
          {d.rows.length ? (
            <DataTable<E> rows={d.rows} id={(e) => e.id} href={(e) => `/events/${e.id}`}
              cols={[
                { label: "Event", cell: (e) => <Two top={e.customer_name} bottom={[e.event_type, e.hall, e.guests ? `${e.guests} guests` : ""].filter(Boolean).join(" · ")} /> },
                { label: "Date", cell: (e) => <Day date={e.event_date} /> },
                { label: "Income", right: true, cell: (e) => <Money plain value={e.income} /> },
                { label: "Costs", right: true, cell: (e) => (e.costs ? <Money plain value={-e.costs} /> : <span className="ghost">None entered</span>) },
                { label: "Profit", right: true, cell: (e) => <Money value={e.profit} strong /> },
                { label: "Margin", right: true, wide: true, cell: (e) => <span className="num muted">{margin(e)}</span> },
              ]}
              foot={<tr className="is-total"><td>Total</td><td /><td className="is-right"><Money plain value={d.income} /></td><td className="is-right"><Money plain value={-d.costs} /></td><td className="is-right"><Money value={d.profit} strong /></td><td className="is-right is-wide"><span className="num muted">{margin(d)}</span></td></tr>}
              phone={(e) => <><Two top={e.customer_name} bottom={<>{e.event_type} · <Day date={e.event_date} /></>} /><Money value={e.profit} className="text-sm" /></>}
            />
          ) : <div className="card"><EmptyState flat icon={PartyPopper} title="No completed events in this period" /></div>}
          <Note>Costs come from the supplier bills and expenses entered “For an event”. {d.withCosts} of {d.rows.length} events have costs entered; the rest show all their income as profit.</Note>
        </div>
      )}
    </Report>
  );
}
