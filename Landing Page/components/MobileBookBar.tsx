import NextOpen from "./NextOpen";
import { npr, type Venue } from "@/lib/venues";

export default function MobileBookBar({ venue }: { venue: Venue }) {
  return (
    <div className="book-bar">
      <div>
        <strong className="mono">{npr(venue.pricePerPlate)}</strong> <span className="muted">/ plate</span>
        <div><NextOpen slug={venue.slug} className="open-inline" /></div>
      </div>
      <a href="#book" className="btn btn-primary">Request to book</a>
    </div>
  );
}
