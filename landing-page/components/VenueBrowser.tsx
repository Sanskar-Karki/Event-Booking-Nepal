"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import VenueCard from "./VenueCard";
import CityMap from "./guest/CityMap";
import Select from "./ui/Select";
import SearchBar from "./guest/SearchBar";
import { CITY_KEY, useCity } from "./guest/city";
import type { Venue } from "@/lib/venues";
import { fmtDate, isFreeOn, isISODate, isSlot, slotLabel, todayISO } from "@/lib/availability";

const EVENTS = ["Any event", "Wedding", "Reception", "Birthday", "Corporate", "Pasni"];
const SORTS = {
  top: { label: "Top rated", fn: (a: Venue, b: Venue) => b.rating - a.rating },
  priceAsc: { label: "Price: low to high", fn: (a: Venue, b: Venue) => a.pricePerPlate - b.pricePerPlate },
  priceDesc: { label: "Price: high to low", fn: (a: Venue, b: Venue) => b.pricePerPlate - a.pricePerPlate },
  capacity: { label: "Most guests", fn: (a: Venue, b: Venue) => b.capacity.max - a.capacity.max },
} as const;
type SortKey = keyof typeof SORTS;
const SORT_OPTIONS = Object.entries(SORTS).map(([value, s]) => ({ value, label: s.label }));
const EVENT_OPTIONS = EVENTS.map((e) => ({ value: e, label: e }));

export default function VenueBrowser({ venues }: { venues: Venue[] }) {
  const sp = useSearchParams();
  const router = useRouter();
  const city = useCity();

  // The map always comes first: until the address names a city, or whenever ?pick=1 asks for it.
  const [showMap, setShowMap] = useState(false);
  // idle → hold (list hidden behind the leaving map, already filtered) → enter (list rises in)
  const [phase, setPhase] = useState<"idle" | "hold" | "enter">("idle");
  useEffect(() => { if (phase === "idle") setShowMap(sp.get("pick") === "1" || !sp.get("city")); }, [sp, phase]);

  const [q, setQ] = useState("");
  const [event, setEvent] = useState("Any event");
  const [sort, setSort] = useState<SortKey>("top");

  // Availability comes from the top bar, through the URL.
  const rawDate = sp.get("date");
  const date = isISODate(rawDate) && rawDate >= todayISO() ? rawDate : "";
  const slot = date && isSlot(sp.get("slot")) ? (sp.get("slot") as Parameters<typeof slotLabel>[0]) : null;
  const guests = Math.max(0, Number(sp.get("guests")) || 0);

  // Filter straight away, while the map still covers the list, so nothing jumps when it lifts.
  const choose = (c: string) => {
    setPhase("hold");
    window.setTimeout(() => setPhase("enter"), 720);
    sessionStorage.setItem(CITY_KEY, c);
    const next = new URLSearchParams(sp.toString());
    next.set("city", c);
    next.delete("pick");
    // Update the address without a navigation: a navigation would remount the page and restart the map flight.
    window.history.replaceState(null, "", `/venues?${next}`);
  };
  const done = () => {
    setShowMap(false);
    window.setTimeout(() => setPhase("idle"), 900);
  };

  const matches = venues.filter((v) => {
    const text = `${v.name} ${v.area} ${v.city} ${v.type} ${v.eventTypes.join(" ")}`.toLowerCase();
    return (
      text.includes(q.trim().toLowerCase()) &&
      (city === "all" || v.city === city) &&
      (event === "Any event" || v.eventTypes.some((t) => t.toLowerCase().includes(event.toLowerCase()))) &&
      (!guests || v.capacity.max >= guests)
    );
  });
  const list = (date ? matches.filter((v) => isFreeOn(v.slug, date, slot)) : matches).sort(SORTS[sort].fn);
  const booked = matches.length - list.length;

  const when = date ? `${fmtDate(date)}${slot ? `, ${slotLabel(slot).toLowerCase()}` : ""}` : "";
  const tag = date ? `Free ${fmtDate(date)}${slot ? ` · ${slotLabel(slot)}` : ""}` : undefined;
  const carry = new URLSearchParams();
  if (date) carry.set("date", date);
  if (slot) carry.set("slot", slot);
  if (guests) carry.set("guests", String(guests));

  const where = city === "all" ? "the Kathmandu Valley" : city;
  const filtered = q || event !== "Any event";
  const reset = () => { setQ(""); setEvent("Any event"); };
  const clearWhen = () => router.replace(`/venues?city=${city}`, { scroll: false });

  return (
    <div className={phase === "hold" ? "is-holding" : phase === "enter" ? "is-entering" : undefined}>
      {showMap && <CityMap venues={venues} onChoose={choose} onPick={done} />}

      <div className="finder">
        <label className="field field-search">
          <Search size={16} strokeWidth={1.5} aria-hidden />
          <input type="search" placeholder={`Search venues in ${city === "all" ? "the valley" : city}`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search venues" />
        </label>
        <SearchBar />
      </div>

      <div className="result-row">
        <p className="muted" aria-live="polite">
          <span className="mono">{list.length}</span> {list.length === 1 ? "venue" : "venues"} in {where}
          {guests ? <> for {guests} guests</> : null}
          {date ? <> free on {when}</> : null}
          {booked > 0 && <span className="result-booked"> · {booked} already booked</span>}
        </p>
        <div className="result-tools">
          {(filtered || date || guests) ? (
            <button type="button" className="link-btn with-icon" onClick={() => { reset(); if (date || guests) clearWhen(); }}>
              <X size={14} strokeWidth={1.5} aria-hidden />Clear filters
            </button>
          ) : null}
          <Select className="dd-inline" caption="Event" value={event} onChange={setEvent} options={EVENT_OPTIONS} aria-label="Event type" align="end" />
          <Select className="dd-inline" caption="Sort" value={sort} onChange={(v) => setSort(v as SortKey)} options={SORT_OPTIONS} aria-label="Sort venues" align="end" />
        </div>
      </div>

      <div className="grid">
        {list.map((v, i) => <VenueCard key={v.slug} venue={v} priority={i < 4} tag={tag} query={carry.toString()} />)}
      </div>
      {list.length === 0 && (
        <div className="empty">
          <p>{date && matches.length ? `Every venue that fits is booked on ${when}` : `No venues match these filters in ${where}`}</p>
          <button type="button" className="btn btn-secondary" onClick={() => { reset(); clearWhen(); }}>Clear filters</button>
        </div>
      )}
    </div>
  );
}
