"use client";

import { useEffect, useState } from "react";
import { Check, CircleCheck } from "lucide-react";
import Select from "./ui/Select";
import DatePicker from "./ui/DatePicker";
import NextOpen from "./NextOpen";
import { npr, type Venue } from "@/lib/venues";
import { SLOTS, fmtDate, isFree, isFreeOn, isISODate, isSlot, slotLabel, todayISO, type Slot } from "@/lib/availability";

export default function BookingForm({ venue }: { venue: Venue }) {
  const [guests, setGuests] = useState(venue.capacity.min);
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState("");
  const [kind, setKind] = useState("");
  const [sent, setSent] = useState(false);
  const [today, setToday] = useState("");
  const total = guests * venue.pricePerPlate + venue.hallRent;

  // Carry over what the guest searched for on the venue list.
  useEffect(() => {
    const t = todayISO();
    setToday(t);
    const p = new URLSearchParams(window.location.search);
    const d = p.get("date"), s = p.get("slot"), g = Number(p.get("guests"));
    if (isISODate(d) && d >= t && isFreeOn(venue.slug, d)) {
      setDate(d);
      if (isSlot(s) && isFree(venue.slug, d, s)) setSlot(s);
    }
    if (g) setGuests(Math.min(venue.capacity.max, Math.max(venue.capacity.min, g)));
  }, [venue]);

  const times = SLOTS.map((s) => {
    const free = !date || isFree(venue.slug, date, s.value);
    return { value: s.value, label: s.label, hint: free ? s.hint : "Booked", disabled: !free };
  });
  const changeDate = (d: string) => {
    setDate(d);
    if (isSlot(slot) && !isFree(venue.slug, d, slot)) setSlot("");
  };

  if (sent) {
    return (
      <div className="booking-card">
        <span className="done-icon"><Check size={18} strokeWidth={1.5} aria-hidden /></span>
        <h2>Request sent</h2>
        <p className="muted">{venue.name} will confirm {fmtDate(date)}, {slotLabel(slot as Slot).toLowerCase()} within 24 hours.</p>
        <button className="btn btn-secondary" onClick={() => setSent(false)}>Make another request</button>
      </div>
    );
  }

  return (
    <form className="booking-card" onSubmit={(e) => { e.preventDefault(); setSent(true); }}>
      <div className="row-between">
        <p className="price"><span className="mono">{npr(venue.pricePerPlate)}</span> <span className="muted">/ plate</span></p>
        <NextOpen slug={venue.slug} className="open-inline" />
      </div>
      <div className="form-grid">
        <div className="form-field">
          <span className="form-label" id="bf-date">Event date</span>
          <DatePicker
            value={date}
            onChange={changeDate}
            min={today || undefined}
            isUnavailable={(d) => !isFreeOn(venue.slug, d)}
            placeholder="Choose a date"
            aria-label="Event date"
            name="date"
            required
          />
        </div>
        <div className="form-field">
          <span className="form-label">Time</span>
          <Select value={slot} onChange={setSlot} options={times} placeholder="Choose a time" aria-label="Time" name="slot" required />
        </div>
      </div>
      {date && isSlot(slot) && (
        <p className="avail-ok"><CircleCheck size={16} strokeWidth={1.5} aria-hidden />Free on {fmtDate(date)}, {slotLabel(slot).toLowerCase()}</p>
      )}
      <div className="form-grid">
        <label>Guests
          <input type="number" required min={venue.capacity.min} max={venue.capacity.max} value={guests} onChange={(e) => setGuests(Number(e.target.value))} />
        </label>
        <div className="form-field">
          <span className="form-label">Event type</span>
          <Select value={kind} onChange={setKind} options={venue.eventTypes.map((t) => ({ value: t, label: t }))} aria-label="Event type" name="event" required />
        </div>
      </div>
      <label>Your name<input type="text" required autoComplete="name" /></label>
      <label>Phone<input type="tel" required autoComplete="tel" /></label>
      <dl className="estimate">
        <div><dt>{guests} guests × {npr(venue.pricePerPlate)}</dt><dd className="mono">{npr(guests * venue.pricePerPlate)}</dd></div>
        <div><dt>Hall rent</dt><dd className="mono">{npr(venue.hallRent)}</dd></div>
        <div className="estimate-total"><dt>Estimated total</dt><dd className="mono">{npr(total)}</dd></div>
      </dl>
      <button className="btn btn-primary" type="submit">Request to book</button>
      <p className="muted small">No payment until the venue confirms</p>
    </form>
  );
}
