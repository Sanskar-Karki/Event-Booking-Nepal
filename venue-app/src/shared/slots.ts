// A hall can be sold twice a day: once for the morning, once for the evening. A whole-day booking takes both halves.
// The database refuses two bookings for the same half (db/migrations/006_booking.sql); the screens use this to show it first.

export const SHIFTS = ["Morning", "Evening", "Whole day"] as const;
export type Shift = (typeof SHIFTS)[number];
export type Half = "Morning" | "Evening";
export const HALVES: Half[] = ["Morning", "Evening"];

/** Other systems write the time in their own way. Anything unknown is kept as it was sent. */
export function readShift(text: string): string {
  const s = text.trim().toLowerCase().replace(/\s+/g, " ");
  if (s === "morning") return "Morning";
  if (s === "evening") return "Evening";
  return ["whole day", "full day", "day"].includes(s) ? "Whole day" : text.trim();
}

/** The halves of the day a booking takes. A time nobody wrote down takes both, so the hall is never sold twice by accident. */
export function halvesOf(shift: string): Half[] {
  return shift === "Morning" || shift === "Evening" ? [shift] : HALVES;
}
export const overlaps = (a: string, b: string): boolean => halvesOf(a).some((h) => halvesOf(b).includes(h));

/** "evening", "whole day", or nothing when the time is not known */
export const shiftWord = (shift: string): string => (shift ? shift.toLowerCase() : "time not set");

/** What the venue asks up front, to the nearest Rs 1,000 */
export const advanceOf = (total: number, advanceBp: number): number => Math.min(total, Math.round((total * advanceBp) / 10000 / 100000) * 100000);

/** The hall's price for a time of day. On a wedding date the venue's extra is added, to the nearest Rs 500. */
export function hallPrice(hall: { morning: number; evening: number; whole_day: number }, shift: string, weddingExtraBp = 0): number {
  const base = shift === "Morning" ? hall.morning : shift === "Evening" ? hall.evening : hall.whole_day;
  return weddingExtraBp ? Math.round((base * (10000 + weddingExtraBp)) / 10000 / 50000) * 50000 : base;
}
