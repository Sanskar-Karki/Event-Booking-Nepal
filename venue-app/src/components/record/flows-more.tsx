"use client";

import { useState } from "react";
import { useGet, useSave } from "@/lib/api";
import { formatBS, rs } from "@/lib/format";
import type { Account, EventFull, Period } from "@/lib/types";
import { bsToISO, fiscalYearStart, toBS } from "@/shared/dates";
import { split, taxOn } from "@/shared/money";
import { PROFILE_CATEGORY, type AccountProfile } from "@/shared/types";
import { AmountInput, Choice, DateInput, Field, MoneyPicker, moveRadio, Quick, Switchy, TextInput, useDefaultMoney } from "../fields";
import { Loading, Note } from "../kit";
import { useAccounts, useSession, useVenue } from "../session";
import { Form, Frame, needReason, Preview, usePost } from "./frame";
import { useSystem } from "./flows";
import { usePanel, type Preset } from "./panel";
import css from "./flows-more.module.css";

const full = (p: Preset) => p.event as EventFull;
const who = (p: Preset) => `${full(p).customer_name} · ${full(p).event_type}`;

/** Postings cannot go into a closed month, so offer the first day after it */
function useOpenDate(wanted: string): { date: string; closed: string | null } {
  const { today, can } = useSession();
  const periods = useGet<Period[]>(can("reports.view") ? "/periods" : null, { staleTime: 60_000 }).data;
  const p = periods?.find((x) => wanted >= x.start_date && wanted <= x.end_date);
  if (p?.status !== "closed") return { date: wanted, closed: null };
  const open = periods!.filter((x) => x.status !== "closed").sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
  return { date: open && open.start_date > wanted ? open.start_date : today, closed: p.label };
}

// ---------- after the event, and when it does not happen ----------

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${css.line}${strong ? " strong" : ""}`}>
      <span className={strong ? undefined : "muted"}>{label}</span>
      <span className="num">{value}</span>
    </div>
  );
}

export function CompleteForm({ preset }: { preset: Preset }) {
  const e = full(preset);
  const sys = useSystem();
  const { post, saving, error } = usePost();
  const suggested = useOpenDate(e.event_date);
  const [picked, setDate] = useState<string | null>(null);
  const [billBookNo, setBillBookNo] = useState("");
  const { venue } = useVenue();
  const date = picked ?? suggested.date;
  const used = Math.min(e.advances, e.total);
  const [hall, catering, service] = split(e.taxable, [e.hall_amount, e.catering_amount, e.service_amount]);
  return (
    <Form title="Mark completed" subtitle={who(preset)} saving={saving} error={error} label={`Complete and record ${rs(e.taxable)} income`} submit={() => void post(`/events/${e.id}/complete`, { date, billBookNo }, `${e.customer_name}'s event is completed`, undefined, false)}>
      <Note>Do this once the event has happened. The whole amount becomes income now, whether or not everything is paid.</Note>
      {suggested.closed ? (
        <>
          <Note bad>{suggested.closed} is already closed, so the income will be dated {formatBS(date)}.</Note>
          <DateInput label="Income date" value={date} onChange={setDate} />
        </>
      ) : (
        <div className="text-sm muted">Income will be dated {formatBS(date)}, the day of the event</div>
      )}
      {venue?.vat_registered && <TextInput label="VAT bill no." optional value={billBookNo} onChange={setBillBookNo} placeholder="4431" help="From your own bill book or billing software, for the VAT sales register. Leave it empty to use the one on the latest receipt." error={error?.fields.billBookNo} />}
      <Preview
        lines={[{ account: sys.advances, debit: used }, { account: sys.receivable, debit: e.total - used }, { account: sys.income_hall, credit: hall }, { account: sys.income_catering, credit: catering }, { account: sys.income_service, credit: service }, { account: sys.vat_output, credit: e.vat_amount }]}
        note={e.total - used > 0 ? `${e.customer_name} will still owe ${rs(e.total - used)}` : "Everything is already paid"}
      />
    </Form>
  );
}

