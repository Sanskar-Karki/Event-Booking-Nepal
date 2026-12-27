import Image from "next/image";
import Link from "next/link";
import { Star, Users } from "lucide-react";
import NextOpen from "./NextOpen";
import { npr, type Venue } from "@/lib/venues";

type Props = {
  venue: Venue;
  priority?: boolean;
  /** Replaces "Next open" when the guest has searched a date, e.g. "Free Sat 19 Dec · Evening". */
  tag?: string;
  /** Carries the searched date, time and guests through to the booking form. */
  query?: string;
};

export default function VenueCard({ venue, priority = false, tag, query }: Props) {
  return (
    <Link href={`/venues/${venue.slug}${query ? `?${query}` : ""}`} className="venue-card">
      <div className="venue-card-img">
        <Image
          src={venue.images[0]}
          alt={`${venue.name} in ${venue.area}, ${venue.city}`}
          fill
          sizes="(max-width: 640px) 100vw, (max-width: 1100px) 50vw, (max-width: 1600px) 33vw, 25vw"
          priority={priority}
        />
        {tag
          ? <span className="open-tag is-free"><span className="dot" aria-hidden />{tag}</span>
          : <NextOpen slug={venue.slug} className="open-tag" />}
      </div>
      <div className="venue-card-body">
        <div className="row-between">
          <h3>{venue.name}</h3>
          <span className="rating" aria-label={`Rated ${venue.rating} out of 5`}>
            <Star size={14} strokeWidth={1.5} aria-hidden /> {venue.rating}
          </span>
        </div>
        <p className="muted">{venue.type} · {venue.area}, {venue.city}</p>
        <div className="row-between venue-card-meta">
          <span className="muted with-icon"><Users size={16} strokeWidth={1.5} aria-hidden /> Up to {venue.capacity.max}</span>
          <span><strong className="mono">{npr(venue.pricePerPlate)}</strong><span className="muted"> / plate</span></span>
        </div>
      </div>
    </Link>
  );
}
