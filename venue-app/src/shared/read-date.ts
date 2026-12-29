import { addDays, bsMonthDays, bsToISO, daysBetween, FIRST_DAY, LAST_DAY, toBS } from "./dates";

// Dates as people type them: "15 magh", "magh 2083", "29 jan 2027", "2083-10-15", "tomorrow".

/** A day, or a whole BS month */
export interface FoundDate {
  day?: string;
  /** BS year and month, 1 = Baisakh */
  month: [year: number, month: number];
}

const BS = [["baisakh", "baishakh"], ["jestha", "jeth"], ["ashadh", "asadh", "asar"], ["shrawan", "sawan", "saun"], ["bhadra", "bhadau"], ["ashwin", "aswin", "asoj"], ["kartik", "kattik"], ["mangsir", "mansir", "marga"], ["poush", "paush", "push", "pus"], ["magh"], ["falgun", "phalgun", "phagun", "fagun"], ["chaitra", "chait"]];
const AD = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

const inside = (iso: string) => iso >= FIRST_DAY && iso <= LAST_DAY;
const near = <T extends { at: string }>(list: T[], today: string) => list.sort((a, b) => Math.abs(daysBetween(today, a.at)) - Math.abs(daysBetween(today, b.at)))[0];
const pad = (n: number) => String(n).padStart(2, "0");

function bsDay(y: number, m: number, d: number): string | null {
  if (y < 2057 || y > 2090 || m < 1 || m > 12 || d < 1 || (y === 2090 && m === 12) || d > bsMonthDays(y, m)) return null;
  const iso = bsToISO(y, m, d);
  return inside(iso) ? iso : null;
}
function adDay(y: number, m: number, d: number): string | null {
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  const real = m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
  return real && inside(iso) ? iso : null;
}
const asDay = (day: string): FoundDate => ({ day, month: [toBS(day).year, toBS(day).month] });

/** Every date the text could mean. Without a year, the one nearest to today. */
export function readDates(text: string, today: string): FoundDate[] {
  const t = text.trim().toLowerCase();
  const word = ({ today, tomorrow: addDays(today, 1), yesterday: addDays(today, -1) } as Record<string, string>)[t];
  if (word) return [asDay(word)];
  const full = t.match(/^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})$/);
  if (full) {
    // the year alone tells the two calendars apart
    const [y, m, d] = full.slice(1).map(Number);
    const day = y >= 2057 ? bsDay(y, m, d) : adDay(y, m, d);
    return day ? [asDay(day)] : [];
  }
  const parts = t.split(/[\s,./-]+/).filter(Boolean);
  const names = parts.filter((p) => /^[a-z]{3,}$/.test(p));
  const numbers = parts.filter((p) => /^\d+$/.test(p));
  const years = numbers.filter((n) => n.length === 4).map(Number);
  const days = numbers.filter((n) => n.length < 3).map(Number);
  if (names.length !== 1 || names.length + numbers.length !== parts.length || years.length > 1 || days.length > 1 || years.length + days.length !== numbers.length) return [];
  const [name] = names;
  const [year] = years;
  const [d] = days;
  const out: FoundDate[] = [];
  const now = toBS(today);

  const bm = BS.findIndex((all) => all.some((x) => x.startsWith(name))) + 1;
  if (bm && (!year || year >= 2057)) {
    const options = (year ? [year] : [now.year - 1, now.year, now.year + 1]).flatMap((y) => {
      const at = bsDay(y, bm, d ?? 1);
      return at ? [{ at, y }] : [];
    });
    const best = near(options, today);
    if (best) out.push(d ? asDay(best.at) : { month: [best.y, bm] });
  }
  const am = AD.findIndex((x) => x.startsWith(name)) + 1;
  if (am && (!year || year < 2057)) {
    const thisYear = Number(today.slice(0, 4));
    // a month on its own opens the BS month that begins in it, around the 15th
    const options = (year ? [year] : [thisYear - 1, thisYear, thisYear + 1]).flatMap((y) => {
      const at = adDay(y, am, d ?? 20);
      return at ? [{ at, y }] : [];
    });
    const best = near(options, today);
    if (best) out.push(d ? asDay(best.at) : { month: asDay(best.at).month });
  }
  return out;
}
