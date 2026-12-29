"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { useGet, useSave } from "@/lib/api";
import { formatBS, formatBSShort, rs } from "@/lib/format";
import { inTheWay } from "@/lib/register";
import type { CalendarData, CustomerHit, EventFull, Hall, PriceList } from "@/lib/types";
import { addDays, daysBetween, daysText } from "@/shared/dates";
import { onlyDigits } from "@/shared/digits";
import { taxOn } from "@/shared/money";
import { advanceOf, hallPrice } from "@/shared/slots";
import { Button, IconButton } from "@/ui/button";
import { Combobox } from "@/ui/combobox";
import { HallPicker, TimePicker } from "../booking";
import { AmountInput, Choice, DateInput, Field, Quick, TextInput, useSlow } from "../fields";
import { dots, Note } from "../kit";
import { useSession, useVenue } from "../session";
import { Form, MoreDetails, Part } from "./frame";
import { usePanel, type Preset } from "./panel";
import css from "./booking.module.css";

const TYPES = ["Wedding", "Reception", "Engagement", "Bratabandha", "Pasni", "Birthday", "Anniversary", "Corporate event"];

/** How the food is agreed: a rate for each guest, one sum, or not from us */
type Food = { kind: "none" } | { kind: "plate"; menu: string; rate: number | null } | { kind: "total"; menu: string; amount: number | null };
interface Service {
  key: number;
  name: string;
  amount: number | null;
  /** Typed by hand, so its name can be edited */
  own?: boolean;
}

function start(e: EventFull | null, preset: Preset) {
  return {
    state: (e?.status === "tentative" ? "tentative" : "confirmed") as "confirmed" | "tentative",
    date: e?.event_date ?? preset.date ?? "",
    shift: e ? e.shift : (preset.shift ?? "Evening"),
    hallId: e?.hall_id ?? preset.hallId ?? null,
    hallText: e?.hall ?? "",
    name: e?.customer_name ?? "",
    phone: e?.customer_phone ?? "",
    pan: e?.customer_pan ?? "",
    type: e?.event_type ?? "Wedding",
    guests: e?.guests ? String(e.guests) : "",
    /** undefined: follows the price list */
    rent: (e ? e.hall_amount : undefined) as number | null | undefined,
    food: (!e || (!e.catering_amount && !e.menu) ? { kind: "none" } : e.plate_rate ? { kind: "plate", menu: e.menu, rate: e.plate_rate } : { kind: "total", menu: e.menu, amount: e.catering_amount }) as Food,
    services: (e ? (e.services.length ? e.services : e.service_amount ? [{ name: "Services", amount: e.service_amount }] : []) : []).map((s, key): Service => ({ key, ...s })),
    discount: (e?.discount || null) as number | null,
    notes: e?.notes ?? "",
    until: null as string | null,
  };
}

