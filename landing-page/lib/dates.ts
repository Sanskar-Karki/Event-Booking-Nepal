// Dates on the guest side. A day is an ISO date everywhere in the code and in the address (2027-01-02).
// People see the Nepali date first and the English one beside it.

export const BS_MONTHS = ["Baisakh", "Jestha", "Ashadh", "Shrawan", "Bhadra", "Ashwin", "Kartik", "Mangsir", "Poush", "Magh", "Falgun", "Chaitra"] as const;
const AD_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// How long each Nepali month is. There is no formula: the lengths are set year by year, and these are the ones
// the venue app uses. Add the next years here before 2089 ends.
const FIRST_YEAR = 2082;
const FIRST_DAY = "2025-04-14"; // 1 Baisakh 2082
const LENGTHS = [
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2082
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2083
  [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30], // 2084
  [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30], // 2085
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], // 2086
  [31, 31, 32, 31, 31, 31, 30, 30, 29, 30, 30, 30], // 2087
  [30, 31, 32, 32, 30, 31, 30, 30, 29, 30, 30, 30], // 2088
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], // 2089
];

const DAY = 864e5;
const toNum = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY;
const toISO = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

export const isISODate = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toNum(s)) && toISO(toNum(s)) === s;
/** Today in Nepal, wherever the reader's clock is set */
export const todayISO = () => new Date(Date.now() + 5.75 * 36e5).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => toISO(toNum(iso) + n);
export const daysBetween = (from: string, to: string) => toNum(to) - toNum(from);
/** 0 = Sunday, 6 = Saturday */
export const weekday = (iso: string) => (toNum(iso) + 4) % 7;

/** Every month of the table with its first day, counted from the first */
export type Month = { y: number; m: number; first: string; days: number };
const MONTHS: Month[] = [];
{
  let first = FIRST_DAY;
  LENGTHS.forEach((year, i) => year.forEach((days, m) => { MONTHS.push({ y: FIRST_YEAR + i, m: m + 1, first, days }); first = addDays(first, days); }));
}
/** The Nepali month a day is in. Days outside the table fall into its first or last month. */
export const monthOf = (iso: string): Month => MONTHS.findLast((x) => x.first <= iso) ?? MONTHS[0];
/** The month some months before or after, if the table has it */
export const monthFrom = (month: Month, n: number): Month | undefined => MONTHS[MONTHS.findIndex((x) => x.first === month.first) + n];
export const daysOf = (month: Month) => Array.from({ length: month.days }, (_, i) => addDays(month.first, i));
export const bsDay = (iso: string) => daysBetween(monthOf(iso).first, iso) + 1;

/** "Poush 2083" */
export const monthName = (month: Month) => `${BS_MONTHS[month.m - 1]} ${month.y}`;
/** "Dec 2026 – Jan 2027", the English months a Nepali month lies in */
export function monthNameAD(month: Month) {
  const last = addDays(month.first, month.days - 1);
  const [a, b] = [month.first, last].map((d) => ({ m: AD_MONTHS[+d.slice(5, 7) - 1], y: d.slice(0, 4) }));
  return a.y === b.y ? `${a.m} – ${b.m} ${b.y}` : `${a.m} ${a.y} – ${b.m} ${b.y}`;
}
/** "2 Jan" */
export const adShort = (iso: string) => `${+iso.slice(8, 10)} ${AD_MONTHS[+iso.slice(5, 7) - 1]}`;
/** "Sat 19 Poush" */
export const bsShort = (iso: string) => `${WEEKDAYS[weekday(iso)].slice(0, 3)} ${bsDay(iso)} ${BS_MONTHS[monthOf(iso).m - 1]}`;
/** "Saturday 19 Poush" */
export const bsLong = (iso: string) => `${WEEKDAYS[weekday(iso)]} ${bsDay(iso)} ${BS_MONTHS[monthOf(iso).m - 1]}`;
