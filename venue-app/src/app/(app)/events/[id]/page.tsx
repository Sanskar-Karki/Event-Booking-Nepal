import type { Metadata } from "next";
import { EventDetailView } from "@/views/events";

export const metadata: Metadata = { title: "Event" };
export default async function Page({ params }: PageProps<"/events/[id]">) {
  return <EventDetailView id={(await params).id} />;
}