export function BookingForm({ preset }: { preset: Preset }) {
  const { today, can } = useSession();
  const { vatRate } = useVenue();
  const router = useRouter();
  const panel = usePanel();
  const { save, saving, error } = useSave();
  const e = (preset.event as EventFull | undefined) ?? null;
  const fixed = e?.status === "completed";
  const [v, set] = useState(() => start(e, preset));
  const [known, setKnown] = useState<CustomerHit | null>(null);
  const up = (x: Partial<typeof v>) => set((old) => ({ ...old, ...x }));

  const prices = useGet<PriceList>("/price-list", { staleTime: 60_000 }).data;
  const day = v.date || today;
  const register = useGet<CalendarData>(fixed ? null : `/calendar?from=${day}&to=${day}`).data;
  const halls = register?.halls.filter((h) => h.active || h.id === v.hallId) ?? [];
  // with one hall there is nothing to choose
  const hallId = v.hallId ?? (halls.length === 1 && !e ? halls[0].id : null);
  const hall: Hall | undefined = halls.find((h) => h.id === hallId);
  const taken = register && hall && v.date ? inTheWay(register.bookings, v.date, hall.id, v.shift, today, e?.id) : undefined;
  const extra = register?.days.some((d) => d.day === v.date && d.wedding) ? register.weddingExtraBp : 0;
  const listRent = hall ? hallPrice(hall, v.shift, extra) : 0;

  const guests = Number(v.guests) || 0;
  const rent = v.rent === undefined ? listRent || null : v.rent;
  const food = v.food.kind === "plate" ? (v.food.rate ?? 0) * guests : v.food.kind === "total" ? (v.food.amount ?? 0) : 0;
  const service = v.services.reduce((a, s) => a + (s.amount ?? 0), 0);
  const before = (rent ?? 0) + food + service;
  const taxable = before - (v.discount ?? 0);
  const sameMoney = !!e && e.hall_amount === (rent ?? 0) && e.catering_amount === food && e.service_amount === service && e.discount === (v.discount ?? 0);
  const vat = sameMoney ? e.vat_amount : vatRate ? taxOn(Math.max(0, taxable), vatRate.rate_bp) : 0;
  const total = Math.max(0, taxable) + vat;
  // a price that was agreed goes down only through someone who answers for the books
  const lowered = !!e && !fixed && total < e.total && !can("events.manage");

  const hold = !e && v.state === "tentative";
  const lastHold = v.date ? addDays(v.date, -1) : "";
  const usual = addDays(today, prices?.rules.hold_days ?? 3);
  const until = v.until ?? (lastHold && lastHold < usual ? lastHold : usual);

  const place = [v.date && formatBS(v.date), v.shift.toLowerCase(), hall?.name ?? v.hallText].filter(Boolean).join(", ");
  return (
    <Form
      title={fixed ? "Edit details" : e ? "Change booking" : hold ? "Hold a date" : "New booking"}
      subtitle={e ? `${e.booking_ref} · ${place}` : v.date ? place : "A date, a hall and a family"}
      saving={saving}
      error={error}
      needs={
        fixed
          ? [v.name.trim().length < 2 && "the family's name"]
          : [
              !v.date && "the date",
              halls.length > 0 && !hall && !v.hallText && "the hall",
              taken && "a hall that is free then",
              v.name.trim().length < 2 && "the family's name",
              v.type.trim().length < 2 && "the kind of event",
              v.food.kind === "plate" && !!v.food.rate && !guests && "the number of guests",
              v.services.some((s) => !s.name.trim()) && "a name for each service",
              taxable < 0 && "a discount smaller than the price",
              lowered && `a price not below ${rs(e.total)}`,
              hold && !!v.date && v.date <= today && "a date after today, to hold it",
            ]
      }
      label={e ? "Save changes" : hold ? `Hold until ${formatBSShort(until)}` : total > 0 ? `Save booking of ${rs(total)}` : "Save booking"}
      submit={async () => {
        const body = fixed
          ? {
              customerName: v.name, customerPhone: v.phone, customerPan: v.pan, eventType: v.type, notes: v.notes, eventDate: e.event_date, shift: e.shift, hallId: e.hall_id, hall: e.hall, guests: e.guests,
              hallAmount: e.hall_amount, cateringAmount: e.catering_amount, serviceAmount: e.service_amount, discount: e.discount, vatAmount: e.vat_amount,
            }
          : {
              customerName: v.name, customerPhone: v.phone, customerPan: v.pan, eventType: v.type, notes: v.notes, eventDate: v.date, shift: v.shift, hallId: hall?.id ?? null, hall: hall?.name ?? v.hallText, guests,
              hallAmount: rent ?? 0, cateringAmount: food, serviceAmount: service, discount: v.discount ?? 0,
              menu: v.food.kind === "none" ? "" : v.food.menu, plateRate: v.food.kind === "plate" ? (v.food.rate ?? 0) : 0, services: v.services.map((s) => ({ name: s.name.trim(), amount: s.amount ?? 0 })),
              ...(sameMoney ? { vatAmount: e.vat_amount } : {}), ...(e ? {} : { status: v.state, holdUntil: hold ? until : null }),
            };
        const r = await save<{ id: number }>(e ? "PUT" : "POST", e ? `/events/${e.id}` : "/events", body);
        if (!r) return;
        panel.done(e ? "Booking changed" : hold ? `${formatBSShort(v.date)} is held for ${v.name.trim()}` : `${v.type} for ${v.name.trim()} is booked`);
        if (!e) router.push(`/events/${r.id}`);
      }}
    >
      {fixed ? (
        <Note>This event was completed on {formatBS(e.event_date)}, so its date and price are fixed. To change what is owed, add an extra charge or give a credit note.</Note>
      ) : (
        <Part title="When and where">
          {!e && <Choice label="Has the family decided?" value={v.state} onChange={(state) => up({ state })} options={[{ value: "confirmed", label: "Yes, book it" }, { value: "tentative", label: "Not yet, hold it" }]} />}
          <DateInput label="Date" value={v.date} onChange={(date) => up({ date })} max={null} quick="none" booking={{ shift: v.shift, except: e?.id }} error={error?.fields.eventDate} help={!e && v.date && v.date < today ? "This day has passed. Save the booking, then mark the event completed" : undefined} />
          <TimePicker value={v.shift} onChange={(shift) => up({ shift })} />
          {!register ? null : halls.length ? (
            <HallPicker data={register} day={v.date} shift={v.shift} value={hallId} onChange={(id) => up({ hallId: id })} guests={guests} except={e?.id} error={taken ? `${hall!.name} is ${taken.status === "tentative" ? "on hold for" : "booked by"} ${taken.customer_name} then` : undefined} />
          ) : (
            <TextInput label="Hall" optional value={v.hallText} onChange={(hallText) => up({ hallText })} help={can("settings.manage") ? "Add your halls in Settings, and the calendar will keep them from being booked twice" : undefined} />
          )}
          {hold && <DateInput label="Keep it until" value={until} onChange={(x) => up({ until: x })} min={today} max={lastHold && lastHold >= today ? lastHold : today} quick="none" help="After that day the date is free again, unless the family has paid or you keep it longer" error={error?.fields.holdUntil} />}
        </Part>
      )}

      <Part title="Family and event">
        <CustomerBox label="Name" by="name" value={v.name} onChange={(name) => (up({ name }), setKnown(null))} onPick={(c) => (up({ name: c.name, phone: c.phone, pan: c.pan || v.pan }), setKnown(c))} error={error?.fields.customerName} help={known ? `${known.n} ${known.n === 1 ? "booking" : "bookings"} here before, last ${/^[aeiou]/i.test(known.last_type) ? "an" : "a"} ${known.last_type.toLowerCase()} on ${formatBS(known.last_date)}` : undefined} />
        <div className={css.pair}>
          <CustomerBox label="Phone" by="phone" optional value={v.phone} onChange={(phone) => up({ phone })} onPick={(c) => (up({ name: c.name, phone: c.phone, pan: c.pan || v.pan }), setKnown(c))} error={error?.fields.customerPhone} />
          {!fixed && <TextInput label="Guests" optional={v.food.kind !== "plate"} inputMode="numeric" value={v.guests} onChange={(g) => up({ guests: onlyDigits(g).slice(0, 6) })} help={hall?.capacity && guests > hall.capacity ? <span className={css.over}>{hall.name} holds {hall.capacity.toLocaleString("en-IN")}</span> : undefined} />}
        </div>
        <Choice chips label="Kind of event" value={v.type} onChange={(type) => up({ type })} options={[...new Set([...TYPES, e?.event_type ?? ""])].filter(Boolean).map((t) => ({ value: t, label: t }))} error={error?.fields.eventType} />
        <MoreDetails open={!!v.pan || !!v.notes || !!error?.fields.customerPan} summary="notes, PAN">
          <TextInput label="Notes" optional multiline value={v.notes} onChange={(notes) => up({ notes })} placeholder="Stage on the left, vegetarian kitchen" />
          <TextInput label="PAN" optional value={v.pan} onChange={(pan) => up({ pan })} help="For a company that needs it on the bill" error={error?.fields.customerPan} />
        </MoreDetails>
      </Part>

      {!fixed && (
        <Part title={hold ? "Price, if you have agreed one" : "Price"}>
          <Field label="Hall rent" htmlFor="rent" hint={extra > 0 && listRent > 0 ? `Wedding date, ${extra / 100}% added` : undefined}>
            <AmountInput id="rent" words={false} value={rent} onChange={(x) => up({ rent: x })} />
            {listRent > 0 && rent !== listRent && <Quick options={[{ label: `Price list, ${rs(listRent)}`, run: () => up({ rent: e ? listRent : undefined }) }]} />}
          </Field>
          <FoodField value={v.food} onChange={(x) => up({ food: x })} guests={guests} prices={prices} />
          <ServicesField value={v.services} onChange={(services) => up({ services })} prices={prices} />
          <Field label="Discount" optional htmlFor="discount" error={taxable < 0 ? "The discount is larger than the price" : undefined}>
            <AmountInput id="discount" words={false} value={v.discount} onChange={(discount) => up({ discount })} />
          </Field>
          <div className={css.total}>
            {(vat > 0 || !!v.discount) && <div><span>{v.discount ? "After discount" : "Before VAT"}</span><span>{rs(Math.max(0, taxable))}</span></div>}
            {vat > 0 && <div><span>{vatRate?.name ?? "VAT"}</span><span>{rs(vat)}</span></div>}
            <div className={css.pays}><span>The family pays</span><span>{rs(total)}</span></div>
            {!e && total > 0 && !!prices?.rules.advance_bp && <div><span>Advance to ask for, {prices.rules.advance_bp / 100}%</span><span>{rs(advanceOf(total, prices.rules.advance_bp))}</span></div>}
          </div>
          {lowered && <Note>The agreed price is {rs(e.total)}. Only the owner, a manager or the accountant can lower it.</Note>}
        </Part>
      )}
    </Form>
  );
}

