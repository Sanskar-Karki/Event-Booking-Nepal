import NepaliDate from "nepali-date-converter";

export function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function fromISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

export function todayISO(): string {
  return toISO(new Date());
}

export function formatAD(iso: string): string {
  return fromISO(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function formatADLong(iso: string): string {
  return fromISO(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

/** e.g. "13 Ashwin 2083" */
export function formatBS(iso: string): string {
  return NepaliDate.fromAD(fromISO(iso)).format("DD MMMM YYYY");
}

/** Nepali script, e.g. "१३ आश्विन २०८३" */
export function formatBSNepali(iso: string): string {
  return NepaliDate.fromAD(fromISO(iso)).format("DD MMMM YYYY", "np");
}

export function bsDay(d: Date): number {
  return NepaliDate.fromAD(d).getDate();
}

/** BS month label(s) spanned by an AD month, e.g. "Ashwin – Kartik 2083" */
export function bsMonthSpan(year: number, month: number): string {
  const first = NepaliDate.fromAD(new Date(year, month, 1));
  const last = NepaliDate.fromAD(new Date(year, month + 1, 0));
  const a = first.format("MMMM");
  const b = last.format("MMMM YYYY");
  return a === last.format("MMMM") ? b : `${a} – ${b}`;
}

/** BS year-month for grouping reports, e.g. { key: "2083-07", label: "Kartik 2083" } */
export function bsMonth(iso: string): { key: string; label: string } {
  const n = NepaliDate.fromAD(fromISO(iso));
  return { key: n.format("YYYY-MM"), label: n.format("MMMM YYYY") };
}
