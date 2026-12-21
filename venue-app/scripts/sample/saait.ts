// Bibaha (marriage) saait dates for 2083 BS, stored as AD dates.
// Sources: merokalam.com (AD dates, all months) cross-checked against
// ashesh.com.np (BS days for Baisakh/Asar/Mangsir). BS labels are derived
// with the date converter. In production this list is maintained yearly.

export const SAAIT_DATES: string[] = [
  // Baisakh 2083
  "2026-04-20", "2026-04-21", "2026-05-05", "2026-05-06", "2026-05-07", "2026-05-08", "2026-05-13", "2026-05-14",
  // Asar 2083
  "2026-06-23", "2026-06-27", "2026-06-28", "2026-06-29", "2026-07-01", "2026-07-02", "2026-07-07",
  // Mangsir 2083
  "2026-11-25", "2026-11-26", "2026-12-02", "2026-12-03", "2026-12-05", "2026-12-10", "2026-12-11", "2026-12-12",
  // Magh 2083
  "2027-01-18", "2027-01-26", "2027-01-29", "2027-02-02", "2027-02-03", "2027-02-10",
  // Falgun 2083
  "2027-02-15", "2027-02-16", "2027-02-23", "2027-02-24", "2027-02-27", "2027-02-28", "2027-03-01", "2027-03-02",
  "2027-03-04", "2027-03-09", "2027-03-10", "2027-03-14",
];

const SET = new Set(SAAIT_DATES);

export function isSaait(iso: string): boolean {
  return SET.has(iso);
}
