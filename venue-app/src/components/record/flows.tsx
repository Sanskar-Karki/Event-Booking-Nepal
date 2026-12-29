"use client";

import { useMemo, useState } from "react";
import { ArrowDownUp, Check, Plus, X } from "lucide-react";
import { useGet } from "@/lib/api";
import { formatBSShort, rs } from "@/lib/format";
import type { BillPage, PriceList } from "@/lib/types";
import { addDays } from "@/shared/dates";
import { onlyDigits } from "@/shared/digits";
import { taxOn } from "@/shared/money";
import { advanceOf } from "@/shared/slots";
import { EXPENSE_PROFILES } from "@/shared/types";
import { Button, IconButton } from "@/ui/button";
import { AccountPicker, AmountInput, Choice, DateInput, EventPicker, Field, MoneyPicker, Quick, SupplierPicker, Switchy, TextInput, useDefaultMoney, type SupplierChoice } from "../fields";
import { Day, Note } from "../kit";
import { useAccounts, useMoneyAccounts, useSession, useVenue } from "../session";
import { BookingForm, HoldForm, ReleaseForm } from "./booking";
import { AccountForm, CancelForm, ChargeForm, CompleteForm, CreditForm, KeepForm, OpeningForm, RefundForm, ReinstateForm, SupplierForm, UndoForm, WriteOffForm } from "./flows-more";
import { Form, MoreDetails, needReason, Preview, useFiles, usePost } from "./frame";
import type { Flow, Preset } from "./panel";
import css from "./flows.module.css";

export function FlowView({ flow, preset }: { flow: Flow; preset: Preset }) {
  switch (flow) {
    case "collect": return <Collect preset={preset} />;
    case "expense": return <Expense preset={preset} />;
    case "bill": return <BillForm preset={preset} />;
    case "pay": return <Pay preset={preset} />;
    case "transfer": return <Transfer preset={preset} />;
    case "count": return <Count preset={preset} />;
    case "tax": return <Tax preset={preset} />;
    case "journal": return <Journal />;
    case "event": return <BookingForm preset={preset} />;
    case "hold": return <HoldForm preset={preset} />;
    case "release": return <ReleaseForm preset={preset} />;
    case "complete": return <CompleteForm preset={preset} />;
    case "undo": return <UndoForm preset={preset} />;
    case "charge": return <ChargeForm preset={preset} />;
    case "credit": return <CreditForm preset={preset} />;
    case "refund": return <RefundForm preset={preset} />;
    case "cancel": return <CancelForm preset={preset} />;
    case "keep": return <KeepForm preset={preset} />;
    case "writeoff": return <WriteOffForm preset={preset} />;
    case "reinstate": return <ReinstateForm preset={preset} />;
    case "supplier": return <SupplierForm preset={preset} />;
    case "account": return <AccountForm preset={preset} />;
    case "opening": return <OpeningForm />;
  }
}

/** Account ids used by automatic postings, for the preview */
export function useSystem() {
  const accounts = useAccounts();
  return useMemo(() => Object.fromEntries(accounts.filter((a) => a.system_key).map((a) => [a.system_key, a.id])) as Record<string, number>, [accounts]);
}

// ---------- money from a customer ----------

