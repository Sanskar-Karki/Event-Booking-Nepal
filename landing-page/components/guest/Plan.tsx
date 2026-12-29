"use client";

import { useRef, useState } from "react";
import { Phone } from "lucide-react";
import Month from "@/components/ui/Month";
import { isFree, nextFree } from "@/lib/availability";
import { adShort, bsLong, bsShort } from "@/lib/dates";
import { readSearch, venueURL } from "@/lib/search";
import { count, npr, type Venue } from "@/lib/venues";
import { Stepper } from "./Finder";
import Share from "./Share";
import { useInBrowser } from "./useInBrowser";

/** When the venue is free and about what it costs. Nothing is booked here: that happens between the guest and the venue. */
export default function Plan({ venue }: { venue: Venue }) {
  return (
    <aside className="plan" id="dates" aria-label="Free dates and price">
      {useInBrowser() ? <Inside venue={venue} /> : <div className="plan-wait" />}
    </aside>
  );
}

function Inside({ venue }: { venue: Venue }) {
  const { min, max } = venue.capacity;
  const [{ date, guests }, set] = useState(() => {
    const asked = readSearch(new URLSearchParams(window.location.search));
    return { date: asked.date, guests: Math.min(max, Math.max(min, asked.guests || 200)) };
  });
  const words = useRef<HTMLDivElement>(null);
  // The address keeps what was chosen, so the page can be shared or loaded again with it
  const change = (part: { date?: string; guests?: number }) => {
    const next = { date, guests, ...part };
    set(next);
    try { window.history.replaceState(null, "", venueURL(venue.slug, next)); } catch {}
  };

  const { slug } = venue;
  const free = (day: string) => ({ morning: isFree(slug, day, "morning"), evening: isFree(slug, day, "evening") });
  const day = (iso: string) => {
    const f = free(iso);
    return {
      mark: <span className="day-halves" aria-hidden><i data-taken={!f.morning || undefined} /><i data-taken={!f.evening || undefined} /></span>,
      words: f.morning && f.evening ? "free all day" : f.morning ? "only the morning is free" : f.evening ? "only the evening is free" : "taken",
    };
  };
  const chosen = date ? free(date) : null;
  const next = date ? null : nextFree(slug, "evening");
  const food = guests * venue.pricePerPlate;

  return (
    <>
      <section className="plan-part">
        <h2>Free dates</h2>
        <Month value={date} onPick={(d) => change({ date: d })} day={day} />
        <p className="plan-key" aria-hidden>
          <span><i />Free</span><span><i data-taken />Taken</span><span className="muted">Left is the morning, right the evening</span>
        </p>
        <div className="plan-day" aria-live="polite" tabIndex={-1} ref={words}>
          {chosen ? (
            <>
              <p><strong>{bsLong(date)}</strong> <span className="muted">{adShort(date)}</span></p>
              <dl>
                {(["morning", "evening"] as const).map((s) => <div key={s}><dt>{s === "morning" ? "Morning" : "Evening"}</dt><dd data-free={chosen[s] || undefined}>{chosen[s] ? "Free" : "Taken"}</dd></div>)}
              </dl>
            </>
          ) : (
            <p className="muted">Choose a day to see it in words.{next && <> The next free evening is <button type="button" className="text-btn" onClick={() => { change({ date: next }); words.current?.focus({ preventScroll: true }); }}>{bsShort(next)}</button></>}</p>
          )}
        </div>
      </section>

      <section className="plan-part">
        <h2>Estimated cost</h2>
        <div className="row-between">
          <span>Guests <small className="muted">{count(min)} to {count(max)}</small></span>
          <Stepper value={guests} min={min} max={max} label="Guests" empty="0" onChange={(n) => change({ guests: Math.min(max, n) })} />
        </div>
        <dl className="sum">
          <div><dt>{count(guests)} × {npr(venue.pricePerPlate)} a plate</dt><dd>{npr(food)}</dd></div>
          <div><dt>Hall rent</dt><dd>{npr(venue.hallRent)}</dd></div>
          <div className="sum-total"><dt>Together</dt><dd>{npr(food + venue.hallRent)}</dd></div>
        </dl>
      </section>

      <div className="plan-part">
        <div className="plan-actions">
          {venue.phone && <a className="btn btn-primary" href={`tel:${venue.phone.replace(/[^+\d]/g, "")}`}><Phone size={16} strokeWidth={1.5} aria-hidden />Call {venue.phone}</a>}
          <Share title={venue.name} text={date ? `${venue.name}, ${bsLong(date)} (${adShort(date)})` : venue.name} />
        </div>
        <p className="muted small">Nothing is booked here. The venue confirms the date and the price with you.</p>
      </div>
    </>
  );
}
