import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, MapPin, Navigation, Star } from "lucide-react";
import BackLink from "@/components/guest/BackLink";
import Gallery from "@/components/guest/Gallery";
import Plan from "@/components/guest/Plan";
import PlanBar from "@/components/guest/PlanBar";
import ValleyMap from "@/components/guest/ValleyMap";
import VenueCard from "@/components/guest/VenueCard";
import { reviewsFor } from "@/lib/reviews";
import { site } from "@/lib/site";
import { SAMPLE_LISTINGS, count, directions, getVenue, npr, venues } from "@/lib/venues";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => venues.map((v) => ({ slug: v.slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const venue = getVenue((await params).slug);
  if (!venue) return {};
  const title = `${venue.name} in ${venue.area}, ${venue.city}`;
  return {
    title,
    description: `${venue.summary} For ${count(venue.capacity.min)} to ${count(venue.capacity.max)} guests, from ${npr(venue.pricePerPlate)} a plate.`,
    alternates: { canonical: `/venues/${venue.slug}` },
    openGraph: { title, description: venue.summary, images: [{ url: venue.photos[0].src, alt: venue.photos[0].alt }] },
    ...(SAMPLE_LISTINGS && { robots: { index: false } }),
  };
}

export default async function VenuePage({ params }: Props) {
  const venue = getVenue((await params).slug);
  if (!venue) notFound();
  const { min, max } = venue.capacity;
  const others = venues.filter((v) => v !== venue).sort((a, b) => Number(b.city === venue.city) - Number(a.city === venue.city) || b.rating - a.rating).slice(0, 3);
  const place = `${venue.area}, ${venue.city}`;

  return (
    <div className="wrap venue-page">
      <BackLink />
      <header className="venue-head">
        <h1 className="display">{venue.name}</h1>
        <p className="venue-meta">
          <a href="#reviews" className="link"><Star size={16} strokeWidth={1.5} aria-hidden className="star" />{venue.rating} from {count(venue.reviews)} reviews</a>
          <a href="#place" className="link"><MapPin size={16} strokeWidth={1.5} aria-hidden />{venue.type} in {place}</a>
        </p>
      </header>

      <Gallery photos={venue.photos} name={venue.name} />

      <div className="venue-body">
        <div className="venue-first">
          <dl className="facts">
            <div><dt>Guests</dt><dd>{count(min)} to {count(max)}</dd></div>
            <div><dt>A plate</dt><dd>{npr(venue.pricePerPlate)}</dd></div>
            <div><dt>Hall rent</dt><dd>{npr(venue.hallRent)}</dd></div>
          </dl>
          <section>
            <h2>About this venue</h2>
            <p>{venue.description}</p>
          </section>
        </div>

        <Plan venue={venue} />

        <div className="venue-rest">
          <section>
            <h2>Spaces</h2>
            <ul className="spaces">
              {venue.spaces.map((s) => <li key={s.name}><strong>{s.name}</strong><span className="muted">{s.kind}</span><span>up to {count(s.capacity)}</span></li>)}
            </ul>
          </section>
          <section>
            <h2>What it has</h2>
            <ul className="has">{venue.amenities.map((a) => <li key={a}><Check size={16} strokeWidth={1.5} aria-hidden />{a}</li>)}</ul>
          </section>
          <section>
            <h2>Good for</h2>
            <div className="chips">{venue.eventTypes.map((e) => <Link key={e} href={`/venues?city=all&event=${e}`} className="chip">{e}</Link>)}</div>
          </section>
          <section>
            <h2>House rules</h2>
            <ul className="rules">{venue.policies.map((p) => <li key={p}>{p}</li>)}</ul>
          </section>
        </div>
      </div>

      <div className="venue-more">
        <section id="reviews">
          <h2>Reviews</h2>
          {SAMPLE_LISTINGS && <p className="muted small">Examples, like this venue</p>}
          <ul className="reviews">
            {reviewsFor(venue).map((r) => (
              <li key={r.name}>
                <p className="stars"><span className="sr-only">{r.stars} out of 5</span>{Array.from({ length: 5 }, (_, i) => <Star key={i} size={16} strokeWidth={1.5} aria-hidden data-on={i < r.stars || undefined} />)}</p>
                <p>{r.text}</p>
                <p className="small"><strong>{r.name}</strong> <span className="muted">{r.event}, {r.when}</span></p>
              </li>
            ))}
          </ul>
        </section>
        <section id="place" className="place">
          <div>
            <h2>Where it is</h2>
            <p>{place}</p>
            <a className="btn btn-secondary" href={directions(venue)} target="_blank" rel="noopener noreferrer"><Navigation size={16} strokeWidth={1.5} aria-hidden />Directions</a>
          </div>
          <ValleyMap venue={venue} />
        </section>
      </div>

      <section className="others" aria-labelledby="others">
        <h2 id="others" className="display-sm">Other places to look at</h2>
        <div className="venue-grid">{others.map((v) => <VenueCard key={v.slug} venue={v} as="h3" />)}</div>
      </section>

      <PlanBar venue={venue} />
      <noscript><style>{".plan, .plan-bar { display: none !important; }"}</style></noscript>
      {!SAMPLE_LISTINGS && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "EventVenue",
          name: venue.name,
          description: venue.description,
          image: venue.photos.map((p) => p.src),
          url: `${site.url}/venues/${venue.slug}`,
          maximumAttendeeCapacity: max,
          address: { "@type": "PostalAddress", streetAddress: venue.area, addressLocality: venue.city, addressCountry: "NP" },
          aggregateRating: { "@type": "AggregateRating", ratingValue: venue.rating, reviewCount: venue.reviews },
        }) }} />
      )}
    </div>
  );
}