function Collect({ preset }: { preset: Preset }) {
  const { today, can } = useSession();
  const sys = useSystem();
  const { post, saving, error } = usePost();
  const [event, setEvent] = useState(preset.event ?? null);
  const [amount, setAmount] = useState<number | null>(preset.amount ?? null);
  const asks = useGet<PriceList>(can("bookings.add") ? "/price-list" : null, { staleTime: 60_000 }).data?.rules.advance_bp || 2500;
  const [into, setInto] = useDefaultMoney("in");
  const [money, setMoney] = useState<number | null>(preset.moneyId ?? null);
  const [date, setDate] = useState(today);
  const [reference, setReference] = useState("");
  const [billBookNo, setBillBookNo] = useState("");
  const { venue } = useVenue();
  const [over, setOver] = useState(false);
  const account = money ?? into;
  const done = event?.status === "completed";
  const left = event ? (done ? event.receivable : event.total - event.advances) : 0;
  const tooMuch = !!event && !!amount && amount > left;
  const toDue = done ? Math.min(amount ?? 0, event.receivable) : 0;
  const part = (bp: number) => (event ? advanceOf(event.total, bp) : 0);
  const quick =
    event && left > 0
      ? [
          ...(event.advances === 0 && !done ? [...new Set([asks, 5000])].filter((bp) => part(bp) > 0 && part(bp) < left).map((bp) => ({ label: `${bp / 100}%${bp === asks ? " advance" : ""}, ${rs(part(bp))}`, run: () => setAmount(part(bp)), on: amount === part(bp) })) : []),
          { label: `All that is left, ${rs(left)}`, run: () => setAmount(left), on: amount === left },
        ]
      : [];
  return (
    <Form
      title="Take payment"
      subtitle={preset.event ? `${preset.event.customer_name} · ${preset.event.event_type}` : "Money a customer gives you, before or after the event"}
      saving={saving}
      error={error}
      needs={[!event && "the customer", !amount && "an amount", !account && "where it was received", tooMuch && !over && `a yes to ${rs(amount - left)} more than is due`]}
      label={amount ? `Save ${rs(amount)}` : "Save payment"}
      submit={() => void post(`/events/${event!.id}/collections`, { amount, accountId: account, date, reference, billBookNo, allowOver: tooMuch }, `${rs(amount!)} from ${event!.customer_name} saved`)}
    >
      <EventPicker value={event} onChange={(e) => (setEvent(e), setOver(false))} error={error?.fields.event} />
      <Field label="Amount" htmlFor="amount" hint={event && (left > 0 ? `${rs(left)} left` : "Fully paid")} error={error?.fields.amount}>
        <AmountInput id="amount" big autoFocus={!!preset.event} value={amount} onChange={(v) => (setAmount(v), setOver(false))} />
        {quick.length > 0 && <Quick options={quick} />}
      </Field>
      {tooMuch && (
        <div className={css.box}>
          <Switchy on={over} onChange={setOver} label={`Accept ${rs(amount - left)} more than is due`} hint="The extra is kept as the customer's credit and can be refunded" />
        </div>
      )}
      <MoneyPicker label="Received in" value={account} onChange={(id) => (setInto(id), setMoney(id))} error={error?.fields.accountId} />
      {venue?.vat_registered && <TextInput label="VAT bill no." optional value={billBookNo} onChange={setBillBookNo} placeholder="4431" help="From your own bill book or billing software. This receipt is not a tax invoice." error={error?.fields.billBookNo} />}
      <MoreDetails open={date !== today || !!reference || !!error?.fields.date || !!error?.fields.reference} summary="date, reference">
        <div className={css.pair}>
          <DateInput label="Date" value={date} onChange={setDate} error={error?.fields.date} className={css.date} />
          <TextInput label="Reference" optional value={reference} onChange={setReference} placeholder="Txn or cheque no." className={css.rest} />
        </div>
      </MoreDetails>
      {event?.status === "tentative" && <Note>This date is on hold. The payment confirms the booking.</Note>}
      {event && amount ? (
        <Preview
          lines={[{ account, debit: amount }, { account: sys.receivable, credit: toDue }, { account: sys.advances, credit: amount - toDue }]}
          note={done ? (event.receivable - toDue > 0 ? `${rs(event.receivable - toDue)} will still be due` : "Nothing more will be due") : "It becomes income on the day you mark the event completed"}
        />
      ) : null}
    </Form>
  );
}

// ---------- paid on the spot ----------

