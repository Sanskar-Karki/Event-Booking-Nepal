"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowUpDown, Search as Glass, X } from "lucide-react";
import Select from "@/components/ui/Select";
import { isFreeOn } from "@/lib/availability";
import { addDays, bsShort, todayISO } from "@/lib/dates";
import { CITY_KEY, LIST_KEY, SORTS, listURL, readSearch, type Search, type Sort } from "@/lib/search";
import { EVENTS, count, isCity, type City, type Venue } from "@/lib/venues";
import CityMap from "./CityMap";
import Finder from "./Finder";
import VenueCard from "./VenueCard";

const SORT_OPTIONS = Object.entries(SORTS).map(([value, s]) => ({ value, label: s.label }));
const NOTHING = { date: "", slot: "", guests: 0, event: "", name: "" } as const;

export default function VenueBrowser({ venues }: { venues: Venue[] }) {
  const address = useSearchParams();
  const [search, setSearch] = useState(() => readSearch(address));
  const [map, setMap] = useState(false);
  // wait: the map is leaving, the list behind it is ready but not shown yet. enter: the list comes in.
  const [phase, setPhase] = useState<"" | "wait" | "enter">("");
  const root = useRef<HTMLDivElement>(null);
  const written = useRef<string | null>(null);
  const told = useRef<HTMLParagraphElement>(null);
  const timers = useRef<number[]>([]);

  const show = (next: Search) => {
    setSearch(next);
    const url = listURL(next);
    written.current = url;
    if (next.city) sessionStorage.setItem(CITY_KEY, next.city);
    sessionStorage.setItem(LIST_KEY, url);
    // Not a navigation: that would load the page again and stop the map in its flight.
    // Safari refuses more than 100 changes in half a minute; the list is right without it.
    try { window.history.replaceState(null, "", url); } catch {}
  };
  const update = (part: Partial<Search>) => show({ ...search, ...part });
  // For buttons that are gone once they are pressed: the sentence with the result takes the focus over
  const clear = (part: Partial<Search>) => { update(part); told.current?.focus({ preventScroll: true }); };

  // At the start, and when Back or Forward brings another address
  useEffect(() => {
    if (written.current === window.location.pathname + window.location.search) return;
    const asked = readSearch(address);
    const before = sessionStorage.getItem(CITY_KEY);
    if (!asked.city && !before) { setSearch(asked); setMap(true); return; }
    show({ ...asked, city: asked.city ?? (isCity(before) ? before : "all") });
  }, [address]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  // On a phone the kinds of event are one line that moves sideways: start with the chosen one in view
  useEffect(() => {
    const chosen = root.current?.querySelector<HTMLElement>(".events [aria-pressed='true']"), row = chosen?.parentElement;
    if (chosen && row) row.scrollLeft = chosen.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2;
  }, []);

  const later = (ms: number, run: () => void) => timers.current.push(window.setTimeout(run, ms));
  const choose = (city: City | "all", calm: boolean) => {
    update({ city });
    if (calm) return;
    setPhase("wait");
    later(720, () => setPhase("enter"));
    later(2100, () => setPhase(""));
  };
  // The map hands the focus to the field it filled in. An effect, because the page is locked until the map is really gone.
  const hadMap = useRef(false);
  useEffect(() => {
    if (hadMap.current && !map) root.current?.querySelector<HTMLElement>("[data-trigger]")?.focus({ preventScroll: true });
    hadMap.current = map;
  }, [map]);

  const { city, date, slot, guests, event, name, sort } = search;
  const words = name.trim().toLowerCase();
  const fits = venues.filter((v) =>
    (!city || city === "all" || v.city === city) &&
    (!event || v.eventTypes.includes(event)) &&
    v.capacity.max >= guests &&
    `${v.name} ${v.area} ${v.city} ${v.type}`.toLowerCase().includes(words));
  const list = fits.filter((v) => !date || isFreeOn(v.slug, date, slot || null)).sort(SORTS[sort].by);
  const taken = fits.length - list.length;
  const near = date && !list.length ? [-1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6, -7, 7].map((n) => addDays(date, n)).filter((d) => d >= todayISO() && fits.some((v) => isFreeOn(v.slug, d, slot || null))).slice(0, 4).sort() : [];

  const where = !city || city === "all" ? "the Kathmandu Valley" : city;
  const when = date && <><span className="keep">{bsShort(date)}</span>{slot && ` in the ${slot}`}</>;
  const filtered = !!(date || slot || guests || event || name);

  return (
    <div className="browser" data-phase={phase || undefined} ref={root}>
      {map && <CityMap venues={venues} onChoose={choose} onLeft={() => setMap(false)} />}

      <Finder search={search} onChange={update} onMap={() => setMap(true)} />

      <div className="events" role="group" aria-label="Kind of event">
        <button type="button" className="chip" aria-pressed={!event} onClick={() => update({ event: "" })}>All events</button>
        {EVENTS.map((e) => <button key={e} type="button" className="chip" aria-pressed={event === e} onClick={() => update({ event: event === e ? "" : e })}>{e}</button>)}
      </div>

      <div className="results">
        <p aria-live="polite" tabIndex={-1} ref={told}>
          {count(list.length)} {list.length === 1 ? "venue" : "venues"} in {where}
          {guests > 0 && ` for ${count(guests)} guests`}
          {when && <> free on {when}</>}
          {taken > 0 && list.length > 0 && <span className="muted">, {taken} more {taken === 1 ? "is" : "are"} taken</span>}
        </p>
        {filtered && <button type="button" className="link" onClick={() => clear(NOTHING)}><X size={16} strokeWidth={1.5} aria-hidden />Clear</button>}
        <div className="results-tools">
          <label className="name-field">
            <Glass size={16} strokeWidth={1.5} aria-hidden />
            <input type="search" placeholder="Name or area" aria-label="Name or area" value={name} onChange={(e) => update({ name: e.target.value })} />
          </label>
          <Select className="sort" caption="Sort" icon={<ArrowUpDown size={16} strokeWidth={1.5} aria-hidden />} value={sort} options={SORT_OPTIONS} onChange={(v) => update({ sort: v as Sort })} />
        </div>
      </div>

      {list.length > 0 ? (
        <div className="venue-grid">{list.map((v, i) => <VenueCard key={v.slug} venue={v} first={i < 3} date={date} slot={slot} guests={guests} />)}</div>
      ) : (
        <div className="nothing">
          <h2>{taken ? <>Everything that fits is taken on {when}</> : "No venue fits all of this"}</h2>
          {near.length > 0 && <p className="muted">These days are close to it, and there is something free</p>}
          <div className="actions">
            {near.map((d) => <button key={d} type="button" className="btn btn-secondary" onClick={() => clear({ date: d })}>{bsShort(d)}</button>)}
            {!near.length && <button type="button" className="btn btn-secondary" onClick={() => clear(taken ? { date: "" } : NOTHING)}>{taken ? "Show any date" : "Clear everything"}</button>}
          </div>
        </div>
      )}
    </div>
  );
}
