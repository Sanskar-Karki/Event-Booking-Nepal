import { Suspense } from "react";
import type { Metadata } from "next";
import VenueBrowser from "@/components/guest/VenueBrowser";
import VenueCard from "@/components/guest/VenueCard";
import { SAMPLE_LISTINGS, venues } from "@/lib/venues";

export const metadata: Metadata = {
  title: "Party palaces in Kathmandu, Lalitpur and Bhaktapur",
  description: "Banquet halls, rooftops, courtyards and farmhouses in the Kathmandu Valley, with photos, the price of a plate, the hall rent and the dates that are free.",
  alternates: { canonical: "/venues" },
};

export default function VenuesPage() {
  return (
    <div className="wrap list-page">
      <header className="list-head">
        <h1 className="display">Find a party palace in the Kathmandu Valley</h1>
        <p className="lead">Look at the photos, the price of a plate and the dates that are still free. You book with the venue itself.</p>
      </header>
      {/* Every venue is in the page itself, so search engines and people without JavaScript see them all */}
      <Suspense fallback={<><div className="finder finder-wait" /><div className="tools-wait" /><div className="venue-grid">{venues.map((v) => <VenueCard key={v.slug} venue={v} />)}</div></>}>
        <VenueBrowser venues={venues} />
      </Suspense>
      <noscript><style>{".finder-wait, .tools-wait { display: none; }"}</style></noscript>
      {SAMPLE_LISTINGS && <p className="muted small list-note">The venues shown here are examples. Real ones take their place as they join.</p>}
    </div>
  );
}
