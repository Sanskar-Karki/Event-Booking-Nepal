"use client";

import { Ellipsis, ReceiptText, X } from "lucide-react";
import { useState } from "react";
import { AmountInput, Choice, DateInput, Field, Quick, Switchy, TextInput, useRefused } from "@/components/fields";
import { Dot, EmptyState, Fact, Failed, InitialsAvatar, Loading, Note, PageTitle, Row, Section, Two } from "@/components/kit";
import { toast } from "@/components/Toaster";
import { Refused } from "@/components/venues";
import { useGet, useSave } from "@/lib/api";
import { formatAD, formatBS, rs, stamp } from "@/lib/format";
import type { ServiceDetail, ServiceVenue } from "@/lib/types";
import { ago, bsMonthDays, bsToISO, daysBetween, inDays, toBS } from "@/shared/dates";
import { Button, IconButton } from "@/ui/button";
import { Dialog, Menu, MenuItem } from "@/ui/overlay";
import { planState } from "./plan";
import { dayOf, planOf, Secret } from "./platform";
import css from "./platform.module.css";

type Person = ServiceDetail["people"][number];
type Ask = { what: "pay" } | { what: "plan" } | { what: "pause" } | { what: "password"; who: Person } | { what: "unpay"; id: number; text: string };

/** One venue as the team sees it: its plan, who works there and how much it is used. Never what is in its books. */
export function VenueView({ id }: { id: string }) {
  const { data, error, refetch } = useGet<ServiceDetail>(`/service/venues/${id}`, { keep: false });
  const [ask, setAsk] = useState<Ask | null>(null);
  const [more, setMore] = useState<HTMLElement | null>(null);
  const { save, saving } = useSave();
  if (error && !data) return <Failed title="Venue" error={error} retry={() => void refetch()} back={{ href: "/platform", label: "All venues" }} />;
  if (!data) return <Loading title rows={6} />;
  const { today, venue: v, people, payments, history } = data;
  const close = () => setAsk(null);
  const seen = (at: string | null) => (at ? `last here ${ago(daysBetween(dayOf(at), today))}` : "has not signed in yet");
  const start = async () => {
    setMore(null);
    if (await save("POST", `/service/venues/${v.id}/pause`, { paused: false, reason: "" })) toast(`${v.name} can make new entries again`);
  };
  return (
    <>
      <PageTitle
        back={{ href: "/platform", label: "All venues" }}
        title={v.name}
        adornment={<Dot {...planState(planOf(v))} />}
        subtitle={[v.city, `opened ${formatBS(dayOf(v.created_at))}`].filter(Boolean).join(" · ")}
        action={
          <>
            <Button onClick={() => setAsk({ what: "plan" })}>Change plan</Button>
            <Button variant="primary" onClick={() => setAsk({ what: "pay" })}>Record payment</Button>
            <IconButton label="More" aria-haspopup="menu" aria-expanded={!!more} onClick={(e) => setMore(e.currentTarget)}><Ellipsis size={18} /></IconButton>
          </>
        }
      />
      <div className={css.two}>
        <div className={css.stack}>
          <Section title="Plan">
            <div className={css.facts}>
              <Fact label="Now"><Dot {...planState(planOf(v))} /></Fact>
              <Fact label="Last day">{v.plan_until ? <>{formatBS(v.plan_until)}<span className="muted">, {v.plan_until >= today ? inDays(daysBetween(today, v.plan_until)) : ago(daysBetween(v.plan_until, today))}</span><div className="caption">{formatAD(v.plan_until)}</div></> : "No end"}</Fact>
              {v.paused_at && <Fact label="Paused since">{formatBS(dayOf(v.paused_at))}</Fact>}
            </div>
          </Section>
          <Section title="Payments" count={payments.length || undefined}>
            {payments.map((p) => (
              <Row key={p.id} className={css.whole}>
                <Two top={formatBS(p.paid_on)} bottom={[`until ${formatBS(p.covers_until)}`, p.note, p.created_by_name].filter(Boolean).join(" · ")} />
                <span className="num">{rs(p.amount)}</span>
                <IconButton small label={`Remove the payment of ${formatBS(p.paid_on)}`} onClick={() => setAsk({ what: "unpay", id: p.id, text: `${rs(p.amount)} on ${formatBS(p.paid_on)}` })}><X size={15} /></IconButton>
              </Row>
            ))}
            {!payments.length && <EmptyState icon={ReceiptText} title="Nothing paid yet" />}
          </Section>
          <Section title="What we changed">
            {history.map((h) => (
              <Row key={h.id} className={css.whole}>
                <Two top={h.action} bottom={<>{h.summary}<div className="caption">{h.user_name}, {stamp(h.at)}</div></>} />
              </Row>
            ))}
            {!history.length && <Row><p className="text-sm muted">Nothing so far. Every change made here is written down, and the owner sees it too.</p></Row>}
          </Section>
        </div>
        <div className={css.stack}>
          <Section title="Use">
            <div className={css.facts}>
              <Fact label="Bookings">{v.bookings.toLocaleString("en-IN")}</Fact>
              <Fact label="Transactions">{v.entries.toLocaleString("en-IN")}</Fact>
              <Fact label="Last change">{v.last_entry ? ago(daysBetween(dayOf(v.last_entry), today)) : "None yet"}</Fact>
              {v.phone && <Fact label="Phone of the venue">{v.phone}</Fact>}
            </div>
          </Section>
          <Section title="People" count={people.length}>
            {people.map((p) => (
              <Row key={p.id} className={css.whole}>
                <InitialsAvatar name={p.name} />
                <Two top={p.name} bottom={`${p.role} · ${p.phone} · ${seen(p.last_seen)}`} />
                {p.role === "Owner" && <Button variant="ghost" size="sm" onClick={() => setAsk({ what: "password", who: p })}>New password</Button>}
              </Row>
            ))}
          </Section>
        </div>
      </div>
      <Menu anchor={more} open={!!more} onClose={() => setMore(null)} place="bottom-end" label="More">
        {v.paused_at ? <MenuItem onClick={() => void start()}>Start again</MenuItem> : <MenuItem onClick={() => (setMore(null), setAsk({ what: "pause" }))}>Pause this venue</MenuItem>}
      </Menu>
      {ask?.what === "pay" && <Pay v={v} today={today} onClose={close} />}
      {ask?.what === "plan" && <ChangePlan v={v} today={today} onClose={close} />}
      {ask?.what === "pause" && <Pause v={v} onClose={close} />}
      {ask?.what === "password" && <NewPassword v={v} who={ask.who} onClose={close} />}
      {ask?.what === "unpay" && (
        <Sure
          title="Remove this payment?"
          text={`${ask.text}, entered by mistake. The last day of the plan stays as it is; change it if it was wrong too.`}
          label="Remove payment"
          busy={saving}
          onClose={close}
          run={async () => {
            if (await save("DELETE", `/service/payments/${ask.id}`)) (toast("Payment removed"), close());
          }}
        />
      )}
    </>
  );
}