export function UndoForm({ preset }: { preset: Preset }) {
  const e = full(preset);
  const { post, saving, error } = usePost();
  const [reason, setReason] = useState("");
  return (
    <Form title="Undo completion" subtitle={who(preset)} saving={saving} error={error} label="Undo completion" needs={[needReason(reason)]} submit={() => void post(`/events/${e.id}/undo-completion`, { reason }, "Completion undone", undefined, false)}>
      <Note>All income and VAT from this event is taken back, and what the customer paid is held as an advance again. Nothing is deleted: a correcting entry is added today.</Note>
      <TextInput label="Why?" value={reason} onChange={setReason} autoFocus placeholder="Marked the wrong event" error={error?.fields.reason} />
    </Form>
  );
}

export function ChargeForm({ preset }: { preset: Preset }) {
  const e = full(preset);
  const { today } = useSession();
  const { vatRate } = useVenue();
  const sys = useSystem();
  const { post, saving, error } = usePost();
  const [part, setPart] = useState<"catering" | "hall" | "service">("catering");
  const [text, setText] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  const vat = vatRate ? taxOn(amount ?? 0, vatRate.rate_bp) : 0;
  const total = (amount ?? 0) + vat;
  const held = Math.min(e.advances, total);
  return (
    <Form title="Add extra charge" subtitle={who(preset)} saving={saving} error={error} needs={[text.trim().length < 3 && "what it is for", !amount && "an amount"]} label={amount ? `Charge ${rs(total)}` : "Add charge"} submit={() => void post(`/events/${e.id}/charges`, { part, amount, description: text, date }, `${rs(total)} added to ${e.customer_name}'s bill`, undefined, false)}>
      <TextInput label="What for?" value={text} onChange={setText} autoFocus placeholder="20 extra plates" error={error?.fields.description} />
      <Choice label="Part of" value={part} onChange={setPart} options={[{ value: "catering", label: "Food" }, { value: "hall", label: "Hall" }, { value: "service", label: "Services" }]} />
      <Field label={vatRate ? "Amount before VAT" : "Amount"} htmlFor="amount" hint={vatRate && amount ? `${rs(total)} with VAT` : undefined}>
        <AmountInput id="amount" big value={amount} onChange={setAmount} />
      </Field>
      <DateInput label="Date" value={date} onChange={setDate} error={error?.fields.date} />
      {amount ? <Preview lines={[{ account: sys.advances, debit: held }, { account: sys.receivable, debit: total - held }, { account: sys[`income_${part}`], credit: amount }, { account: sys.vat_output, credit: vat }]} /> : null}
    </Form>
  );
}

export function CreditForm({ preset }: { preset: Preset }) {
  const e = full(preset);
  const { today } = useSession();
  const sys = useSystem();
  const { post, saving, error } = usePost();
  const [amount, setAmount] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(today);
  const [pay, setPay] = useState(true);
  const [from, setFrom] = useDefaultMoney("out");
  const a = amount ?? 0;
  const offDue = Math.min(e.receivable, a);
  const extra = a - offDue;
  const vat = e.vat_amount && e.total ? Math.round((a * e.vat_amount) / e.total) : 0;
  return (
    <Form title="Reduce the bill" subtitle={`${who(preset)} · credit note`} saving={saving} error={error} needs={[!amount && "an amount", needReason(reason)]} label={amount ? `Give credit of ${rs(amount)}` : "Give credit note"} submit={() => void post(`/events/${e.id}/credit-notes`, { amount, date, reason, ...(extra > 0 && pay ? { refundFrom: from } : {}) }, `Credit note of ${rs(a)} given to ${e.customer_name}`, undefined, false)}>
      <Note>For a complaint or a discount agreed after the event. Income{e.vat_amount ? " and VAT" : ""} go down; the original stays in the history.</Note>
      <Field label={e.vat_amount ? "Amount, with VAT" : "Amount"} htmlFor="amount" error={error?.fields.amount}>
        <AmountInput id="amount" big autoFocus value={amount} onChange={setAmount} />
      </Field>
      <TextInput label="Reason" value={reason} onChange={setReason} placeholder="Air conditioning failed for an hour" error={error?.fields.reason} />
      <DateInput label="Date" value={date} onChange={setDate} />
      {extra > 0 && (
        <>
          <Switchy on={pay} onChange={setPay} label={`Pay ${rs(extra)} back now`} hint={offDue ? `The other ${rs(offDue)} comes off what they still owe` : "They have already paid, so this is money to return"} />
          {pay && <MoneyPicker label="Pay back from" value={from} onChange={setFrom} needs={extra} />}
        </>
      )}
      {amount ? <Preview lines={[{ account: sys.income_reversal, debit: a - vat }, { account: sys.vat_output, debit: vat }, { account: sys.receivable, credit: offDue }, pay && extra ? { account: from, credit: extra } : { account: sys.advances, credit: extra }]} /> : null}
    </Form>
  );
}