function Expense({ preset }: { preset: Preset }) {
  const { today } = useSession();
  const { vatRate, rates } = useVenue();
  const sys = useSystem();
  const { post, saving, error } = usePost();
  const files = useFiles();
  const [account, setAccount] = useState<number | null>(null);
  const [amount, setAmount] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [payee, setPayee] = useState("");
  const [last, setLast] = useDefaultMoney("out");
  const [money, setMoney] = useState<number | null>(preset.moneyId ?? null);
  const [date, setDate] = useState(today);
  const [reference, setReference] = useState("");
  const [hasVat, setHasVat] = useState(false);
  const [hasTds, setHasTds] = useState(false);
  const [tds, setTds] = useState<number | null>(null);
  const [forEvent, setForEvent] = useState<Parameters<typeof EventPicker>[0]["value"]>(preset.event ?? null);
  const accounts = useAccounts();
  const from = money ?? last;
  const bp = hasVat && vatRate ? vatRate.rate_bp : 0;
  const net = amount ? Math.round((amount * 10000) / (10000 + bp)) : 0;
  const vat = (amount ?? 0) - net;
  const held = hasTds ? (tds ?? 0) : 0;
  const name = accounts.find((a) => a.id === account)?.name;
  const tdsRates = rates.filter((r) => r.kind === "tds");
  return (
    <Form
      title="Add expense"
      subtitle="Something you paid for on the spot"
      saving={saving}
      error={error}
      needs={[!amount && "the amount", !account && "what it was for", !from && "where it was paid from"]}
      label={amount ? `Save ${rs(amount)}` : "Save expense"}
      submit={() =>
        void post(
          "/expenses",
          { date, accountId: from, payee, reference, tds: held, eventId: forEvent?.id, lines: [{ accountId: account, description: text.trim() || name, net, vatRateBp: bp, ...(bp ? { vat } : {}) }] },
          `${name} ${rs(amount!)} saved`,
          files.upload,
        )
      }
    >
      <Field label="Amount paid" htmlFor="amount" error={error?.fields["lines.0.net"]}>
        <AmountInput id="amount" big autoFocus value={amount} onChange={setAmount} />
      </Field>
      <AccountPicker label="What was it for?" value={account} onChange={setAccount} profiles={EXPENSE_PROFILES} placeholder="Electricity, wages, repairs…" error={error?.fields["lines.0.accountId"]} />
      <MoneyPicker label="Paid from" value={from} onChange={(id) => (setLast(id), setMoney(id))} needs={amount ?? 0} />
      <MoreDetails
        open={!!text || date !== today || !!payee || !!reference || !!forEvent || hasVat || hasTds || ["lines.0.description", "date", "eventId", "tds"].some((k) => error?.fields[k])}
        summary="details, paid to, date, event, VAT"
      >
      <TextInput label="Details" optional value={text} onChange={setText} placeholder="Plumber for the kitchen sink" error={error?.fields["lines.0.description"]} />
      <TextInput label="Paid to" optional value={payee} onChange={setPayee} placeholder="Ram Plumbing Works" />
      <div className={css.pair}>
        <DateInput label="Date" value={date} onChange={setDate} error={error?.fields.date} className={css.date} />
        <TextInput label="Reference" optional value={reference} onChange={setReference} placeholder="Receipt or txn no." className={css.rest} />
      </div>
      <EventPicker forCosts value={forEvent} onChange={setForEvent} error={error?.fields.eventId} />
      <div className="col gap-8">
          {vatRate && <Switchy on={hasVat} onChange={setHasVat} label={`The amount includes ${vatRate.name}`} hint={hasVat && amount ? `${rs(net)} cost and ${rs(vat)} VAT you can claim back` : "Only with a proper VAT bill in the venue's name"} />}
          <Switchy on={hasTds} onChange={setHasTds} label="Tax was withheld (TDS)" hint="You keep part of the payment and pay it to the tax office later" />
          {hasTds && (
            <div className={css.indent}>
              <AmountInput ariaLabel="Tax withheld" value={tds} onChange={setTds} />
              {tdsRates.length > 0 && <Quick options={tdsRates.map((r) => ({ label: r.name, run: () => setTds(taxOn(net, r.rate_bp)) }))} />}
            </div>
          )}
      </div>
      </MoreDetails>
      {files.ui}
      {amount && account ? <Preview lines={[{ account, debit: net }, { account: sys.vat_input, debit: vat }, { account: sys.tds, credit: held }, { account: from, credit: amount - held }]} /> : null}
    </Form>
  );
}

// ---------- a bill to pay later ----------

