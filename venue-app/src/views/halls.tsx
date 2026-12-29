"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ConciergeBell, LandPlot, Pencil, Plus, UtensilsCrossed } from "lucide-react";
import { AmountInput, Field, Switchy, TextInput, useRefused } from "@/components/fields";
import { Dot, EmptyState, Failed, Loading, Note, Row, Section, Two } from "@/components/kit";
import { useSession } from "@/components/session";
import { toast } from "@/components/Toaster";
import { useGet, useSave } from "@/lib/api";
import { formatBSShort, rs } from "@/lib/format";
import type { BookingRules, Hall, PriceItem, PriceList } from "@/lib/types";
import { addDays } from "@/shared/dates";
import { latinDigits, onlyDigits } from "@/shared/digits";
import { advanceOf, hallPrice } from "@/shared/slots";
import { Button, IconButton } from "@/ui/button";
import css from "./halls.module.css";

// Settings: what the venue sells and the rules it books by. New bookings start from these; earlier ones keep their price.

export function HallsAndPrices() {
  const [h, p] = [useGet<Hall[]>("/halls"), useGet<PriceList>("/price-list")];
  const [halls, list, error] = [h.data, p.data, h.error ?? p.error];
  if (error && !(halls && list)) return <Failed error={error} retry={() => void Promise.all([h.refetch(), p.refetch()])} />;
  if (!halls || !list) return <Loading rows={6} />;
  return (
    <div className="col gap-16">
      <Halls halls={halls} />
      <Prices kind="menu" items={list.items.filter((i) => i.kind === "menu")} />
      <Prices kind="service" items={list.items.filter((i) => i.kind === "service")} />
      <Rules key={JSON.stringify(list.rules)} rules={list.rules} hall={halls.find((h) => h.active && h.evening > 0)} />
      <Note>New prices are used from now on. Bookings already made keep the price that was agreed.</Note>
    </div>
  );
}

// ---------- halls ----------

function Halls({ halls }: { halls: Hall[] }) {
  const [edit, setEdit] = useState<number | "new" | null>(null);
  const [sorting, setSorting] = useState(false);
  const { save, saving } = useSave();
  const move = (i: number, step: number) => {
    const ids = halls.map((h) => h.id);
    [ids[i], ids[i + step]] = [ids[i + step], ids[i]];
    void save("POST", "/halls/order", { ids });
  };
  return (
    <Section
      title="Halls"
      count={halls.length || undefined}
      action={
        sorting ? (
          <Button variant="ghost" size="sm" onClick={() => setSorting(false)}>Done</Button>
        ) : (
          <>
            {halls.length > 1 && <Button variant="ghost" size="sm" className={edit ? "is-away" : ""} onClick={() => setSorting(true)}>Change order</Button>}
            <Button variant="ghost" size="sm" className={edit === "new" ? "is-away" : ""} icon={<Plus size={14} />} onClick={() => setEdit("new")}>Add hall</Button>
          </>
        )
      }
    >
      {halls.length > 0 && !sorting && (
        <div className={`${css.hall} ${css.hallHead}`} aria-hidden>
          <span />
          <span>Morning</span>
          <span>Evening</span>
          <span>Whole day</span>
          <span />
        </div>
      )}
      {halls.map((h, i) =>
        sorting ? (
          <Row key={h.id}>
            <Two top={h.name} bottom={about(h)} />
            <div className="flex gap-4">
              <IconButton small label={`Move ${h.name} up`} disabled={i === 0 || saving} onClick={() => move(i, -1)}><ArrowUp size={16} /></IconButton>
              <IconButton small label={`Move ${h.name} down`} disabled={i === halls.length - 1 || saving} onClick={() => move(i, 1)}><ArrowDown size={16} /></IconButton>
            </div>
          </Row>
        ) : edit === h.id ? (
          <HallForm key={h.id} h={h} onDone={() => setEdit(null)} />
        ) : (
          <button key={h.id} type="button" className={`list-row ${css.hall}`} onClick={() => setEdit(h.id)}>
            <Two top={h.name} bottom={h.active ? about(h) : <Dot label="Not in use" />} />
            {([["Morning", h.morning], ["Evening", h.evening], ["Whole day", h.whole_day]] as const).map(([label, price]) => (
              <span key={label} className={`num ${css.price}`}>
                <span>{label}</span>
                {price ? rs(price) : <span className="faint">Not set</span>}
              </span>
            ))}
            <Pencil size={14} className="faint" aria-label="Edit" />
          </button>
        ),
      )}
      {edit === "new" && <HallForm onDone={() => setEdit(null)} />}
      {!halls.length && edit !== "new" && <EmptyState icon={LandPlot} title="No halls yet" hint="Add each hall, lawn or rooftop you give to families. The calendar then keeps it from being booked twice." action={<Button onClick={() => setEdit("new")}>Add a hall</Button>} />}
    </Section>
  );
}
const about = (h: Hall) => [h.kind, h.capacity ? `up to ${h.capacity.toLocaleString("en-IN")} guests` : ""].filter(Boolean).join(" · ") || "No size written down";