export function RefundForm({ preset }: { preset: Preset }) {
  const e = full(preset);
  const { today } = useSession();
  const sys = useSystem();
  const { post, saving, error } = usePost();
  const [amount, setAmount] = useState<number | null>(e.advances);
  const [reason, setReason] = useState(e.status === "cancelled" ? "Booking cancelled" : "");
  const [from, setFrom] = useDefaultMoney("out");
  const [date, setDate] = useState(today);
  return (
    <Form title="Refund" subtitle={who(preset)} saving={saving} error={error} needs={[!amount && "an amount", !!amount && amount > e.advances && `an amount up to ${rs(e.advances)}`, !from && "where it is paid from", needReason(reason)]} label={amount ? `Refund ${rs(amount)}` : "Refund"} submit={() => void post(`/events/${e.id}/refunds`, { amount, accountId: from, date, reason }, `${rs(amount!)} refunded to ${e.customer_name}`)}>
      <Field label="Amount" htmlFor="amount" hint={`We hold ${rs(e.advances)}`} error={amount && amount > e.advances ? "That is more than we hold for this customer" : undefined}>
        <AmountInput id="amount" big autoFocus value={amount} onChange={setAmount} />
        <Quick options={[100, 75, 50].map((p) => ({ label: p === 100 ? `All, ${rs(e.advances)}` : `${p}%`, run: () => setAmount(Math.round((e.advances * p) / 100)), on: amount === Math.round((e.advances * p) / 100) }))} />
      </Field>
      <MoneyPicker label="Pay back from" value={from} onChange={setFrom} needs={amount ?? 0} />
      <TextInput label="Reason" value={reason} onChange={setReason} error={error?.fields.reason} />
      <DateInput label="Date" value={date} onChange={setDate} />
      {amount ? <Preview lines={[{ account: sys.advances, debit: amount }, { account: from, credit: amount }]} note={amount < e.advances ? `${rs(e.advances - amount)} stays with us for now` : undefined} /> : null}
    </Form>
  );
}

export function CancelForm({ preset }: { preset: Preset }) {
  const e = full(preset);
  const { can } = useSession();
  // with money held, the desk settles it in the same step: give back what the terms say, keep the rest
  if (e.advances > 0 && can("refunds")) return <CancelSettle preset={preset} />;
  return <CancelOnly preset={preset} />;
}