interface BillLine {
  key: number;
  account: number | null;
  text: string;
  amount: number | null;
}
function BillForm({ preset }: { preset: Preset }) {
  const { today } = useSession();
  const { vatRate, venue } = useVenue();
  const sys = useSystem();
  const accounts = useAccounts();
  const { post, saving, error } = usePost();
  const files = useFiles();
  const [supplier, setSupplier] = useState<SupplierChoice | null>(preset.supplier ?? null);
  const [billNo, setBillNo] = useState("");
  const [date, setDate] = useState(today);
  const [days, setDays] = useState<number | null>(30);
  const [due, setDue] = useState("");
  const [lines, setLines] = useState<BillLine[]>([{ key: 0, account: null, text: "", amount: null }]);
  const [hasVat, setHasVat] = useState(false);
  const [paid, setPaid] = useState(false);
  const [forEvent, setForEvent] = useState<Parameters<typeof EventPicker>[0]["value"]>(preset.event ?? null);
  const [from, setFrom] = useDefaultMoney("out");
  const bp = hasVat && vatRate ? vatRate.rate_bp : 0;
  const dueDate = days === null ? due || date : addDays(date, days);
  const net = lines.reduce((a, l) => a + (l.amount ?? 0), 0);
  const vat = lines.reduce((a, l) => a + taxOn(l.amount ?? 0, bp), 0);
  const total = net + vat;
  const edit = (key: number, v: Partial<BillLine>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...v } : l)));
  const ready = !!supplier && !!billNo.trim() && lines.every((l) => l.account && l.amount) && (!paid || !!from);
  const stocked = (id: number) => venue?.purchase_policy === "inventory" && accounts.find((a) => a.id === id)?.profile === "Credit Purchase Expense";
  return (
    <Form
      title="Add bill"
      subtitle="Goods or services you have received. Pay now or later."
      saving={saving}
      error={error}
      needs={[!supplier && "the supplier", !billNo.trim() && "the bill number", lines.some((l) => !l.account) && "what was bought", lines.some((l) => !l.amount) && (lines.length > 1 ? "an amount on every line" : "the amount"), paid && !from && "where it was paid from"]}
      label={total ? `Save bill of ${rs(total)}` : "Save bill"}
      submit={() =>
        void post(
          "/bills",
          {
            ...(supplier!.id ? { supplierId: supplier!.id } : { supplier: { name: supplier!.name } }),
            billNo, billDate: date, dueDate,
            lines: lines.map((l) => ({ accountId: l.account, description: l.text.trim() || accounts.find((a) => a.id === l.account)?.name, net: l.amount, vatRateBp: bp })),
            ...(paid ? { payNow: { accountId: from, amount: total } } : {}),
            eventId: forEvent?.id,
          },
          `Bill of ${rs(total)} from ${supplier!.name} saved`,
          files.upload,
          !paid,
        )
      }
    >
      <SupplierPicker allowNew value={supplier} onChange={setSupplier} error={error?.fields.supplierId} />
      <div className={css.pair}>
        <TextInput label="Bill number" value={billNo} onChange={setBillNo} placeholder="As printed" className={css.rest} error={error?.fields.billNo} />
        <DateInput label="Bill date" value={date} onChange={setDate} className={css.date} error={error?.fields.billDate} />
      </div>
      <Field label="What was bought">
        <div className="col gap-8">
          {lines.map((l) => (
            <div key={l.key} className={`${css.box} ${css.tight} ${css.line}`}>
              <AccountPicker ariaLabel="Type of cost" placeholder="Type: food, drinks, gas…" value={l.account} onChange={(account) => edit(l.key, { account })} profiles={EXPENSE_PROFILES} />
              {lines.length > 1 ? (
                <IconButton small label="Remove line" className={css.mid} onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>
                  <X size={15} />
                </IconButton>
              ) : (
                <span />
              )}
              <div className={`flex gap-8 ${css.span}`}>
                <TextInputBare value={l.text} onChange={(text) => edit(l.key, { text })} placeholder="Rice 50 kg, dal 20 kg" />
                <div className={css.lineAmount}>
                  <AmountInput words={false} ariaLabel={hasVat ? "Amount before VAT" : "Amount"} value={l.amount} onChange={(amount) => edit(l.key, { amount })} />
                </div>
              </div>
            </div>
          ))}
        </div>
        <Button variant="ghost" size="sm" icon={<Plus size={14} />} onClick={() => setLines([...lines, { key: Math.max(...lines.map((l) => l.key)) + 1, account: lines.at(-1)!.account, text: "", amount: null }])} className={css.add}>
          Add line
        </Button>
      </Field>
      {vatRate && <Switchy on={hasVat} onChange={setHasVat} label={`Add ${vatRate.name}`} hint="For a VAT bill. Type the amounts before VAT." />}
      {hasVat && net > 0 && (
        <div className={`text-xs muted num ${css.up} ${css.indent}`}>
          {rs(net)} + {rs(vat)} VAT = <span className={css.total}>{rs(total)}</span>
        </div>
      )}
      <Switchy on={paid} onChange={setPaid} label="Already paid in full" />
      {paid ? (
        <MoneyPicker label="Paid from" value={from} onChange={setFrom} needs={total} />
      ) : (
        <Field label="Pay by" hint={formatBSShort(dueDate)} error={error?.fields.dueDate}>
          <Quick options={[7, 15, 30, 45].map((d) => ({ label: `${d} days`, run: () => setDays(d), on: days === d })).concat({ label: "Other date", run: () => (setDue(dueDate), setDays(null)), on: days === null })} />
          {days === null && (
            <div className="mt-8">
              <DateInput label="Due date" value={due} onChange={setDue} min={date} max={null} quick="none" />
            </div>
          )}
        </Field>
      )}
      <MoreDetails open={!!forEvent || !!error?.fields.eventId} summary="for an event">
        <EventPicker forCosts value={forEvent} onChange={setForEvent} error={error?.fields.eventId} />
      </MoreDetails>
      {files.ui}
      {ready && total ? (
        <Preview
          lines={[...lines.map((l) => ({ account: stocked(l.account!) ? sys.stock : l.account, debit: l.amount ?? 0 })), { account: sys.vat_input, debit: vat }, paid ? { account: from, credit: total } : { account: sys.payable, credit: total }]}
          note={paid ? undefined : "The cost is counted now. Paying the bill later will not count it again."}
        />
      ) : null}
    </Form>
  );
}
function TextInputBare({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <input className="input grow" value={value} placeholder={placeholder} aria-label="Details" onChange={(e) => onChange(e.target.value)} />
  );
}

// ---------- paying suppliers ----------

