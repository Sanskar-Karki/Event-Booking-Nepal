"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Fragment } from "react";
import { BookOpen, ChevronRight, CircleCheck, Download, Pencil, Printer } from "lucide-react";
import { AccountPicker, DateInput } from "@/components/fields";
import { Day, EmptyState, Fact, Failed, Figure, Figures, Loading, Money, Note, PageTitle, paisa, Row, Section, Two } from "@/components/kit";
import { ACCOUNTANT, EVERYDAY, under } from "@/components/nav";
import { RangePicker, useRange } from "@/components/range";
import { usePanel } from "@/components/record/panel";
import { useAccounts, useSession, useVenue } from "@/components/session";
import { DataTable } from "@/components/table";
import { useGet } from "@/lib/api";
import { downloadCsv, type Cell } from "@/lib/csv";
import { formatBS, fullAddress, rs } from "@/lib/format";
import { useParam } from "@/lib/param";
import type { BalanceSheet, CashFlow, EventProfit, Ledger, Payables, ProfitLoss, Receivables, Takings, TrialBalance, Vat } from "@/lib/types";
import { CUSTOMER_LATE_DAYS, daysText } from "@/shared/dates";
import { dial } from "@/shared/phone";
import { ENTRY_LABEL, PROFILE_LABEL, type AccountProfile, type EntryType } from "@/shared/types";
import { Button } from "@/ui/button";
import { EventProfitNote, EventProfitTable, eventProfitCsv, StaffTakings, TAKINGS_NOTE, VatBooks } from "./registers";
import css from "./reports.module.css";

// ---------- the list ----------

