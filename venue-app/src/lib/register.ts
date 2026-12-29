import { HALVES, overlaps, type Half } from "@/shared/slots";
import type { CalendarBooking, CalendarData } from "./types";

// Reading the register: what is free, what is taken, and by whom. The server decides again when a booking is saved.

type Held = Pick<CalendarBooking, "status" | "hold_until">;

/** A hold that has run out stays on the list until someone deals with it, but its date is free again */
export const lapsed = (b: Held, today: string) => b.status === "tentative" && !!b.hold_until && b.hold_until < today;

/** The booking that stands in the way of this hall at this time, if there is one */
export function inTheWay(bookings: CalendarBooking[], day: string, hallId: number, shift: string, today: string, except?: number): CalendarBooking | undefined {
  return bookings.find((b) => b.event_date === day && b.hall_id === hallId && b.id !== except && !lapsed(b, today) && overlaps(b.shift, shift));
}

export type SlotState = "free" | "held" | "booked";
/** Morning and evening of one hall on one day */
export function halfStates(data: CalendarData, day: string, hallId: number): Record<Half, SlotState> {
  const state = (h: Half): SlotState => {
    const b = inTheWay(data.bookings, day, hallId, h, data.today);
    return !b ? "free" : b.status === "tentative" ? "held" : "booked";
  };
  return Object.fromEntries(HALVES.map((h) => [h, state(h)])) as Record<Half, SlotState>;
}

/** Days when no hall is left for this time of day */
export function fullDays(data: CalendarData, days: string[], shift: string, except?: number): Set<string> {
  const halls = data.halls.filter((h) => h.active);
  return new Set(halls.length ? days.filter((d) => halls.every((h) => inTheWay(data.bookings, d, h.id, shift, data.today, except))) : []);
}