function HallForm({ h, onDone }: { h?: Hall; onDone: () => void }) {
  const [f, set] = useState({ name: h?.name ?? "", kind: h?.kind ?? "", capacity: h?.capacity ? String(h.capacity) : "", morning: h?.morning || null, evening: h?.evening || null, wholeDay: h?.whole_day || null, active: h?.active ?? true });
  const { save, saving, error } = useSave();
  const form = useRefused(error);
  const up = (x: Partial<typeof f>) => set({ ...f, ...x });
  return (
    <form
      ref={form}
      noValidate
      className={css.inline}
      onSubmit={async (e) => {
        e.preventDefault();
        const body = { ...f, capacity: Number(f.capacity) || 0, morning: f.morning ?? 0, evening: f.evening ?? 0, wholeDay: f.wholeDay ?? 0 };
        if (await save(h ? "PUT" : "POST", h ? `/halls/${h.id}` : "/halls", body)) (toast(h ? `${f.name.trim()} saved` : `${f.name.trim()} is on the calendar`), onDone());
      }}
    >
      <div className={css.three}>
        <TextInput label="Name" value={f.name} onChange={(name) => up({ name })} placeholder="Grand hall" autoFocus error={error?.fields.name} />
        <TextInput label="Kind" optional value={f.kind} onChange={(kind) => up({ kind })} placeholder="Banquet hall, lawn, rooftop" error={error?.fields.kind} />
        <TextInput label="Guests it holds" optional inputMode="numeric" value={f.capacity} onChange={(c) => up({ capacity: onlyDigits(c).slice(0, 6) })} error={error?.fields.capacity} />
      </div>
      <div className={css.three}>
        <Field label="Morning" htmlFor="hall-morning" error={error?.fields.morning}><AmountInput id="hall-morning" words={false} value={f.morning} onChange={(morning) => up({ morning })} error={!!error?.fields.morning} /></Field>
        <Field label="Evening" htmlFor="hall-evening" error={error?.fields.evening}><AmountInput id="hall-evening" words={false} value={f.evening} onChange={(evening) => up({ evening })} error={!!error?.fields.evening} /></Field>
        <Field label="Whole day" htmlFor="hall-day" error={error?.fields.wholeDay}><AmountInput id="hall-day" words={false} value={f.wholeDay} onChange={(wholeDay) => up({ wholeDay })} error={!!error?.fields.wholeDay} /></Field>
      </div>
      {h && <Switchy on={f.active} onChange={(active) => up({ active })} label="Can be booked" hint="Switch this off to stop new bookings. The ones already made stay." />}
      <Foot saving={saving} error={error} label={h ? "Save hall" : "Add hall"} onCancel={onDone} />
    </form>
  );
}