/** Name or phone, offering families who have booked here before */
function CustomerBox({ label, by, value, onChange, onPick, error, optional, help }: { label: string; by: "name" | "phone"; value: string; onChange: (v: string) => void; onPick: (c: CustomerHit) => void; error?: string; optional?: boolean; help?: React.ReactNode }) {
  const id = `customer-${by}`;
  const [typed, setTyped] = useState(false);
  const slow = useSlow(value.trim(), 180);
  const hits = useGet<CustomerHit[]>(typed && slow.length > (by === "phone" ? 3 : 1) ? `/customers?q=${encodeURIComponent(slow)}` : null).data ?? [];
  return (
    <Field label={label} htmlFor={id} error={error} optional={optional} help={help}>
      <Combobox<CustomerHit>
        id={id}
        free
        describedBy={help || error ? `${id}-help` : undefined}
        options={typed ? hits : []}
        value={null}
        inputValue={value}
        onInputChange={(x) => (setTyped(true), onChange(x))}
        onChange={(c) => c && (setTyped(false), onPick(c))}
        filter={(o) => o}
        getLabel={(c) => c[by]}
        getKey={(c) => `${c.name}${c.phone}`}
        groupBy={() => "Booked here before"}
        invalid={!!error}
        renderOption={(c) => (
          <span className="grow">
            <span className="text-sm truncate">{c.name}</span>
            <span className="caption truncate">{dots([c.phone, `${c.n} ${c.n === 1 ? "booking" : "bookings"}`, `last ${formatBS(c.last_date)}`].filter(Boolean).join(" · "))}</span>
          </span>
        )}
      />
    </Field>
  );
}