function Pay({ preset }: { preset: Preset }) {
  const { today } = useSession();
  const sys = useSystem();
  const { rates } = useVenue();
  const { post, saving, error } = usePost();
  const [supplier, setSupplier] = useState<SupplierChoice | null>(preset.supplier ?? null);
  const [off, setOff] = useState<Set<number>>(new Set());
  const [typed, setTyped] = useState<number | null>(null);
  const [touched, setTouched] = useState(false);
  const [last, setLast] = useDefaultMoney("out");
  const [money, setMoney] = useState<number | null>(preset.moneyId ?? null);
  const [date, setDate] = useState(today);
  const [reference, setReference] = useState("");
  const [hasTds, setHasTds] = useState(false);
  const [tds, setTds] = useState<number | null>(null);
  const from = money ?? last;
  const bills = useGet<BillPage>(supplier?.id ? `/bills?view=open&supplier=${supplier.id}` : null, { keep: false }).data?.rows ?? [];
  const isOn = (id: number) => (preset.billIds ? preset.billIds.includes(id) !== off.has(id) : !off.has(id));
  const chosen = bills.filter((b) => isOn(b.id));
  const full = chosen.reduce((a, b) => a + b.due, 0);
  const amount = touched ? typed : full || null;
  // one sum pays the oldest bills first
  const plan = new Map<number, number>();
  chosen.reduce((rest, b) => {
    const pay = Math.min(rest, b.due);
    plan.set(b.id, pay);
    return rest - pay;
  }, amount ?? 0);
  const held = hasTds ? (tds ?? 0) : 0;
  const parts = [...plan].filter(([, a]) => a > 0);
  const tdsRates = rates.filter((r) => r.kind === "tds");
  return (
    <Form
      title="Pay supplier"
      subtitle="One payment can clear several bills, fully or in part"
      saving={saving}
      error={error}
      needs={[!supplier && "the supplier", !!supplier && !parts.length && (chosen.length ? "an amount" : "a bill to pay"), !from && "where it is paid from", !!amount && amount > full && `an amount up to ${rs(full)}`, !!amount && held >= amount && "less tax withheld than the payment"]}
      label={amount ? `Pay ${rs(amount - held)}` : "Pay"}
      submit={() => {
        // tax withheld is shared across the bills in proportion, with any odd paisa on the first
        const share = parts.map(([, a]) => Math.floor((held * a) / amount!));
        share[0] += held - share.reduce((a, b) => a + b, 0);
        void post("/bill-payments", { supplierId: supplier!.id, accountId: from, date, reference, allocations: parts.map(([billId, a], i) => ({ billId, amount: a, tds: share[i] })) }, `${rs(amount! - held)} paid to ${supplier!.name}`);
      }}
    >
      <SupplierPicker dueFirst value={supplier} onChange={(s) => (setSupplier(s), setOff(new Set()), setTouched(false))} />
      {supplier && bills.length > 0 && (
        <Field label="Bills" hint={`${rs(bills.reduce((a, b) => a + b.due, 0))} in total`}>
          <div className={css.bills}>
            {bills.map((b) => {
              const on = isOn(b.id);
              const part = plan.get(b.id) ?? 0;
              return (
                <label key={b.id} className={css.bill}>
                  <input type="checkbox" checked={on} onChange={() => (setOff(new Set(off.has(b.id) ? [...off].filter((x) => x !== b.id) : [...off, b.id])), setTouched(false))} className={css.check} />
                  <span className="grow">
                    <span className="text-xs strong truncate">{b.bill_no}</span>
                    <span className={`caption truncate${b.due_date < today ? " late" : ""}`}>
                      {b.due_date < today ? "Was due" : "Due"} <Day date={b.due_date} />
                    </span>
                  </span>
                  <span className="num right text-xs">
                    {rs(b.due)}
                    {on && part < b.due && <span className="caption block">{part ? `paying ${rs(part)}` : "not this time"}</span>}
                  </span>
                </label>
              );
            })}
          </div>
        </Field>
      )}
      <Field label="Amount" htmlFor="amount" error={(amount ?? 0) > full && full > 0 ? `That is more than the chosen bills (${rs(full)})` : undefined}>
        <AmountInput id="amount" big value={amount} onChange={(v) => (setTyped(v), setTouched(true))} />
      </Field>
      <MoneyPicker label="Pay from" value={from} onChange={(id) => (setLast(id), setMoney(id))} needs={(amount ?? 0) - held} />
      <MoreDetails open={date !== today || !!reference || hasTds || !!error?.fields.date || !!error?.fields.reference} summary="date, reference, tax withheld">
      <div className={css.pair}>
        <DateInput label="Date" value={date} onChange={setDate} className={css.date} error={error?.fields.date} />
        <TextInput label="Reference" optional value={reference} onChange={setReference} placeholder="Cheque or txn no." className={css.rest} />
      </div>
      <Switchy on={hasTds} onChange={setHasTds} label="Withhold tax (TDS)" hint="Pay the supplier less and owe the rest to the tax office" />
      {hasTds && (
        <div className={`${css.indent} ${css.up}`}>
          <AmountInput ariaLabel="Tax withheld" value={tds} onChange={setTds} />
          {tdsRates.length > 0 && amount ? <Quick options={tdsRates.map((r) => ({ label: r.name, run: () => setTds(taxOn(amount, r.rate_bp)) }))} /> : null}
        </div>
      )}
      </MoreDetails>
      {amount && supplier && amount <= full ? <Preview lines={[{ account: sys.payable, debit: amount }, { account: sys.tds, credit: held }, { account: from, credit: amount - held }]} note="The cost was already counted when the bill was entered" /> : null}
    </Form>
  );
}