function Foot({ saving, error, label, onCancel }: { saving: boolean; error: { message: string; fields: Record<string, string> } | null; label: string; onCancel: () => void }) {
  return (
    <>
      {error && !Object.keys(error.fields).length && <Note bad>{error.message}</Note>}
      <div className="flex gap-8">
        <Button type="submit" variant="primary" size="sm" disabled={saving}>{saving ? "Saving…" : label}</Button>
        <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
      </div>
    </>
  );
}

// ---------- menus and services ----------

const WORDS = {
  menu: { title: "Menus", add: "Add menu", one: "menu", icon: UtensilsCrossed, empty: "No menus yet", hint: "Give each menu a price for one guest. A booking then works out the food from the number of guests.", name: "Silver vegetarian", details: "4 snacks, 6 dishes, 2 desserts" },
  service: { title: "Services", add: "Add service", one: "service", icon: ConciergeBell, empty: "No services yet", hint: "Decoration, sound, generator: whatever you charge for besides the hall and the food", name: "Stage decoration", details: "Fresh flowers, stage and gate" },
} as const;

function Prices({ kind, items }: { kind: "menu" | "service"; items: PriceItem[] }) {
  const w = WORDS[kind];
  const [edit, setEdit] = useState<number | "new" | null>(null);
  return (
    <Section title={w.title} count={items.length || undefined} action={<Button variant="ghost" size="sm" className={edit === "new" ? "is-away" : ""} icon={<Plus size={14} />} onClick={() => setEdit("new")}>{w.add}</Button>}>
      {items.map((i) =>
        edit === i.id ? (
          <PriceForm key={i.id} kind={kind} item={i} onDone={() => setEdit(null)} />
        ) : (
          <Row key={i.id} onClick={() => setEdit(i.id)}>
            <Two top={i.name} bottom={i.details ? <span title={i.details}>{i.details}</span> : undefined} />
            {!i.active && <Dot label="Not in use" />}
            <span className="right text-sm num">{i.price ? rs(i.price) : <span className="muted">Agreed each time</span>}{kind === "menu" && <span className="caption"> a plate</span>}</span>
            <Pencil size={14} className="faint" aria-label="Edit" />
          </Row>
        ),
      )}
      {edit === "new" && <PriceForm kind={kind} onDone={() => setEdit(null)} />}
      {!items.length && edit !== "new" && <EmptyState icon={w.icon} title={w.empty} hint={w.hint} />}
    </Section>
  );
}

function PriceForm({ kind, item, onDone }: { kind: "menu" | "service"; item?: PriceItem; onDone: () => void }) {
  const w = WORDS[kind];
  const [f, set] = useState({ name: item?.name ?? "", price: item?.price || null, details: item?.details ?? "", active: item?.active ?? true });
  const { save, saving, error } = useSave();
  const form = useRefused(error);
  const up = (x: Partial<typeof f>) => set({ ...f, ...x });
  const id = `price-${item?.id ?? "new"}`;
  return (
    <form
      ref={form}
      noValidate
      className={css.inline}
      onSubmit={async (e) => {
        e.preventDefault();
        if (await save(item ? "PUT" : "POST", item ? `/price-list/${item.id}` : "/price-list", { kind, ...f, price: f.price ?? 0 })) (toast(`${f.name.trim()} saved`), onDone());
      }}
    >
      <div className={css.priceGrid}>
        <TextInput label="Name" value={f.name} onChange={(name) => up({ name })} placeholder={w.name} autoFocus error={error?.fields.name} />
        <Field label={kind === "menu" ? "Price for one guest" : "Price"} optional={kind === "service"} htmlFor={id} error={error?.fields.price} help={kind === "service" ? "Leave it empty to agree it each time" : undefined}>
          <AmountInput id={id} words={false} value={f.price} onChange={(price) => up({ price })} error={!!error?.fields.price} unit={kind === "menu" ? "a plate" : undefined} />
        </Field>
      </div>
      <TextInput label="What is in it" optional multiline value={f.details} onChange={(details) => up({ details })} placeholder={w.details} error={error?.fields.details} />
      {item && <Switchy on={f.active} onChange={(active) => up({ active })} label="In use" hint="Switch this off to stop offering it on new bookings" />}
      <Foot saving={saving} error={error} label={item ? `Save ${w.one}` : w.add} onCancel={onDone} />
    </form>
  );
}

