import Image from "next/image";
import Link from "next/link";
import { Star, Users } from "lucide-react";
import type { Slot } from "@/lib/availability";
import { venueURL } from "@/lib/search";
import { count, npr, type Venue } from "@/lib/venues";
import FreeTag from "./FreeTag";

export default function VenueCard({ venue, as: Name = "h2", first = false, date, slot, guests }: {
  venue: Venue;
  as?: "h2" | "h3";
  /** On the first screen, so its picture is not kept waiting */
  first?: boolean;
  /** What the guest is looking for goes along to the page of the venue */
  date?: string;
  slot?: Slot | "";
  guests?: number;
}) {
  const photo = venue.photos[0];
  return (
    <article className="venue-card">
      <div className="venue-card-photo">
        <Image src={photo.src} alt={photo.alt} fill loading={first ? "eager" : "lazy"} sizes="(max-width: 700px) 100vw, (max-width: 1080px) 50vw, 33vw" />
        <FreeTag slug={venue.slug} date={date} slot={slot} />
      </div>
      <div className="row-between">
        <Name><Link href={venueURL(venue.slug, { date, guests })}>{venue.name}</Link></Name>
        <span className="rating"><Star size={16} strokeWidth={1.5} aria-hidden /><span className="sr-only">Rated </span>{venue.rating}<span className="sr-only"> out of 5</span></span>
      </div>
      <p className="muted">{venue.type} in {venue.area}, {venue.city}</p>
      <div className="venue-card-facts">
        <span className="with-icon"><Users size={16} strokeWidth={1.5} aria-hidden />Up to {count(venue.capacity.max)}</span>
        <span><strong>{npr(venue.pricePerPlate)}</strong> <span className="muted">a plate</span></span>
      </div>
    </article>
  );
}