// ---------- between own accounts ----------

function Transfer({ preset }: { preset: Preset }) {
  const { today } = useSession();
  const sys = useSystem();
  const money = useMoneyAccounts();
  const { post, saving, error } = usePost();
  const [a, setA] = useState<number | null>(preset.moneyId ?? null);
  const [b, setB] = useState<number | null>(null);
  const from = a ?? money[0]?.id ?? null;
  const to = b ?? money.find((m) => m.profile === "Bank / Wallet" && m.id !== from)?.id ?? null;
  const [amount, setAmount] = useState<number | null>(null);
  const [fee, setFee] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  const [reference, setReference] = useState("");
  const box = money.find((m) => m.id === from);
  return (
    <Form
      title="Move money"
      subtitle="Between your own cash, bank and wallets. Not income, not expense."
      saving={saving}
      error={error}
      needs={[!from && "where it leaves", !to && "where it goes", !!to && from === to && "two different places", !amount && "an amount", !!amount && (fee ?? 0) >= amount && "a fee smaller than the amount"]}
      label={amount ? `Move ${rs(amount)}` : "Move money"}
      submit={() => void post("/transfers", { date, fromId: from, toId: to, amount, fee: fee ?? 0, reference }, `${rs(amount!)} moved to ${money.find((m) => m.id === to)?.name}`)}
    >
      <MoneyPicker label="From" value={from} onChange={(id) => (setA(id), id === to && setB(from))} needs={amount ?? 0} />
      <div className={`col items-center ${css.swap}`}>
        <IconButton small label="Swap from and to" onClick={() => (setA(to), setB(from))}>
          <ArrowDownUp size={15} />
        </IconButton>
      </div>
      <MoneyPicker label="To" value={to} onChange={setB} exclude={from} />
      <Field label="Amount leaving" htmlFor="amount" error={error?.fields.amount}>
        <AmountInput id="amount" big autoFocus value={amount} onChange={setAmount} />
        {box && box.balance > 0 && <Quick options={[{ label: `All of it, ${rs(box.balance)}`, run: () => setAmount(box.balance), on: amount === box.balance }]} />}
      </Field>
      <MoreDetails open={date !== today || !!fee || !!reference || !!error?.fields.date || !!error?.fields.fee} summary="date, fee, reference">
      <div className={css.pair}>
        <DateInput label="Date" value={date} onChange={setDate} className={css.date} error={error?.fields.date} />
        <Field label="Fee charged" optional className={css.rest} error={error?.fields.fee}>
          <AmountInput words={false} ariaLabel="Fee charged" value={fee} onChange={setFee} />
        </Field>
      </div>
      <TextInput label="Reference" optional value={reference} onChange={setReference} placeholder="Deposit slip no." />
      </MoreDetails>
      {amount && from && to ? <Preview lines={[{ account: from, credit: amount }, { account: to, debit: amount - (fee ?? 0) }, { account: sys.bank_charges, debit: fee ?? 0 }]} /> : null}
    </Form>
  );
}

// ---------- counting the cash box ----------

