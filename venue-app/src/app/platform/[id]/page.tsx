import type { Metadata } from "next";
import { VenueView } from "@/views/platform-venue";

export const metadata: Metadata = { title: "Venue" };
export default async function Page({ params }: PageProps<"/platform/[id]">) {
  return <VenueView id={(await params).id} />;
}