// ---------- the rules ----------

const digits = (v: string, decimals: boolean) => (decimals ? latinDigits(v).replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1") : onlyDigits(v)).slice(0, 5);

/** A small number with its unit inside the box */
function Amount({ label, unit, value, onChange, help, error, decimals = true }: { label: string; unit: string; value: string; onChange: (v: string) => void; help: string; error?: string; decimals?: boolean }) {
  const id = `rule-${label.split(" ")[0].toLowerCase()}`;
  return (
    <Field label={label} htmlFor={id} help={help} error={error}>
      <div className="input-affix">
        <input id={id} className={`input num ${css.short}`} inputMode={decimals ? "decimal" : "numeric"} autoComplete="off" value={value} onChange={(e) => onChange(digits(e.target.value, decimals))} aria-describedby={`${id}-help`} aria-invalid={!!error || undefined} />
        <span className="affix-end">{unit}</span>
      </div>
    </Field>
  );
}

function Rules({ rules, hall }: { rules: BookingRules; hall?: Hall }) {
  const { today } = useSession();
  const first = { extra: String(rules.wedding_extra_bp / 100), advance: String(rules.advance_bp / 100), days: String(rules.hold_days) };
  const [f, set] = useState(first);
  const { save, saving, error } = useSave();
  const form = useRefused(error);
  const extra = Math.round((Number(f.extra) || 0) * 100);
  const advance = Math.round((Number(f.advance) || 0) * 100);
  const days = Number(f.days) || 0;
  const changed = JSON.stringify(f) !== JSON.stringify(first);
  const example = 50_000_000;
  return (
    <Section title="Booking rules">
      <form
        ref={form}
        noValidate
        className={`${css.inline} ${css.rules}`}
        onSubmit={async (e) => {
          e.preventDefault();
          if (await save("PUT", "/booking-rules", { weddingExtraBp: extra, advanceBp: advance, holdDays: days })) toast("Booking rules saved");
        }}
      >
        <div className={css.three}>
          <Amount label="Extra on wedding dates" unit="%" value={f.extra} onChange={(x) => set({ ...f, extra: x })} error={error?.fields.weddingExtraBp} help={!extra ? "Wedding dates cost the same as other days" : hall ? `${hall.name}, evening: ${rs(hallPrice(hall, "Evening", extra))} instead of ${rs(hall.evening)}` : "Added to the hall price on dates marked as wedding dates"} />
          <Amount label="Advance to ask for" unit="%" value={f.advance} onChange={(x) => set({ ...f, advance: x })} error={error?.fields.advanceBp} help={advance ? `${rs(advanceOf(example, advance))} on a booking of ${rs(example)}` : "No amount is suggested"} />
          <Amount label="Keep a hold for" unit={days === 1 ? "day" : "days"} decimals={false} value={f.days} onChange={(x) => set({ ...f, days: x })} error={error?.fields.holdDays ?? (changed && !days ? "At least one day" : undefined)} help={days ? `A date held today is free again after ${formatBSShort(addDays(today, Math.min(days, 60)))}` : ""} />
        </div>
        {error && !Object.keys(error.fields).length && <Note bad>{error.message}</Note>}
        <div><Button type="submit" variant="primary" size="sm" disabled={!changed || saving}>{saving ? "Saving…" : "Save rules"}</Button></div>
      </form>
    </Section>
  );
}