const NOTES = [1000, 500, 100, 50, 20, 10, 5, 2, 1];
function Count({ preset }: { preset: Preset }) {
  const { today } = useSession();
  const sys = useSystem();
  const money = useMoneyAccounts();
  const { post, saving, error } = usePost();
  const [picked, setPicked] = useState<number | null>(preset.moneyId ?? null);
  const account = picked ?? money.find((m) => m.profile === "Cash")?.id ?? null;
  const [byNote, setByNote] = useState(true);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [typed, setTyped] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const box = money.find((m) => m.id === account);
  const touched = byNote ? Object.values(notes).some((n) => n !== "") : typed !== null;
  const counted = byNote ? NOTES.reduce((a, n) => a + n * 100 * (Number(notes[n]) || 0), 0) : (typed ?? 0);
  const diff = counted - (box?.balance ?? 0);
  return (
    <Form
      title="Count cash"
      subtitle="Count what is in the box. Any difference is recorded with a reason."
      saving={saving}
      error={error}
      needs={[!account && "the cash box", !touched && "what you counted", touched && diff !== 0 && needReason(reason)]}
      label={!touched ? "Save count" : diff === 0 ? "Save, it matches" : `Save ${rs(Math.abs(diff))} ${diff < 0 ? "short" : "over"}`}
      submit={() => void post("/cash-counts", { accountId: account, date: today, counted, reason: diff === 0 ? "Counted and matched" : reason }, diff === 0 ? `${box?.name} counted: it matches` : `${box?.name} corrected to ${rs(counted)}`)}
    >
      <MoneyPicker only="Cash" label="Which box?" value={account} onChange={setPicked} />
      <Field label="Counted" hint={<button type="button" onClick={() => setByNote(!byNote)} className={css.toggle}>{byNote ? "Type the total instead" : "Count by notes instead"}</button>}>
        {byNote ? (
          <div className={css.notes}>
            {NOTES.map((n, i) => (
              <div key={n} className={css.cashNote}>
                <label htmlFor={`n${n}`} className={`muted text-xs num right ${css.noteLabel}`}>
                  {n} ×
                </label>
                <input id={`n${n}`} data-autofocus={i === 0 || undefined} inputMode="numeric" value={notes[n] ?? ""} placeholder="0" onChange={(e) => setNotes({ ...notes, [n]: onlyDigits(e.target.value).slice(0, 6) })} className={`num ${css.noteInput}`} />
              </div>
            ))}
          </div>
        ) : (
          <AmountInput big autoFocus value={typed} onChange={setTyped} ariaLabel="Counted total" />
        )}
      </Field>
      <div className={`${css.box} ${css.roomy}`}>
        {[["You counted", counted], ["The books say", box?.balance ?? 0]].map(([l, v]) => (
          <div key={l} className={css.sumRow}>
            <span className="muted">{l}</span>
            <span className="num">{rs(v as number)}</span>
          </div>
        ))}
        {touched && (
          <div className={`${css.sumRow} ${css.sumTotal}`}>
            <span>{diff === 0 ? "It matches" : diff < 0 ? "Short by" : "Over by"}</span>
            <span className={diff < 0 ? "num late" : "num"}>{diff === 0 ? <Check size={16} aria-hidden /> : rs(Math.abs(diff))}</span>
          </div>
        )}
      </div>
      {touched && diff !== 0 && (
        <>
          <Note>Before saving, check whether a payment or expense was simply not entered</Note>
          <TextInput label="Why is it different?" value={reason} onChange={setReason} placeholder="Small change given out, not written down" error={error?.fields.reason} />
          <Preview lines={diff < 0 ? [{ account: sys.other_expense, debit: -diff }, { account, credit: -diff }] : [{ account, debit: diff }, { account: sys.other_income, credit: diff }]} />
        </>
      )}
    </Form>
  );
}

// ---------- tax office ----------

function Tax({ preset }: { preset: Preset }) {
  const { today } = useSession();
  const sys = useSystem();
  const accounts = useAccounts();
  const { venue } = useVenue();
  const { post, saving, error } = usePost();
  const [pickedKind, setKind] = useState<"vat" | "tds" | null>(preset.taxKind ?? null);
  const kind = pickedKind ?? (venue?.vat_registered === false ? "tds" : "vat");
  const [typed, setTyped] = useState<number | null>(null);
  const [touched, setTouched] = useState(false);
  const [last, setLast] = useDefaultMoney("out");
  const [money, setMoney] = useState<number | null>(preset.moneyId ?? null);
  const bank = accounts.find((a) => a.system_key === "bank")?.id;
  const from = money ?? bank ?? last;
  const [date, setDate] = useState(today);
  const [reference, setReference] = useState("");
  const bal = (id?: number) => accounts.find((a) => a.id === id)?.balance ?? 0;
  const collected = -bal(sys.vat_output);
  const claim = bal(sys.vat_input);
  const owed = kind === "vat" ? Math.max(0, collected - claim) : -bal(sys.tds);
  const amount = touched ? typed : owed || null;
  const credit = kind === "vat" ? Math.min(claim, Math.max(0, collected - (amount ?? 0))) : 0;
  return (
    <Form
      title="Pay tax office"
      subtitle="VAT you collected, or tax you withheld (TDS)"
      saving={saving}
      error={error}
      needs={[!from && "where it was paid from", !((amount ?? 0) + credit) && "an amount"]}
      label={amount ? `Save ${rs(amount)}` : "Save"}
      submit={() => void post("/tax-payments", { kind, date, accountId: from, amount: amount ?? 0, inputCredit: credit, reference }, `${kind === "vat" ? "VAT" : "TDS"} payment of ${rs(amount ?? 0)} saved`)}
    >
      {venue?.vat_registered && (
        <Choice label="Which tax?" value={kind} onChange={(k) => (setKind(k), setTouched(false))} options={[{ value: "vat", label: "VAT" }, { value: "tds", label: "TDS withheld" }]} />
      )}
      <div className={`${css.box} ${css.roomy}`}>
        {(kind === "vat" ? [["VAT collected from customers", collected], ["VAT paid on bills, to set off", -claim]] : [["Tax withheld and not yet paid", owed]]).map(([l, v]) => (
          <div key={l} className={css.sumRow}>
            <span className="muted">{l}</span>
            <span className="num">{rs(v as number)}</span>
          </div>
        ))}
        {kind === "vat" && (
          <div className={`${css.sumRow} ${css.sumTotal}`}>
            <span>{collected - claim >= 0 ? "To pay so far" : "Carried to next month"}</span>
            <span className="num">{rs(Math.abs(collected - claim))}</span>
          </div>
        )}
      </div>
      <Field label="Amount paid" htmlFor="amount" hint="As on the voucher">
        <AmountInput id="amount" big value={amount} onChange={(v) => (setTyped(v), setTouched(true))} />
      </Field>
      <MoneyPicker label="Paid from" value={from} onChange={(id) => (setLast(id), setMoney(id))} needs={amount ?? 0} />
      <div className={css.pair}>
        <DateInput label="Date" value={date} onChange={setDate} className={css.date} />
        <TextInput label="Voucher no." optional value={reference} onChange={setReference} className={css.rest} />
      </div>
      {amount || credit ? <Preview lines={[{ account: kind === "vat" ? sys.vat_output : sys.tds, debit: (amount ?? 0) + credit }, { account: sys.vat_input, credit }, { account: from, credit: amount ?? 0 }]} /> : null}
    </Form>
  );
}