function CancelSettle({ preset }: { preset: Preset }) {
  const e = full(preset);
  const panel = usePanel();
  const sys = useSystem();
  const { today } = useSession();
  const { save, saving, error } = useSave();
  const [reason, setReason] = useState("");
  const [refund, setRefund] = useState<number | null>(0);
  const [from, setFrom] = useDefaultMoney("out");
  const [keepRest, setKeepRest] = useState(true);
  const [date, setDate] = useState(today);
  const back = refund ?? 0;
  const rest = e.advances - back;
  const tooMuch = back > e.advances;
  const half = Math.round(e.advances / 2 / 100) * 100;
  return (
    <Form
      title="Cancel booking"
      subtitle={who(preset)}
      saving={saving}
      error={error}
      danger
      needs={[needReason(reason), tooMuch && `a refund up to ${rs(e.advances)}`, back > 0 && !from && "where it is paid from"]}
      label={back > 0 ? `Cancel and refund ${rs(back)}` : "Cancel booking"}
      submit={async () => {
        if (!(await save("POST", `/events/${e.id}/cancel-settle`, { reason, date, refund: back, accountId: back > 0 ? from : undefined, keepRest }))) return;
        panel.done(back > 0 ? `Cancelled. ${rs(back)} refunded${rest > 0 && keepRest ? `, ${rs(rest)} kept` : ""}` : rest > 0 && keepRest ? `Cancelled. ${rs(rest)} kept as a cancellation fee` : "Booking cancelled");
      }}
    >
      <TextInput label="Why?" value={reason} onChange={setReason} autoFocus placeholder="Family changed the date" error={error?.fields.reason} />
      <Field label="Give back to the family" htmlFor="refund" hint={`We hold ${rs(e.advances)}`} help="Your booking terms decide how much goes back" error={tooMuch ? "That is more than we hold for this customer" : error?.fields.refund}>
        <AmountInput id="refund" value={refund} onChange={setRefund} />
        <Quick options={[{ label: "Nothing", run: () => setRefund(0), on: back === 0 }, { label: `Half, ${rs(half)}`, run: () => setRefund(half), on: back === half }, { label: `All, ${rs(e.advances)}`, run: () => setRefund(e.advances), on: back === e.advances }]} />
      </Field>
      {back > 0 && <MoneyPicker label="Pay back from" value={from} onChange={setFrom} needs={back} error={error?.fields.accountId} />}
      {rest > 0 && !tooMuch && (
        <Switchy on={keepRest} onChange={setKeepRest} label={`Keep ${back > 0 ? "the other " : ""}${rs(rest)} as a cancellation fee`} hint={keepRest ? "It becomes cancellation income on this date" : "It stays held for the family, for example if they move to another date"} />
      )}
      <DateInput label="Date" value={date} onChange={setDate} />
      {!tooMuch && (back > 0 || (rest > 0 && keepRest)) ? (
        <Preview
          lines={[
            { account: sys.advances, debit: back + (keepRest ? rest : 0) },
            ...(back > 0 && from ? [{ account: from, credit: back }] : []),
            ...(keepRest && rest > 0 ? [{ account: sys.cancellation, credit: rest }] : []),
          ]}
        />
      ) : null}
    </Form>
  );
}

function CancelOnly({ preset }: { preset: Preset }) {
  const e = full(preset);
  const panel = usePanel();
  const { can } = useSession();
  const { save, saving, error } = useSave();
  const [reason, setReason] = useState("");
  return (
    <Form title="Cancel booking" subtitle={who(preset)} saving={saving} error={error} needs={[needReason(reason)]} label="Cancel booking" danger submit={async () => {
      if (!(await save("POST", `/events/${e.id}/cancel`, { reason }))) return;
      panel.done("Booking cancelled");
      if (e.advances > 0 && can("refunds")) panel.record("refund", { event: { ...e, status: "cancelled" } });
    }}>
      <TextInput label="Why?" value={reason} onChange={setReason} autoFocus placeholder="Family changed the date" error={error?.fields.reason} />
      {e.advances > 0 && <Note>We hold {rs(e.advances)} from this customer. Next you can refund it, keep it, or split it.</Note>}
    </Form>
  );
}

export function ReinstateForm({ preset }: { preset: Preset }) {
  const e = full(preset);
  const kept = e.received - e.advances;
  const panel = usePanel();
  const { save, saving, error } = useSave();
  const [reason, setReason] = useState("");
  return (
    <Form title="Bring back" subtitle={who(preset)} saving={saving} error={error} needs={[needReason(reason)]} label="Bring back" submit={async () => (await save("POST", `/events/${e.id}/reinstate`, { reason })) && panel.done("The booking is confirmed again")}>
      <TextInput label="Why?" value={reason} onChange={setReason} autoFocus placeholder="Customer confirmed again" error={error?.fields.reason} />
      {kept > 0 && <Note>{rs(kept)} you kept from the advance counts as paid by the customer again</Note>}
    </Form>
  );
}

