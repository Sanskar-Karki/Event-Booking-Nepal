// When a venue is free, for the guest side.
// SAMPLE DATA: isFree() works from a fixed sum of venue, date and time, so the answer is the same on every visit.
// Before launch, replace it with the real bookings from the venue app.
import { addDays, daysBetween, todayISO, weekday } from "./dates";

/** A hall is given twice a day, as in the venue app */
export const SLOTS = [
  { value: "morning", label: "Morning" },
  { value: "evening", label: "Evening" },
] as const;
export type Slot = (typeof SLOTS)[number]["value"];
export const isSlot = (s: string | null | undefined): s is Slot => SLOTS.some((x) => x.value === s);

/** How far ahead guests can look */
export const DAYS_AHEAD = 365;

const pct = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) % 100;
};

/** Is this venue free on this date at this time? A day that has passed is never free. */
export function isFree(slug: string, date: string, slot: Slot): boolean {
  const days = daysBetween(todayISO(), date);
  if (days < 0) return false;
  // The next days, Saturdays and evenings fill up first
  let busy = days < 7 ? 65 : days < 30 ? 45 : 25;
  if (weekday(date) === 6) busy += 20;
  if (weekday(date) === 5) busy += 10;
  busy += slot === "evening" ? 10 : -10;
  return pct(`${slug}|${date}|${slot}`) >= busy;
}

/** Free at this time, or at any time when none is given */
export const isFreeOn = (slug: string, date: string, slot?: Slot | null) => (slot ? isFree(slug, date, slot) : SLOTS.some((s) => isFree(slug, date, s.value)));

/** The next date that is free at this time, from tomorrow on: today is too late to plan a party for */
export function nextFree(slug: string, slot: Slot): string | null {
  for (let i = 1; i < DAYS_AHEAD; i++) {
    const day = addDays(todayISO(), i);
    if (isFree(slug, day, slot)) return day;
  }
  return null;
}
