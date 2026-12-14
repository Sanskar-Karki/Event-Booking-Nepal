"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, Clock, MapPin, Minus, Plus, Search, Users } from "lucide-react";
import Select from "@/components/ui/Select";
import DatePicker from "@/components/ui/DatePicker";
import { usePopover } from "@/components/ui/usePopover";
import { TriggerFace } from "@/components/ui/Trigger";
import { CITY_KEY, useCity } from "./city";
import { CITIES } from "@/lib/venues";
import { SLOTS, isISODate, isSlot, todayISO } from "@/lib/availability";

const PLACES = [
  ...CITIES.map((c) => ({ value: c, label: c })),
  { value: "all", label: "Whole valley" },
  { value: "__map", label: "Choose on the map", hint: "Opens the valley map" },
];
const TIMES = [{ value: "", label: "Any time" }, ...SLOTS.map((s) => ({ value: s.value, label: s.label, hint: s.hint }))];

/** Where, when, what time, how many, then check availability. State lives in the URL. */
export default function SearchBar() {
  const sp = useSearchParams();
  const router = useRouter();
  const city = useCity();
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState("");
  const [guests, setGuests] = useState(0);

  useEffect(() => {
    const d = sp.get("date");
    setDate(isISODate(d) && d >= todayISO() ? d : "");
    setSlot(isSlot(sp.get("slot")) ? sp.get("slot")! : "");
    setGuests(Math.max(0, Number(sp.get("guests")) || 0));
  }, [sp]);

  const go = (c: string, extra?: { date: string; slot: string; guests: number }) => {
    const q = new URLSearchParams();
    q.set("city", c);
    const f = extra ?? { date: sp.get("date") ?? "", slot: sp.get("slot") ?? "", guests: Number(sp.get("guests")) || 0 };
    if (f.date) q.set("date", f.date);
    if (f.date && f.slot) q.set("slot", f.slot);
    if (f.guests) q.set("guests", String(f.guests));
    sessionStorage.setItem(CITY_KEY, c);
    router.push(`/venues?${q}`);
  };
  const place = (v: string) => (v === "__map" ? router.push("/venues?pick=1") : go(v));


  return (
    <form className="search" role="search" aria-label="Check availability" onSubmit={(e) => { e.preventDefault(); go(city, { date, slot, guests }); }}>
      <div className="search-fields">
        <Select className="seg" caption="Where" icon={<MapPin size={16} strokeWidth={1.5} aria-hidden />} value={city} onChange={place} options={PLACES} aria-label="Location" />
        <DatePicker className="seg" caption="Date" icon={<CalendarDays size={16} strokeWidth={1.5} aria-hidden />} placeholder="Any date" value={date} onChange={setDate} min={todayISO()} aria-label="Event date" />
        <Select className="seg" caption="Time" icon={<Clock size={16} strokeWidth={1.5} aria-hidden />} value={slot} onChange={setSlot} options={TIMES} aria-label="Time" />
        <Guests value={guests} onChange={setGuests} />
        <button type="submit" className="search-go">
          <Search size={16} strokeWidth={1.5} aria-hidden />
          <span>Check availability</span>
        </button>
      </div>
    </form>
  );
}

function Guests({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const { open, setOpen, ref } = usePopover();
  const set = (n: number) => onChange(Math.max(0, Math.min(5000, n)));
  return (
    <div className="dd seg" ref={ref}>
      <button type="button" className="dd-trigger" data-trigger aria-haspopup="dialog" aria-expanded={open} aria-label={`Guests: ${value || "any number"}`} onClick={() => setOpen((o) => !o)}>
        <TriggerFace icon={<Users size={16} strokeWidth={1.5} aria-hidden />} caption="Guests" value={value ? `${value} guests` : ""} placeholder="Any" />
      </button>
      {open && (
        <div className="pop dd-guests pop-end" role="dialog" aria-label="Number of guests">
          <div className="stepper">
            <button type="button" className="icon-btn" aria-label="10 fewer guests" disabled={!value} onClick={() => set(value - 10)}><Minus size={16} strokeWidth={1.5} aria-hidden /></button>
            <input type="number" inputMode="numeric" min={0} placeholder="Any" aria-label="Number of guests" value={value || ""} onChange={(e) => set(Number(e.target.value))} autoFocus />
            <button type="button" className="icon-btn" aria-label="10 more guests" onClick={() => set(value + 10)}><Plus size={16} strokeWidth={1.5} aria-hidden /></button>
          </div>
          <div className="presets" role="group" aria-label="Common sizes">
            {[50, 100, 200, 300, 500].map((n) => (
              <button key={n} type="button" className="chip-btn" aria-pressed={value === n} onClick={() => set(n)}>{n}</button>
            ))}
          </div>
          <div className="row-between">
            <button type="button" className="link-btn" onClick={() => set(0)}>Any number</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
}