function AmountReason({ preset, title, note, max, hint, verb, path, text, lines, placeholder }: { preset: Preset; title: string; note: string; max: number; hint: string; verb: string; path: string; text: (a: string) => string; lines: (a: number) => { account: number; debit?: number; credit?: number }[]; placeholder: string }) {
  const e = full(preset);
  const { today } = useSession();
  const { post, saving, error } = usePost();
  const [amount, setAmount] = useState<number | null>(max);
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(today);
  return (
    <Form title={title} subtitle={who(preset)} saving={saving} error={error} needs={[!amount && "an amount", !!amount && amount > max && `an amount up to ${rs(max)}`, needReason(reason)]} label={amount ? `${verb} ${rs(amount)}` : verb} submit={() => void post(`/events/${e.id}/${path}`, { amount, date, reason }, text(rs(amount!)))}>
      <Note>{note}</Note>
      <Field label="Amount" htmlFor="amount" hint={hint} error={amount && amount > max ? "That is too much" : undefined}>
        <AmountInput id="amount" big value={amount} onChange={setAmount} />
      </Field>
      <TextInput label="Reason" value={reason} onChange={setReason} autoFocus placeholder={placeholder} error={error?.fields.reason} />
      <DateInput label="Date" value={date} onChange={setDate} />
      {amount ? <Preview lines={lines(amount)} /> : null}
    </Form>
  );
}
export function KeepForm({ preset }: { preset: Preset }) {
  const e = full(preset);
  const sys = useSystem();
  return <AmountReason preset={preset} title="Keep the advance" note="When your booking terms say part of the advance is not returned. It becomes income today." max={e.advances} hint={`We hold ${rs(e.advances)}`} verb="Keep" path="keep-advance" text={(a) => `${a} kept as cancellation income`} placeholder="Cancelled within 7 days, as per terms" lines={(a) => [{ account: sys.advances, debit: a }, { account: sys.cancellation, credit: a }]} />;
}
export function WriteOffForm({ preset }: { preset: Preset }) {
  const e = full(preset);
  const sys = useSystem();
  return <AmountReason preset={preset} title="Write off what is due" note="Only when the customer will never pay. It is recorded as a loss." max={e.receivable} hint={`They owe ${rs(e.receivable)}`} verb="Write off" path="write-off" text={(a) => `${a} written off`} placeholder="Phone switched off since Bhadra" lines={(a) => [{ account: sys.bad_debts, debit: a }, { account: sys.receivable, credit: a }]} />;
}

// ---------- suppliers and accounts ----------

export function SupplierForm({ preset }: { preset: Preset }) {
  const s = preset.supplier && "phone" in preset.supplier ? preset.supplier : null;
  const panel = usePanel();
  const { save, saving, error } = useSave();
  const [v, set] = useState({ name: s?.name ?? "", phone: s?.phone ?? "", pan: s?.pan ?? "", address: s?.address ?? "" });
  return (
    <Form title={s ? "Edit supplier" : "Add supplier"} saving={saving} error={error} needs={[v.name.trim().length < 2 && "the name"]} label="Save supplier" submit={async () => {
      const r = await save<{ id: number }>(s ? "PUT" : "POST", s ? `/suppliers/${s.id}` : "/suppliers", v);
      if (r) panel.done(`${v.name.trim()} saved`, null, false, s ? undefined : `/suppliers/${r.id}`);
    }}>
      <TextInput label="Name" value={v.name} onChange={(name) => set({ ...v, name })} autoFocus error={error?.fields.name} />
      <TextInput label="Phone" optional type="tel" value={v.phone} onChange={(phone) => set({ ...v, phone })} error={error?.fields.phone} />
      <TextInput label="PAN or VAT number" optional value={v.pan} onChange={(pan) => set({ ...v, pan })} placeholder="Needed on VAT bills" error={error?.fields.pan} />
      <TextInput label="Address" optional value={v.address} onChange={(address) => set({ ...v, address })} error={error?.fields.address} />
    </Form>
  );
}