/** The same Nepali day some months later: 31 Ashadh and one month is the last day of Shrawan when that is shorter */
const monthsOn = (iso: string, n: number) => {
  const d = toBS(iso);
  const at = d.year * 12 + d.month - 1 + n;
  const [y, m] = [Math.floor(at / 12), (at % 12) + 1];
  return bsToISO(y, m, Math.min(d.day, bsMonthDays(y, m)));
};
const LENGTHS = [{ label: "1 month", n: 1 }, { label: "3 months", n: 3 }, { label: "6 months", n: 6 }, { label: "1 year", n: 12 }];

/** The last day, with the usual lengths counted from today or from the day the plan ends anyway */
function LastDay({ label, v, today, value, onChange, error }: { label: string; v: ServiceVenue; today: string; value: string; onChange: (d: string) => void; error?: string }) {
  const from = v.plan_until && v.plan_until > today ? v.plan_until : today;
  return (
    <div className={css.lengths}>
      <DateInput label={label} value={value} onChange={onChange} min={today} max={null} quick="none" error={error} />
      <Quick options={LENGTHS.map((l) => ({ label: l.label, on: value === monthsOn(from, l.n), run: () => onChange(monthsOn(from, l.n)) }))} />
      <p className="field-help">{from === today ? "Counted from today" : `Counted from ${formatBS(from)}, when it would end now`}</p>
    </div>
  );
}