// the everyday questions first; the accountant's books below, with the pages that are not in the menu
export function ReportsView() {
  const { can } = useSession();
  return (
    <>
      <PageTitle title="Reports" subtitle="Added up fresh each time you open one" />
      <div className={`col gap-24 ${css.narrow}`}>
        {([["Everyday", EVERYDAY], ["For your accountant", ACCOUNTANT]] as const).map(([title, items]) => (
          <Section key={title} title={title}>
            {items.filter((r) => can(r.perm)).map((r) => (
              <Row key={r.href} href={r.href}>
                <r.icon size={18} strokeWidth={1.75} className="faint" />
                <Two top={r.label} bottom={r.answer} />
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

/**
 * The same head for every report. On screen its subtitle is the question the report answers; on paper it is the period,
 * under the name of the venue. `narrow` keeps a statement of two or three columns as wide as it needs to be.
 */
function Report({ title, sub, when, controls, csv, narrow, children }: { title: string; sub?: string; when: string | undefined; controls?: React.ReactNode; csv?: () => void; narrow?: boolean; children: React.ReactNode }) {
  const { venue } = useSession();
  const full = useVenue().venue;
  const path = usePathname();
  const answer = sub ?? [...EVERYDAY, ...ACCOUNTANT].find((r) => under(path, r.href))?.answer;
  return (
    <div className={narrow ? css.narrow : undefined}>
      <div className="print-only mb-16">
        <p className="text-md strong">{venue.name}</p>
        <p className="caption">{[full && fullAddress(full), full?.pan && `PAN ${full.pan}`].filter(Boolean).join(" · ")}</p>
      </div>
      <PageTitle
        back={{ href: "/reports", label: "Reports" }}
        title={title}
        subtitle={<><span className="no-print">{answer}</span><span className="print-only">{when}</span></>}
        action={
          <>
            {controls}
            {csv && <Button aria-label="Download for Excel" onClick={csv} icon={<Download size={15} />}>Excel</Button>}
            <Button aria-label="Print" title="Print" onClick={() => window.print()} className="is-square hide-phone"><Printer size={16} /></Button>
          </>
        }
      />
      {children}
    </div>
  );
}
function Wait({ q }: { q: { error: Error | null; refetch: () => unknown } }) {
  return q.error ? <Failed error={q.error} retry={() => void q.refetch()} /> : <Loading rows={8} />;
}
const dim = (on: boolean) => (on ? "table-dim" : "");
const n = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en-IN")} ${count === 1 ? one : many}`;

function AccountName({ id, name, from, to }: { id: number | null; name: string; from: string; to: string }) {
  const { can } = useSession();
  if (!id || !can("books.view")) return <>{name}</>;
  return <Link href={`/reports/ledger?account=${id}&from=${from}&to=${to}`} className={css.name}>{name}</Link>;
}

// ---------- profit and loss ----------

export function ProfitLossView() {
  const r = useRange();
  const R = r.range;
  const q = useGet<ProfitLoss>(R && `/reports/profit-loss?from=${R.from}&to=${R.to}&compareFrom=${R.before.from}&compareTo=${R.before.to}`);
  const d = q.data;
  const csv = () => d && R && downloadCsv(`Profit and loss ${R.label}`, ["Account", R.label, R.before.label], [...d.groups.flatMap((g): Cell[][] => [...g.accounts.map((a) => [a.name, a.amount, a.previous]), [g.label, g.amount, g.previous]]), ["Profit", d.net, d.previous.net]]);
  const all = d?.groups.flatMap((g) => g.accounts) ?? [];
  const room = paisa(...all.map((a) => a.amount));
  const roomThen = paisa(...all.map((a) => a.previous));
  const pair = (now: number, then: number, strong?: boolean) => (
    <><td className="is-right"><Money plain value={now} strong={strong} room={room} /></td><td className="is-right muted hide-phone"><Money plain value={then} room={roomThen} /></td></>
  );
  return (
    <Report title="Profit and loss" narrow when={R?.label} controls={<RangePicker {...r} />} csv={csv}>
      {!d || !R ? <Wait q={q} /> : (
        <div className={`col gap-16 ${dim(q.isPlaceholderData)}`}>
          <div className="card pad"><Figures>
            <Figure label="Income" value={rs(d.income)} />
            <Figure label="Expenses" value={rs(d.expense)} />
            <Figure label={d.net < 0 ? "Loss" : "Profit"} value={rs(Math.abs(d.net))} note={d.income > 0 && d.net > 0 ? `${Math.round((d.net / d.income) * 100)} paisa kept from each rupee` : undefined} />
          </Figures></div>
          <div className="card card-clip">
            <table className={`table ${css.t}`}>
              <thead><tr><th scope="col"><span className="sr-only">Account</span></th><th scope="col" className="is-right">{R.label}</th><th scope="col" className="is-right hide-phone">{R.before.label}</th></tr></thead>
              <tbody>
                {(["Income", "Expense"] as const).map((c) => (
                  <Fragment key={c}>
                    {d.groups.filter((g) => g.category === c && g.accounts.length).map((g) => (
                      <Fragment key={g.key}>
                        <tr className={css.group}><th scope="rowgroup" colSpan={3}>{g.label}</th></tr>
                        {g.accounts.map((a) => (
                          <tr key={a.id} className={css.row}>
                            <td className={css.indent}><AccountName id={a.id} name={a.name} from={R.from} to={R.to} /></td>
                            {pair(a.amount, a.previous)}
                          </tr>
                        ))}
                      </Fragment>
                    ))}
                    <tr className="is-total">
                      <td>{c === "Income" ? "Total income" : "Total expenses"}</td>
                      {c === "Income" ? pair(d.income, d.previous.income, true) : pair(d.expense, d.previous.expense, true)}
                    </tr>
                  </Fragment>
                ))}
                <tr className={`is-total ${css.shade} ${css.net}`}>
                  <td>{d.net < 0 ? "Loss" : "Profit"}</td>
                  {pair(d.net, d.previous.net, true)}
                </tr>
              </tbody>
            </table>
          </div>
          <Note>Income counts on the day of the event, not the day money arrives. Advances are not income yet.</Note>
        </div>
      )}
    </Report>
  );
}

// ---------- balance sheet ----------

/** One day, kept in the address */
function useDay(name: string) {
  const { today } = useSession();
  const [day, set] = useParam(name, today);
  return { day, control: <div className={css.day}><DateInput label="Day" quiet value={day} onChange={set} /></div> };
}

export function BalanceSheetView() {
  const { day, control } = useDay("asOf");
  const open = useVenue().venue?.books_open_date ?? day;
  const q = useGet<BalanceSheet>(`/reports/balance-sheet?asOf=${day}`);
  const d = q.data;
  type G = BalanceSheet["assets"][number];
  const side = (title: string, groups: G[], sum: [string, number][]) => {
    const room = paisa(...groups.flatMap((g) => g.accounts.map((a) => a.amount)));
    return (
      <section className="card card-clip">
        <h2 className={css.sideTitle}>{title}</h2>
        <div className={css.sideBody}>
          {groups.filter((g) => g.accounts.length).map((g) => (
            <div key={g.label} className={css.grp}>
              <h3 className={css.grpHead}><span>{g.label}</span><Money plain value={g.amount} room={room} /></h3>
              {g.accounts.map((a) => <Fact key={a.name} label={<span className={css.sub}><AccountName id={a.id} name={a.name} from={open} to={day} /></span>}><Money plain value={a.amount} room={room} /></Fact>)}
            </div>
          ))}
        </div>
        {sum.map(([l, v], i) => <div key={l} className={`${css.sum} ${i === sum.length - 1 ? css.sumLast : ""}`}><span>{l}</span><Money value={v} room={room} /></div>)}
      </section>
    );
  };
  const csv = () => d && downloadCsv(`Balance sheet ${day}`, ["Account", "Rs"], [...[...d.assets, ...d.liabilities, ...d.equity].flatMap((g): Cell[][] => [...g.accounts.map((a) => [a.name, a.amount]), [g.label, g.amount]]), ["Total assets", d.totalAssets], ["Total owed and equity", d.totalLiabilities + d.totalEquity]]);
  return (
    <Report title="Balance sheet" when={`On ${formatBS(day)}`} controls={control} csv={csv}>
      {!d ? <Wait q={q} /> : (
        <div className={`${css.sheet} ${dim(q.isPlaceholderData)}`}>
          {side("What the venue has", d.assets, [["Total assets", d.totalAssets]])}
          {side("What it owes, and what is the owner's", [...d.liabilities, ...d.equity], [["Total owed", d.totalLiabilities], ["Owner's share", d.totalEquity], ["Together", d.totalLiabilities + d.totalEquity]])}
          <div className={css.full}>
            {d.totalAssets === d.totalLiabilities + d.totalEquity ? <Note>Both sides are equal, as they must be</Note> : <Note bad>The two sides differ by {rs(Math.abs(d.totalAssets - d.totalLiabilities - d.totalEquity))}. Please report this.</Note>}
          </div>
        </div>
      )}
    </Report>
  );
}

// ---------- trial balance ----------

export function TrialBalanceView() {
  const { day, control } = useDay("asOf");
  const open = useVenue().venue?.books_open_date ?? day;
  const q = useGet<TrialBalance>(`/reports/trial-balance?asOf=${day}`);
  const d = q.data;
  const room = paisa(...(d?.rows.flatMap((r) => [r.debit, r.credit]) ?? []));
  const side = { dr: <abbr title="Debit" className={css.side}>Dr</abbr>, cr: <abbr title="Credit" className={css.side}>Cr</abbr> };
  return (
    <Report title="Trial balance" narrow when={`On ${formatBS(day)}`} controls={control} csv={() => d && downloadCsv(`Trial balance ${day}`, ["Code", "Account", "Debit", "Credit"], [...d.rows.map((r): Cell[] => [r.code, r.name, r.debit, r.credit]), ["", "Total", d.debit, d.credit]])}>
      {!d ? <Wait q={q} /> : (
        <div className={`col gap-16 ${dim(q.isPlaceholderData)}`}>
          <div className="card card-clip">
            <table className={`table ${css.t}`}>
              <thead><tr><th scope="col" className="hide-phone" style={{ width: 76 }}>Code</th><th scope="col">Account</th><th scope="col" className="is-right hide-phone">Debit</th><th scope="col" className="is-right hide-phone">Credit</th><th scope="col" className="is-right only-phone">Balance</th></tr></thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.id} className={css.row}>
                    <td className="muted num hide-phone">{r.code}</td>
                    <td><AccountName id={r.id} name={r.name} from={open} to={day} /></td>
                    <td className="is-right hide-phone">{r.debit > 0 && <Money plain value={r.debit} room={room} />}</td>
                    <td className="is-right hide-phone">{r.credit > 0 && <Money plain value={r.credit} room={room} />}</td>
                    <td className="is-right only-phone"><Money plain value={r.debit || r.credit} room={room} />{r.debit > 0 ? side.dr : side.cr}</td>
                  </tr>
                ))}
                <tr className={`is-total ${css.shade} hide-phone`}>
                  <td /><td>Total</td>
                  <td className="is-right"><Money plain value={d.debit} room={room} /></td><td className="is-right"><Money plain value={d.credit} room={room} /></td>
                </tr>
                <tr className={`is-total ${css.shade} only-phone`}><td>All debits</td><td className="is-right"><Money plain value={d.debit} room={room} />{side.dr}</td></tr>
                <tr className={`is-total ${css.shade} only-phone`}><td>All credits</td><td className="is-right"><Money plain value={d.credit} room={room} />{side.cr}</td></tr>
              </tbody>
            </table>
          </div>
          <Note bad={d.debit !== d.credit}>{d.debit === d.credit ? "Both sides are equal, as they must be" : `The two sides differ by ${rs(Math.abs(d.debit - d.credit))}. Please report this.`}</Note>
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
  const room = paisa(...(d ? [d.opening, ...d.rows.map((x) => x.amount)] : []));
  return (
    <Report title="Cash flow" narrow when={R?.label} controls={<RangePicker {...r} />} csv={() => d && R && downloadCsv(`Cash flow ${R.label}`, ["", "Rs"], [["At the start", d.opening], ...d.rows.map((x): Cell[] => [label(x.type), x.amount]), ["At the end", d.closing]])}>
      {!d || !R ? <Wait q={q} /> : (
        <div className={`card card-clip ${dim(q.isPlaceholderData)}`}>
          <div className={css.end}><span>At the start</span><Money value={d.opening} room={room} /></div>
          {parts.map(([title, rows]) => (
            <div key={title} className={css.part}>
              <h2 className={css.grpHead}><span>{title}</span><Money plain value={rows.reduce((a, x) => a + x.amount, 0)} room={room} /></h2>
              {rows.map((x) => <Fact key={x.type} label={<span className={css.sub}>{label(x.type)}{"\u00a0"}<span className="ghost num">{x.n}</span></span>}><Money plain value={x.amount} room={room} /></Fact>)}
              {!rows.length && <p className={`text-sm muted ${css.sub}`}>Nothing in this period</p>}
            </div>
          ))}
          <div className={`${css.end} ${css.close}`}><span>At the end</span><Money value={d.closing} room={room} /></div>
        </div>
      )}
    </Report>
  );
}

// ---------- who owes whom ----------

/** The total, and how long each part of it has been waiting */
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
const waited = (days: number) => (days > 0 ? daysText(days) : "Not due");

export function ReceivablesView() {
  const { today } = useSession();
  const q = useGet<Receivables>("/reports/receivables");
  const d = q.data;
  type R = Receivables["rows"][number];
  const late = (r: R) => r.days > CUSTOMER_LATE_DAYS;
  return (
    <Report title="Customers who owe" when={`On ${formatBS(today)}`} csv={() => d && downloadCsv("Customers who owe", ["Customer", "Phone", "Booking", "Event date", "Days", "Owes"], d.rows.map((r) => [r.customer_name, r.customer_phone, r.booking_ref, r.event_date, String(r.days), r.due]))}>
      {!d ? <Wait q={q} /> : (
        <>
          <Buckets d={{ ...d, buckets: d.buckets.slice(1) }} />
          {d.rows.length ? (
            <DataTable<R> rows={d.rows} id={(r) => r.id} href={(r) => `/events/${r.id}`}
              cols={[
                { label: "Customer", width: "34%", cell: (r) => <Two top={r.customer_name} bottom={`${r.event_type} · ${r.booking_ref}`} /> },
                { label: "Phone", cell: (r) => (r.customer_phone ? <a href={dial(r.customer_phone)} className="link-btn num">{r.customer_phone}</a> : <span className="ghost">–</span>) },
                { label: "Event", cell: (r) => <Day date={r.event_date} /> },
                { label: "Waiting", right: true, cell: (r) => waited(r.days) },
                { label: "Owes", right: true, cell: (r) => <Money value={r.due} late={late(r)} strong /> },
              ]}
              phone={(r) => <><Two top={r.customer_name} bottom={[r.customer_phone, waited(r.days)].filter(Boolean).join(" · ")} /><Money value={r.due} late={late(r)} className="text-sm" /></>}
            />
          ) : <div className="card"><EmptyState flat icon={CircleCheck} title="Nobody owes you money" /></div>}
        </>
      )}
    </Report>
  );
}

export function PayablesView() {
  const { can, today } = useSession();
  const q = useGet<Payables>("/reports/payables");
  const panel = usePanel();
  const d = q.data;
  type R = Payables["rows"][number];
  return (
    <Report title="Suppliers to pay" when={`On ${formatBS(today)}`} csv={() => d && downloadCsv("Suppliers to pay", ["Supplier", "Bill", "Bill date", "Pay by", "Days late", "To pay"], d.rows.map((r) => [r.supplier, r.bill_no, r.bill_date, r.due_date, String(Math.max(0, r.days)), r.due]))}>
      {!d ? <Wait q={q} /> : (
        <>
          <Buckets d={d} />
          {d.rows.length ? (
            <DataTable<R> rows={d.rows} id={(r) => r.id} open={can("books.view") ? (r) => panel.bill(r.id) : undefined}
              cols={[
                { label: "Supplier", cell: (r) => <span className="strong">{r.supplier}</span> },
                { label: "Bill no.", cell: (r) => r.bill_no },
                { label: "Pay by", cell: (r) => <Day date={r.due_date} /> },
                { label: "Late by", right: true, cell: (r) => <span className={r.days > 0 ? "late" : "muted"}>{waited(r.days)}</span> },
                { label: "To pay", right: true, cell: (r) => <Money value={r.due} strong /> },
              ]}
              phone={(r) => <><Two top={r.supplier} bottom={`${r.bill_no} · ${r.days > 0 ? `${waited(r.days)} late` : "not due"}`} /><Money value={r.due} late={r.days > 0} className="text-sm" /></>}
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
  const d = q.data;
  return (
    <Report title="VAT" when={R?.label} controls={<RangePicker {...r} />}>
      {!d || !R ? <Wait q={q} /> : <VatBooks d={d} range={R} months={r.months} dim={q.isPlaceholderData} />}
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
  const id = Number(params.get("account")) || accounts.find((a) => a.system_key === "cash")?.id || null;
  const q = useGet<Ledger>(R && id ? `/reports/ledger/${id}?from=${R.from}&to=${R.to}` : null);
  const d = q.data;
  type L = Ledger["rows"][number] & { i: number };
  const rows = d?.rows.map((x, i) => ({ ...x, i })).reverse() ?? [];
  const cash = d?.account.profile === "Cash";
  const money = cash || d?.account.profile === "Bank / Wallet";
  const own = accounts.find((a) => a.id === d?.account.id);
  const room = paisa(...(d ? [d.opening, ...rows.flatMap((x) => [x.debit, x.credit])] : []));
  return (
    <Report
      title={d?.account.name ?? "Account ledger"}
      sub={d ? `${PROFILE_LABEL[d.account.profile as AccountProfile]} · ${d.account.code}` : undefined}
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
          {((money && can("books.post")) || (own && can("accounts.setup"))) && (
            <div className="flex wrap gap-8 no-print">
              {cash && can("books.reverse") && <Button size="sm" onClick={() => panel.record("count", { moneyId: d.account.id })}>Count cash</Button>}
              {money && can("books.post") && <Button size="sm" onClick={() => panel.record("transfer", { moneyId: d.account.id })}>Move money</Button>}
              {own && can("accounts.setup") && <Button size="sm" icon={<Pencil size={14} />} onClick={() => panel.record("account", { account: own })}>Edit account</Button>}
            </div>
          )}
          {rows.length ? (
            <DataTable<L> rows={rows} id={(x) => x.i} open={(x) => panel.entry(x.entry_id)}
              cols={[
                { label: "Date", width: 104, cell: (x) => <Day date={x.entry_date} /> },
                { label: "What happened", width: "48%", cell: (x) => <Two top={x.narration} bottom={[ENTRY_LABEL[x.type as EntryType], x.number].join(" · ")} /> },
                { label: money ? "In" : "Debit", right: true, cell: (x) => x.debit > 0 && <Money plain value={x.debit} room={room} /> },
                { label: money ? "Out" : "Credit", right: true, cell: (x) => x.credit > 0 && <Money plain value={x.credit} room={room} /> },
                { label: "Balance", right: true, cell: (x) => <Money plain value={x.balance} room={room} /> },
              ]}
              phone={(x) => <><Two top={x.narration} bottom={<><Day date={x.entry_date} /> · {x.number}</>} /><div className="right text-sm"><Money value={x.debit - x.credit} sign /><div className="caption">then <Money plain value={x.balance} className={css.then} /></div></div></>}
            />
          ) : <div className="card"><EmptyState flat icon={BookOpen} title="Nothing moved in this period" /></div>}
        </div>
      )}
    </Report>
  );
}

// ---------- the desk ----------

/** What each person took on one day, by account: count the cash drawer against the cash column */
export function TakingsView() {
  const { today } = useSession();
  const { day, control } = useDay("date");
  const q = useGet<Takings>(`/reports/takings?date=${day}`);
  const d = q.data;
  const csv = () =>
    d && downloadCsv(`Cash check ${day}`, ["Staff", ...d.accounts.map((a) => a.name), "Total"], [...d.staff.map((s): Cell[] => [s.name, ...d.accounts.map((a) => s.byAccount[a.id] ?? 0), s.total]), ["All staff", ...d.accounts.map((a) => d.staff.reduce((sum, s) => sum + (s.byAccount[a.id] ?? 0), 0)), d.total]]);
  return (
    <Report title="Cash check by staff" when={`On ${formatBS(day)}`} controls={control} csv={csv}>
      {!d ? <Wait q={q} /> : (
        <div className={`col gap-16 ${dim(q.isPlaceholderData)}`}>
          <div className="card pad"><Figures>
            <Figure label="Taken" value={rs(d.total)} note={n(d.receipts, "receipt")} />
            <Figure label="In cash" value={rs(d.cash)} note={d.cash > 0 && "Count the drawer against this"} />
            <Figure label="Into bank and wallets" value={rs(d.total - d.cash)} />
          </Figures></div>
          <StaffTakings d={d} today={today} />
          <Note>{TAKINGS_NOTE}</Note>
        </div>
      )}
    </Report>
  );
}

/** Income before VAT for each completed event, less the bills and expenses entered for it */
export function EventProfitView() {
  const r = useRange("year");
  const R = r.range;
  const q = useGet<EventProfit>(R && `/reports/event-profit?from=${R.from}&to=${R.to}`);
  const d = q.data;
  return (
    <Report title="Profit per event" when={R?.label} controls={<RangePicker {...r} />} csv={() => d && R && eventProfitCsv(d, R)}>
      {!d || !R ? <Wait q={q} /> : (
        <div className={`col gap-16 ${dim(q.isPlaceholderData)}`}>
          <div className="card pad"><Figures>
            <Figure label="Income before VAT" value={rs(d.income)} note={n(d.rows.length, "completed event")} />
            <Figure label="Costs entered for them" value={rs(d.costs)} note={d.withCosts < d.rows.length ? `For ${d.withCosts} of ${n(d.rows.length, "event")}` : undefined} />
            <Figure label={d.profit < 0 ? "Loss" : "Profit"} value={rs(Math.abs(d.profit))} note={d.income > 0 && d.costs > 0 ? `${Math.round((d.profit / d.income) * 100)}% of income` : undefined} />
          </Figures></div>
          <EventProfitTable d={d} />
          <EventProfitNote d={d} />
        </div>
      )}
    </Report>
  );
}
