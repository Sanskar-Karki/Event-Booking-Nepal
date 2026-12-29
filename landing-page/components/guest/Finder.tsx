"use client";

import { CalendarDays, Clock, MapPin, Minus, Plus, Users } from "lucide-react";
import Month from "@/components/ui/Month";
import Select from "@/components/ui/Select";
import Step from "@/components/ui/Step";
import Trigger from "@/components/ui/Trigger";
import { usePopover } from "@/components/ui/usePopover";
import { SLOTS } from "@/lib/availability";
import { adShort, bsShort } from "@/lib/dates";
import { MOST_GUESTS, type Search } from "@/lib/search";
import { CITIES, count } from "@/lib/venues";

const PLACES = [...CITIES.map((c) => ({ value: c as string, label: c as string })), { value: "all", label: "Whole valley", none: true }, { value: "map", label: "Choose on the map" }];
const TIMES = [{ value: "", label: "Any time", none: true }, ...SLOTS];
const icon = { size: 20, strokeWidth: 1.5, "aria-hidden": true } as const;

/** Where, when and how many. Every change shows in the list at once. */
export default function Finder({ search, onChange, onMap }: { search: Search; onChange: (part: Partial<Search>) => void; onMap: () => void }) {
  return (
    <search className="finder" aria-label="Find a venue">
      <Select caption="Where" icon={<MapPin {...icon} />} value={search.city ?? "all"} options={PLACES} onChange={(v) => (v === "map" ? onMap() : onChange({ city: v as Search["city"] }))} />
      <DateField value={search.date} onChange={(date) => onChange({ date })} />
      <Select caption="Time" icon={<Clock {...icon} />} value={search.slot} options={TIMES} onChange={(v) => onChange({ slot: v as Search["slot"] })} />
      <GuestsField value={search.guests} onChange={(guests) => onChange({ guests })} />
    </search>
  );
}

function DateField({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const { open, setOpen, close, ref } = usePopover();
  const pick = (iso: string) => { close(); onChange(iso); };
  return (
    <div className="dd" ref={ref}>
      <button type="button" className="trigger" data-trigger aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Trigger icon={<CalendarDays {...icon} />} caption="Date" value={value && <>{bsShort(value)}<span className="ad">, {adShort(value)}</span></>} empty="Any date" />
      </button>
      {open && (
        <div className="pop pop-date" role="dialog" aria-label="Date">
          <Month value={value} onPick={pick} autoFocus />
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => pick("")}>Any date</button>
        </div>
      )}
    </div>
  );
}

function GuestsField({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const { open, setOpen, close, ref } = usePopover();
  const set = (n: number) => onChange(Math.min(MOST_GUESTS, Math.max(0, Math.floor(n) || 0)));
  return (
    <div className="dd" ref={ref}>
      <button type="button" className="trigger" data-trigger aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Trigger icon={<Users {...icon} />} caption="Guests" value={value ? count(value) : ""} empty="Any number" />
      </button>
      {open && (
        <div className="pop pop-guests" role="dialog" aria-label="Guests">
          <Stepper value={value} onChange={set} min={0} max={MOST_GUESTS} label="Number of guests" autoFocus />
          <div className="chips" role="group" aria-label="Usual sizes">
            {[50, 100, 200, 300, 500, 800].map((n) => <button key={n} type="button" className="chip" aria-pressed={value === n} onClick={() => { close(); set(n); }}>{n}</button>)}
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { close(); set(0); }}>Any number</button>
        </div>
      )}
    </div>
  );
}

/** A number with a button for ten fewer and one for ten more */
export function Stepper({ value, onChange, min, max, label, empty = "Any", autoFocus = false }: { value: number; onChange: (n: number) => void; min: number; max: number; label: string; empty?: string; autoFocus?: boolean }) {
  return (
    <div className="stepper">
      <Step label="10 fewer" end={value <= min} onClick={() => onChange(Math.max(min, Math.ceil(value / 10 - 1) * 10))}><Minus size={20} strokeWidth={1.5} aria-hidden /></Step>
      <input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" aria-label={label} placeholder={empty} value={value || ""} autoFocus={autoFocus} onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "").slice(0, 5)))} onBlur={() => { if (value < min) onChange(min); }} />
      <Step label="10 more" end={value >= max} onClick={() => onChange(Math.min(max, Math.floor(value / 10 + 1) * 10))}><Plus size={20} strokeWidth={1.5} aria-hidden /></Step>
    </div>
  );
}
