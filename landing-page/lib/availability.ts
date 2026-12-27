// Availability for the guest side.
// SAMPLE DATA: whether a slot is free comes from a fixed hash of venue, date and slot, so it is
// stable across visits. Replace isFree() with a lookup of real bookings from the owner app before launch.

export const SLOTS = [
  { value: "morning", label: "Morning", hint: "8 am – 12 pm" },
  { value: "afternoon", label: "Afternoon", hint: "12 – 4 pm" },
  { value: "evening", label: "Evening", hint: "5 – 10 pm" },
] as const;
export type Slot = (typeof SLOTS)[number]["value"];
export const isSlot = (s: string | null | undefined): s is Slot => SLOTS.some((x) => x.value === s);
export const slotLabel = (s: Slot) => SLOTS.find((x) => x.value === s)!.label;

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const toISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const fromISO = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const isISODate = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(fromISO(s).getTime());
export const todayISO = () => toISO(new Date());
export const addDays = (iso: string, n: number) => { const d = fromISO(iso); d.setDate(d.getDate() + n); return toISO(d); };
/** "Sat 19 Dec" */
export const fmtDate = (iso: string) => { const d = fromISO(iso); return `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]}`; };

const pct = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) % 100;
};

/** Is this venue free on this date and slot? Dates in the past are never free. */
export function isFree(slug: string, date: string, slot: Slot): boolean {
  const days = Math.round((fromISO(date).getTime() - fromISO(todayISO()).getTime()) / 864e5);
  if (days < 0) return false;
  // Near dates and Saturday evenings fill up first.
  let busy = days < 7 ? 70 : days < 30 ? 45 : 25;
  const wd = fromISO(date).getDay();
  if (wd === 6) busy += 20;
  if (wd === 5) busy += 10;
  if (slot === "evening") busy += 10;
  if (slot === "morning") busy -= 10;
  return pct(`${slug}|${date}|${slot}`) >= busy;
}

/** Free in this slot, or in any slot when none is given. */
export const isFreeOn = (slug: string, date: string, slot?: Slot | null) =>
  slot ? isFree(slug, date, slot) : SLOTS.some((s) => isFree(slug, date, s.value));

/** The next date with a free evening, the slot most parties want. */
export function nextOpen(slug: string): string {
  let d = todayISO();
  for (let i = 0; i < 365; i++, d = addDays(d, 1)) if (isFree(slug, d, "evening")) return d;
  return d;
}