function FoodField({ value, onChange, guests, prices }: { value: Food; onChange: (f: Food) => void; guests: number; prices?: PriceList }) {
  const menus = prices?.items.filter((i) => i.kind === "menu" && (i.active || (value.kind === "plate" && value.menu === i.name))) ?? [];
  const listed = value.kind === "plate" && menus.some((m) => m.name === value.menu);
  const chosen = value.kind === "none" ? "none" : value.kind === "total" ? "total" : listed ? `menu:${value.menu}` : "rate";
  const menu = value.kind === "plate" ? menus.find((m) => m.name === value.menu) : undefined;
  return (
    <div className="col gap-8">
      <Field label="Food" htmlFor="food">
        <select
          id="food"
          className="input"
          value={chosen}
          onChange={(e) => {
            const k = e.target.value;
            if (k === "none") onChange({ kind: "none" });
            else if (k === "total") onChange({ kind: "total", menu: value.kind === "plate" ? value.menu : "", amount: value.kind === "plate" && value.rate ? value.rate * guests || null : null });
            else if (k === "rate") onChange({ kind: "plate", menu: "", rate: value.kind === "plate" ? value.rate : null });
            else {
              const m = menus.find((x) => `menu:${x.name}` === k)!;
              onChange({ kind: "plate", menu: m.name, rate: m.price });
            }
          }}
        >
          <option value="none">No food from us</option>
          {menus.map((m) => <option key={m.id} value={`menu:${m.name}`}>{m.name}, {rs(m.price)} a plate</option>)}
          <option value="rate">{value.kind === "plate" && value.menu && !listed ? value.menu : "Another price for each plate"}</option>
          <option value="total">Agreed in total</option>
        </select>
      </Field>
      {value.kind === "plate" && (
        <div>
          <AmountInput words={false} ariaLabel="Price for each plate" unit="a plate" value={value.rate} onChange={(rate) => onChange({ ...value, rate })} />
          <p className={css.sum}>{!value.rate ? menu?.details : guests ? `${rs(value.rate)} × ${guests.toLocaleString("en-IN")} guests = ${rs(value.rate * guests)}` : "Enter the number of guests above to see what it comes to"}</p>
        </div>
      )}
      {value.kind === "total" && <AmountInput words={false} ariaLabel="Food in total" value={value.amount} onChange={(amount) => onChange({ ...value, amount })} />}
    </div>
  );
}

