import NepaliDateImport from "nepali-date-converter";

// nepali-date-converter ships CommonJS; under plain Node the class sits on .default
const NepaliDate = ((NepaliDateImport as unknown as { default?: typeof NepaliDateImport }).default ?? NepaliDateImport) as typeof NepaliDateImport;

// Dates travel as ISO "yyyy-mm-dd" (AD). BS is derived for display and for accounting months.

export const BS_MONTHS = ["Baisakh", "Jestha", "Ashadh", "Shrawan", "Bhadra", "Ashwin", "Kartik", "Mangsir", "Poush", "Magh", "Falgun", "Chaitra"] as const;

/** The days every screen can show. The BS tables end with the year 2090, and a month needs the one after it to know its length. */
export const FIRST_DAY = "2000-01-01";
export const LAST_DAY = "2034-03-13";

const pad = (n: number) => String(n).padStart(2, "0");
export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function fromISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(iso: string, n: number): string {
  const d = fromISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}
/** "1 day", "5 days" */
export const daysText = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
/** "today", "yesterday", "5 days ago" */
export const ago = (n: number) => (n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`);
/** "today", "tomorrow", "in 5 days" */
export const inDays = (n: number) => (n <= 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);
/** Past this many days after the event, what is left counts as late. As in the Mandap demo: from the day after. */
export const CUSTOMER_LATE_DAYS = 0;
/** Whole days from a to b */
export const daysBetween = (a: string, b: string) => Math.round((Date.UTC(...ymd(b)) - Date.UTC(...ymd(a))) / 864e5);
const ymd = (iso: string): [number, number, number] => {
  const [y, m, d] = iso.split("-").map(Number);
  return [y, m - 1, d];
};

/** Today in Nepal, whatever the server's own timezone is */
export const todayNepal = (now = new Date()): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(now);

export interface BSDate {
  year: number;
  month: number; // 1–12, 1 = Baisakh
  day: number;
}
export function toBS(iso: string): BSDate {
  const n = NepaliDate.fromAD(fromISO(iso));
  return { year: n.getYear(), month: n.getMonth() + 1, day: n.getDate() };
}
export const bsToISO = (y: number, m: number, d: number): string => toISO(new NepaliDate(y, m - 1, d).toJsDate());

/** "27 Mangsir 2083" */
export function formatBS(iso: string): string {
  const b = toBS(iso);
  return `${b.day} ${BS_MONTHS[b.month - 1]} ${b.year}`;
}
/** "27 Mangsir" */
export function formatBSShort(iso: string): string {
  const b = toBS(iso);
  return `${b.day} ${BS_MONTHS[b.month - 1]}`;
}
/** "12 Dec 2026" */
export const formatAD = (iso: string) => fromISO(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** "Saturday 12 December 2026" */
export const formatADLong = (iso: string) => fromISO(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** "Sunday" */
export const weekday = (iso: string, style: "long" | "short" = "long") => fromISO(iso).toLocaleDateString("en-GB", { weekday: style });
/** "Dec 2026 – Jan 2027", or "Jan – Feb 2027" inside one year */
export function adSpan(from: string, to: string): string {
  const [a, b] = [fromISO(from), fromISO(to)];
  const same = a.getFullYear() === b.getFullYear();
  return `${a.toLocaleDateString("en-GB", { month: "short", ...(same ? {} : { year: "numeric" }) })} – ${b.toLocaleDateString("en-GB", { month: "short", year: "numeric" })}`;
}

export const nextBSMonth = (y: number, m: number): [number, number] => (m === 12 ? [y + 1, 1] : [y, m + 1]);
export const prevBSMonth = (y: number, m: number): [number, number] => (m === 1 ? [y - 1, 12] : [y, m - 1]);
export const bsMonthDays = (y: number, m: number): number => {
  const [ny, nm] = nextBSMonth(y, m);
  return daysBetween(bsToISO(y, m, 1), bsToISO(ny, nm, 1));
};

/** Nepal's fiscal year starts on 1 Shrawan. Returns the BS year it starts in. */
export function fiscalYearStart(iso: string): number {
  const b = toBS(iso);
  return b.month >= 4 ? b.year : b.year - 1;
}
export const fiscalYearLabel = (startYear: number) => `${startYear}/${pad((startYear + 1) % 100)}`;

export interface PeriodRow {
  key: string;
  label: string;
  fiscalYear: string;
  start: string;
  end: string;
}
/** The 12 BS months of a fiscal year with their AD start and end dates */
export function fiscalMonths(startYear: number): PeriodRow[] {
  const rows: PeriodRow[] = [];
  let [y, m] = [startYear, 4];
  for (let i = 0; i < 12; i++) {
    const [ny, nm] = nextBSMonth(y, m);
    rows.push({ key: `${y}-${pad(m)}`, label: `${BS_MONTHS[m - 1]} ${y}`, fiscalYear: fiscalYearLabel(startYear), start: bsToISO(y, m, 1), end: addDays(bsToISO(ny, nm, 1), -1) });
    [y, m] = [ny, nm];
  }
  return rows;
}
