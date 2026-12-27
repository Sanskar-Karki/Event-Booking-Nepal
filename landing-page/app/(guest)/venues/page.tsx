import { Suspense } from "react";
import type { Metadata } from "next";
import VenueBrowser from "@/components/VenueBrowser";
import VenueCard from "@/components/VenueCard";
import { venues } from "@/lib/venues";

export const metadata: Metadata = {
  title: "Party venues in Kathmandu, Lalitpur and Bhaktapur",
  description: "Compare banquet halls, rooftops, courtyards and farmhouses in the Kathmandu Valley by price per plate and capacity, then request a booking.",
  alternates: { canonical: "/venues" },
};

export default function VenuesPage() {
  return (
    <section className="wrap venues-page">
      <h1 className="sr-only">Party venues in Kathmandu, Lalitpur and Bhaktapur</h1>
      {/* The static HTML lists every venue, so search engines and no-JS visitors see them all. */}
      <Suspense fallback={<div className="grid">{venues.map((v) => <VenueCard key={v.slug} venue={v} />)}</div>}>
        <VenueBrowser venues={venues} />
      </Suspense>
    </section>
  );
}