function ServicesField({ value, onChange, prices }: { value: Service[]; onChange: (s: Service[]) => void; prices?: PriceList }) {
  const offer = prices?.items.filter((i) => i.kind === "service" && i.active && !value.some((s) => s.name === i.name)) ?? [];
  const add = (s: Omit<Service, "key">) => onChange([...value, { key: Math.max(-1, ...value.map((x) => x.key)) + 1, ...s }]);
  const edit = (key: number, x: Partial<Service>) => onChange(value.map((s) => (s.key === key ? { ...s, ...x } : s)));
  return (
    <Field label="Services" optional>
      {value.length > 0 && (
        <div className={css.lines}>
          {value.map((s) => (
            <div key={s.key} className={css.line}>
              {s.own ? <input className="input" aria-label="Name of the service" placeholder="Name of the service" autoFocus value={s.name} onChange={(e) => edit(s.key, { name: e.target.value })} /> : <span className="truncate" title={s.name}>{s.name}</span>}
              <AmountInput words={false} ariaLabel={`Price of ${s.name || "the service"}`} value={s.amount} onChange={(amount) => edit(s.key, { amount })} />
              <IconButton small label={`Remove ${s.name || "service"}`} onClick={() => onChange(value.filter((x) => x.key !== s.key))}><X size={15} /></IconButton>
            </div>
          ))}
        </div>
      )}
      <div className="quick">
        {offer.map((i) => <button key={i.id} type="button" className="quick-btn" title={i.price ? rs(i.price) : undefined} onClick={() => add({ name: i.name, amount: i.price || null })}>+ {i.name}</button>)}
        <Button variant="ghost" size="sm" icon={<Plus size={14} />} onClick={() => add({ name: "", amount: null, own: true })}>Other</Button>
      </div>
    </Field>
  );
}

// ---------- a hold ----------

const who = (e: EventFull) => `${e.customer_name} · ${formatBSShort(e.event_date)}${e.hall && `, ${e.hall}`}`;

export function HoldForm({ preset }: { preset: Preset }) {
  const e = preset.event as EventFull;
  const { today } = useSession();
  const panel = usePanel();
  const { save, saving, error } = useSave();
  const last = addDays(e.event_date, -1);
  const cap = (d: string) => (d > last ? last : d);
  const from = e.hold_until && e.hold_until > today ? e.hold_until : today;
  const [until, setUntil] = useState(cap(addDays(from, 3)));
  const steps = [...new Map([3, 7, 14].map((d) => [cap(addDays(from, d)), d])).entries()];
  return (
    <Form title="Keep longer" subtitle={who(e)} saving={saving} error={error} label={`Hold until ${formatBSShort(until)}`} needs={[last < today && "a later event date: a hold has to end before the event"]} submit={async () => (await save("POST", `/events/${e.id}/hold`, { until })) && panel.done(`Held for ${e.customer_name} until ${formatBSShort(until)}`)}>
      <div>
        <DateInput label="Hold until" value={until} onChange={setUntil} min={today} max={last < today ? today : last} quick="none" error={error?.fields.until} />
        <Quick options={steps.map(([d]) => ({ label: daysText(daysBetween(from, d)) + (from === today ? "" : " more"), run: () => setUntil(d), on: until === d }))} />
      </div>
    </Form>
  );
}

export function ReleaseForm({ preset }: { preset: Preset }) {
  const e = preset.event as EventFull;
  const panel = usePanel();
  const { save, saving, error } = useSave();
  const [reason, setReason] = useState("");
  return (
    <Form title="Let it go" subtitle={who(e)} saving={saving} error={error} danger label={`Free ${formatBSShort(e.event_date)}`} submit={async () => (await save("POST", `/events/${e.id}/release`, { reason })) && panel.done(`${formatBSShort(e.event_date)} is free again`)}>
      <Note>The booking is cancelled and {e.hall || "the date"} can be booked by someone else. It stays under Bookings, and can be brought back while the date is free.</Note>
      <TextInput label="Why?" optional value={reason} onChange={setReason} autoFocus placeholder="They chose another venue" error={error?.fields.reason} />
    </Form>
  );
}