const KIND_HELP: { profile: AccountProfile; label: string; hint: string }[] = [
  { profile: "Cash", label: "Cash box", hint: "A place where you keep notes and coins" },
  { profile: "Bank / Wallet", label: "Bank account or wallet", hint: "NIC Asia, eSewa, Khalti, IME Pay" },
  { profile: "Operating Expense", label: "Running cost", hint: "Paid to keep the venue open" },
  { profile: "Credit Purchase Expense", label: "Food, drinks or fuel", hint: "Bought for events" },
  { profile: "Other Expense", label: "Other expense", hint: "Anything unusual" },
  { profile: "Event Income", label: "Event income", hint: "Earned from events" },
  { profile: "Other Income", label: "Other income", hint: "Interest, scrap, rent you receive" },
  { profile: "Other Asset", label: "Something that lasts for years", hint: "Furniture, vehicle, generator" },
  { profile: "Other Liability", label: "Loan or money you owe", hint: "Bank loan, family loan" },
  { profile: "Owner's Equity", label: "Owner's money", hint: "Put in or taken out by the owner" },
];
const FIRST_DIGIT = { Asset: "1", Liability: "2", Income: "4", Expense: "5" } as const;

export function AccountForm({ preset }: { preset: Preset }) {
  const a = preset.account ?? null;
  const panel = usePanel();
  const accounts = useAccounts();
  const { save, saving, error } = useSave();
  const [name, setName] = useState(a?.name ?? "");
  const [profile, setProfile] = useState<AccountProfile>(a?.profile ?? "Operating Expense");
  const [typedCode, setCode] = useState(a?.code ?? "");
  const [description, setDescription] = useState(a?.description ?? "");
  const [active, setActive] = useState(a?.status !== "inactive");
  // the next free number beside accounts of the same kind
  const near = accounts.filter((x) => x.profile === profile).map((x) => Number(x.code)).filter(Boolean);
  const taken = new Set(accounts.map((x) => x.code));
  let next = near.length ? Math.max(...near) + 1 : Number(`${FIRST_DIGIT[PROFILE_CATEGORY[profile]]}901`);
  while (taken.has(String(next))) next++;
  const code = typedCode || String(next);
  const fixed = !!a && (!!a.system_key || a.lines > 0);
  return (
    <Form title={a ? "Edit account" : "Add account"} saving={saving} error={error} needs={[name.trim().length < 2 && "a name"]} label="Save account" submit={async () => (await save(a ? "PUT" : "POST", a ? `/accounts/${a.id}` : "/accounts", { name, profile, code, description, ...(a ? { status: active ? "active" : "inactive" } : {}) })) && panel.done(`${name.trim()} saved`)}>
      <TextInput label="Name" value={name} onChange={setName} autoFocus placeholder="Garden maintenance" error={error?.fields.name} />
      {fixed ? (
        <Note>{a.system_key ? "This account is used by automatic postings, so its kind stays the same. You can rename it." : "This account already has transactions, so its kind stays the same"}</Note>
      ) : (
        <Field label="What kind is it?">
          <div role="radiogroup" aria-label="What kind is it?" className={css.kinds} onKeyDown={moveRadio}>
            {KIND_HELP.map((k) => (
              <button key={k.profile} type="button" role="radio" aria-checked={profile === k.profile} tabIndex={profile === k.profile ? 0 : -1} onClick={() => setProfile(k.profile)} className={css.kind}>
                <span className="text-xs strong">{k.label}</span>
                <span className={css.kindHint}>{k.hint}</span>
              </button>
            ))}
          </div>
        </Field>
      )}
      <div className={css.codeLine}>
        <TextInput label="Code" value={code} onChange={setCode} className={css.code} error={error?.fields.code} />
        <TextInput label="Description" optional value={description} onChange={setDescription} className="grow" error={error?.fields.description} />
      </div>
      {a && !a.system_key && <Switchy on={active} onChange={setActive} label="In use" hint="Turn off to hide it from forms. Its history stays." />}
    </Form>
  );
}