// ---------- for the accountant ----------

function Journal() {
  const { today } = useSession();
  const { post, saving, error } = usePost();
  type L = { key: number; account: number | null; debit: number | null; credit: number | null };
  const [lines, setLines] = useState<L[]>([0, 1].map((key) => ({ key, account: null, debit: null, credit: null })));
  const [date, setDate] = useState(today);
  const [text, setText] = useState("");
  const accounts = useAccounts();
  const usable = useMemo(() => [...new Set(accounts.map((a) => a.profile))].filter((p) => !["Customer Receivable", "Customer Advance", "Supplier Payable"].includes(p)), [accounts]);
  const d = lines.reduce((a, l) => a + (l.debit ?? 0), 0);
  const c = lines.reduce((a, l) => a + (l.credit ?? 0), 0);
  const edit = (key: number, v: Partial<L>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...v } : l)));
  const used = lines.filter((l) => l.account && (l.debit || l.credit));
  return (
    <Form
      title="Add journal entry"
      subtitle="For anything the other forms do not cover"
      saving={saving}
      error={error}
      needs={[text.trim().length < 4 && "what it is for", used.length < 2 ? "two lines, each with an account and an amount" : d !== c && `debits equal to credits (off by ${rs(Math.abs(d - c))})`]}
      label={d && d === c ? `Post ${rs(d)}` : "Post journal"}
      submit={() => void post("/journals", { date, narration: text, lines: used.map((l) => ({ accountId: l.account, debit: l.debit ?? 0, credit: l.credit ?? 0 })) }, `Journal of ${rs(d)} posted`)}
    >
      <TextInput label="What is it for?" value={text} onChange={setText} placeholder="Owner paid the DJ from personal money" error={error?.fields.narration} autoFocus />
      <DateInput label="Date" value={date} onChange={setDate} />
      <Field label="Lines" hint={d !== c ? `Off by ${rs(Math.abs(d - c))}` : d ? "Balanced" : undefined}>
        <div className="col gap-8">
          {lines.map((l, i) => (
            <div key={l.key} className={`${css.box} ${css.tight}`}>
              <div className="flex items-center gap-4 mb-8">
                <div className="grow">
                  <AccountPicker ariaLabel={`Account ${i + 1}`} placeholder="Account" value={l.account} onChange={(account) => edit(l.key, { account })} profiles={usable} />
                </div>
                {lines.length > 2 && (
                  <IconButton small label="Remove line" onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>
                    <X size={15} />
                  </IconButton>
                )}
              </div>
              <div className="flex gap-8">
                <div className="grow">
                  <AmountInput words={false} placeholder="Debit" ariaLabel={`Debit ${i + 1}`} value={l.debit} onChange={(debit) => edit(l.key, { debit, ...(debit ? { credit: null } : {}) })} />
                </div>
                <div className="grow">
                  <AmountInput words={false} placeholder="Credit" ariaLabel={`Credit ${i + 1}`} value={l.credit} onChange={(credit) => edit(l.key, { credit, ...(credit ? { debit: null } : {}) })} />
                </div>
              </div>
            </div>
          ))}
        </div>
        <Button variant="ghost" size="sm" icon={<Plus size={14} />} onClick={() => setLines([...lines, { key: Math.max(...lines.map((l) => l.key)) + 1, account: null, debit: c > d ? c - d : null, credit: d > c ? d - c : null }])} className={css.add}>
          Add line
        </Button>
      </Field>
    </Form>
  );
}