function Pay({ v, today, onClose }: { v: ServiceVenue; today: string; onClose: () => void }) {
  const { save, saving, error } = useSave();
  const [asked, setAsked] = useState(0);
  const form = useRefused(error, asked);
  const [paidOn, setPaidOn] = useState(today);
  const [amount, setAmount] = useState<number | null>(null);
  const [until, setUntil] = useState("");
  const [note, setNote] = useState("");
  return (
    <Dialog open onClose={onClose} busy={saving} labelledBy="pay-title">
      <form
        ref={form}
        noValidate
        className="dialog-body"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!amount || !until) return setAsked(asked + 1);
          if (await save("POST", `/service/venues/${v.id}/payments`, { paidOn, amount, until, note })) (toast(`${rs(amount)} from ${v.name}`, { detail: `Paid until ${formatBS(until)}` }), onClose());
        }}
      >
        <h2 id="pay-title" className="h3">Record payment</h2>
        <Field label="Amount" htmlFor="plan-amount" error={asked && !amount ? "Enter the amount" : error?.fields.amount}>
          <AmountInput id="plan-amount" value={amount} onChange={setAmount} autoFocus error={!!(asked && !amount)} />
        </Field>
        <DateInput label="Paid on" value={paidOn} onChange={setPaidOn} min={monthsOn(today, -12)} max={today} error={error?.fields.paidOn} />
        <LastDay label="Pays for the time until" v={v} today={today} value={until} onChange={setUntil} error={asked && !until ? "Choose the last day" : error?.fields.until} />
        <TextInput label="Note" optional value={note} onChange={setNote} help="The owner sees it: how it was paid, or the number of the bill" />
        <Refused error={error} />
        <div className="dialog-actions">
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>{saving ? "Saving…" : "Record payment"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function ChangePlan({ v, today, onClose }: { v: ServiceVenue; today: string; onClose: () => void }) {
  const { save, saving, error } = useSave();
  const [asked, setAsked] = useState(0);
  const form = useRefused(error, asked);
  const [kind, setKind] = useState(v.plan);
  const [until, setUntil] = useState(v.plan_until ?? "");
  const [forever, setForever] = useState(!v.plan_until);
  const endless = kind === "paid" && forever;
  return (
    <Dialog open onClose={onClose} busy={saving} labelledBy="plan-title">
      <form
        ref={form}
        noValidate
        className="dialog-body"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!endless && !until) return setAsked(asked + 1);
          if (await save("PUT", `/service/venues/${v.id}/plan`, { kind, until: endless ? null : until })) (toast("Plan changed", { detail: endless ? "Without an end" : `Until ${formatBS(until)}` }), onClose());
        }}
      >
        <div>
          <h2 id="plan-title" className="h3">Change plan</h2>
          <p className="text-sm muted mt-4">Without a payment. When money came in, use “Record payment” instead.</p>
        </div>
        <Choice label="Plan" quiet value={kind} onChange={setKind} options={[{ value: "trial", label: "Trial" }, { value: "paid", label: "Paid" }]} />
        {kind === "paid" && <Switchy on={forever} onChange={setForever} label="Without an end" hint="Runs until somebody changes it here" />}
        {!endless && <LastDay label="Last day" v={v} today={today} value={until} onChange={setUntil} error={asked && !until ? "Choose the last day" : error?.fields.until} />}
        <Refused error={error} />
        <div className="dialog-actions">
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>{saving ? "Saving…" : "Save plan"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function Pause({ v, onClose }: { v: ServiceVenue; onClose: () => void }) {
  const { save, saving, error } = useSave();
  const [reason, setReason] = useState("");
  return (
    <Dialog open onClose={onClose} busy={saving} labelledBy="pause-title">
      <form
        noValidate
        className="dialog-body"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await save("POST", `/service/venues/${v.id}/pause`, { paused: true, reason })) (toast(`${v.name} is paused`), onClose());
        }}
      >
        <div>
          <h2 id="pause-title" className="h3">Pause {v.name}?</h2>
          <p className="text-sm muted mt-4">Nothing new can be saved there until you start it again. Everybody can still sign in, read, print and download.</p>
        </div>
        <TextInput label="Reason" optional value={reason} onChange={setReason} autoFocus help="The owner sees it" />
        <Refused error={error} />
        <div className="dialog-actions">
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>{saving ? "Pausing…" : "Pause venue"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function NewPassword({ v, who, onClose }: { v: ServiceVenue; who: Person; onClose: () => void }) {
  const { save, saving, error } = useSave();
  const [made, setMade] = useState<string | null>(null);
  return (
    <Dialog open onClose={onClose} busy={saving} labelledBy="pass-title">
      <div className="dialog-body">
        <div>
          <h2 id="pass-title" className="h3">{made ? `${who.name} has a new password` : `New password for ${who.name}?`}</h2>
          <p className="text-sm muted mt-4">{made ? "Read it to them. It is shown only now, and they should choose their own after signing in." : "First make sure that it is really them on the phone. The old password stops working and they are signed out everywhere."}</p>
        </div>
        {error && <Note bad>{error.message}</Note>}
        {made ? <Secret phone={who.phone} password={made} onDone={onClose} /> : (
          <div className="dialog-actions">
            <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button
              variant="primary"
              disabled={saving}
              data-autofocus
              onClick={async () => {
                const r = await save<{ password: string }>("POST", `/service/venues/${v.id}/password`, { userId: who.id });
                if (r) setMade(r.password);
              }}
            >
              {saving ? "Making…" : "Make new password"}
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}

function Sure({ title, text, label, busy, run, onClose }: { title: string; text: string; label: string; busy: boolean; run: () => void; onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} busy={busy} labelledBy="sure-title">
      <div className="dialog-body">
        <div>
          <h2 id="sure-title" className="h3">{title}</h2>
          <p className="text-sm muted mt-4">{text}</p>
        </div>
        <div className="dialog-actions">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="danger" onClick={run} disabled={busy}>{busy ? "Removing…" : label}</Button>
        </div>
      </div>
    </Dialog>
  );
}