const OPEN_PROFILES: AccountProfile[] = ["Cash", "Bank / Wallet", "Inventory / Purchases", "Tax Receivable", "Other Asset", "Tax Payable", "Other Liability"];
export function OpeningForm() {
  const accounts = useAccounts();
  const { today } = useSession();
  const { venue } = useVenue();
  const panel = usePanel();
  const months = useGet<Period[]>("/periods").data;
  const { save, saving, error } = useSave();
  const [edits, setEdits] = useState<Record<number, number | null>>({});
  const [picked, setDay] = useState<string | null>(null);
  const list = accounts.filter((a) => a.status === "active" && OPEN_PROFILES.includes(a.profile) && (venue?.vat_registered || a.opening || !["vat_input", "vat_output"].includes(a.system_key ?? "")));
  const normal = (a: Account) => (a.category === "Asset" ? a.opening : -a.opening);
  const value = (a: Account) => (a.id in edits ? (edits[a.id] ?? 0) : normal(a));
  const net = list.reduce((s, a) => s + (a.category === "Asset" ? value(a) : -value(a)), 0);
  const groups: [string, Account[]][] = [["What the venue had", list.filter((a) => a.category === "Asset")], ["What the venue owed", list.filter((a) => a.category === "Liability")]];
  const title = "Opening balances";
  const day = picked ?? venue?.books_open_date;
  const subtitle = day ? `What you had and owed on ${formatBS(day)}, the day these books start` : undefined;
  if (!venue || !months) return <Frame title={title} subtitle={subtitle}><Loading rows={6} /></Frame>;
  const first = months.find((m) => venue.books_open_date >= m.start_date && venue.books_open_date <= m.end_date);
  if (first?.status === "closed")
    return (
      <Frame title={title} subtitle={subtitle}>
        <div className="col gap-16">
          <Note>{first.label} is closed, so these can no longer change. A correction today goes in as a journal entry.</Note>
          {groups.map(([name, rows]) => [name, rows.filter((a) => normal(a))] as const).filter(([, rows]) => rows.length > 0).map(([name, rows]) => (
            <section key={name}>
              <h3 className="text-xs strong mb-4">{name}</h3>
              <div className="text-sm">{rows.map((a) => <Line key={a.id} label={a.name} value={rs(normal(a))} />)}</div>
            </section>
          ))}
          <div className={`text-sm ${css.sum}`}><Line strong label="Owner's capital (the difference)" value={rs(net)} /></div>
        </div>
      </Frame>
    );
  const moved = day !== venue.books_open_date;
  const filled = Object.entries(edits);
  const submit = async () => {
    if (moved && !(await save("PUT", "/books-open", { date: day }))) return;
    if (filled.length && !(await save("POST", "/opening-balances", { balances: filled.map(([id, v]) => ({ accountId: Number(id), amount: v ?? 0 })) }))) return;
    panel.done(filled.length ? "Opening balances saved" : `The books start on ${formatBS(day!)}`);
  };
  // most venues start with this month or with the fiscal year
  const now = toBS(today);
  const starts = [{ label: "This month", day: bsToISO(now.year, now.month, 1) }, { label: "This fiscal year", day: bsToISO(fiscalYearStart(today), 4, 1) }];
  return (
    <Form title={title} subtitle={subtitle} saving={saving} error={error} needs={[!filled.length && !moved && "at least one balance"]} label="Save opening balances" submit={submit}>
      {!venue.books_started && (
        <div>
          <DateInput label="First day of the books" value={day!} onChange={setDay} min={bsToISO(now.year - 3, 4, 1)} quick="none" error={error?.fields.date} />
          <Quick options={starts.map((s) => ({ label: s.label, on: s.day === day, run: () => setDay(s.day) }))} />
          <p className="field-help">Everything from this day on is entered here. The day can change until something is saved in the books.</p>
        </div>
      )}
      {groups.map(([title, rows]) => (
        <Field key={title} label={title}>
          <div className="col gap-6">
            {rows.map((a) => (
              <div key={a.id} className="flex items-center gap-12">
                <div className="grow text-sm">{a.name}</div>
                <div className={css.openAmount}>
                  <AmountInput words={false} ariaLabel={a.name} value={a.id in edits ? edits[a.id] : normal(a) || null} onChange={(v) => setEdits({ ...edits, [a.id]: v })} />
                </div>
              </div>
            ))}
          </div>
        </Field>
      ))}
      <div className={`text-sm ${css.sum}`}>
        <Line strong label="Owner's capital (the difference)" value={rs(net)} />
      </div>
      <Note>Enter unpaid supplier bills and customer advances one by one instead, so each can be settled later. Changes can be made until the first month is closed.</Note>
    </Form>
  );
}
