// What a guest is looking for. It is kept in the address of the list, so it can be shared and survives a reload.
import { isSlot, type Slot } from "./availability";
import { isISODate, todayISO } from "./dates";
import { isCity, isEvent, type City, type EventKind, type Venue } from "./venues";

export const SORTS = {
  top: { label: "Top rated", by: (a: Venue, b: Venue) => b.rating - a.rating },
  low: { label: "Lowest price", by: (a: Venue, b: Venue) => a.pricePerPlate - b.pricePerPlate },
  high: { label: "Highest price", by: (a: Venue, b: Venue) => b.pricePerPlate - a.pricePerPlate },
  big: { label: "Most guests", by: (a: Venue, b: Venue) => b.capacity.max - a.capacity.max },
};
export type Sort = keyof typeof SORTS;

export type Search = {
  /** null: not chosen yet */
  city: City | "all" | null;
  date: string;
  slot: Slot | "";
  guests: number;
  event: EventKind | "";
  name: string;
  sort: Sort;
};

export const MOST_GUESTS = 5000;
const guestsIn = (s: string | null) => Math.min(MOST_GUESTS, Math.max(0, Math.floor(Number(s)) || 0));

/** Anything in the address that makes no sense, like a date that has passed, is left out */
export function readSearch(p: Pick<URLSearchParams, "get">): Search {
  const city = p.get("city"), date = p.get("date"), slot = p.get("time"), event = p.get("event"), sort = p.get("sort");
  return {
    city: isCity(city) || city === "all" ? city : null,
    date: isISODate(date) && date >= todayISO() ? date : "",
    slot: isSlot(slot) ? slot : "",
    guests: guestsIn(p.get("guests")),
    event: isEvent(event) ? event : "",
    name: p.get("name") ?? "",
    sort: sort && Object.hasOwn(SORTS, sort) ? (sort as Sort) : "top",
  };
}

const query = (parts: Record<string, string | number | null>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(parts)) if (v) q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
};

/** The address of the list with this search */
export const listURL = (s: Search) => `/venues${query({ city: s.city, date: s.date, time: s.slot, guests: s.guests, event: s.event, name: s.name.trim(), sort: s.sort === "top" ? null : s.sort })}`;
/** The address of one venue, with what the guest already said */
export const venueURL = (slug: string, s: Partial<Pick<Search, "date" | "guests">> = {}) => `/venues/${slug}${query({ date: s.date ?? "", guests: s.guests ?? 0 })}`;

/** Remembered until the tab is closed: the city, and the list as it was left */
export const CITY_KEY = "sewa-city";
export const LIST_KEY = "sewa-list";
