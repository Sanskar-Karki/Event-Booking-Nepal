import type { Metadata } from "next";
import { EventsView } from "@/views/events";

export const metadata: Metadata = { title: "Bookings" };
export default function Page() {
  return <EventsView />;
}
