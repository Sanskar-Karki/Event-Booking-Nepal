import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, ExternalLink, MapPin, Star } from "lucide-react";
import BookingForm from "@/components/BookingForm";
import Gallery from "@/components/Gallery";
import MobileBookBar from "@/components/MobileBookBar";
import VenueCard from "@/components/VenueCard";
import { getVenue, npr, venues } from "@/lib/venues";
import { reviewsFor } from "@/lib/reviews";
import { site } from "@/lib/site";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return venues.map((v) => ({ slug: v.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const venue = getVenue((await params).slug);
  if (!venue) return {};
  const title = `${venue.name}, ${venue.area} ${venue.city}`;
  return {
    title,
    description: `${venue.summary} ${venue.capacity.min}–${venue.capacity.max} guests, from ${npr(venue.pricePerPlate)} per plate.`,
    alternates: { canonical: `/venues/${venue.slug}` },
    openGraph: { title, description: venue.summary, images: [{ url: venue.images[0] }] },
  };
}

export default async function VenuePage({ params }: Props) {
  const venue = getVenue((await params).slug);
  if (!venue) notFound();

  const reviews = reviewsFor(venue.slug);
  const similar = venues
    .filter((v) => v.slug !== venue.slug)
    .sort((a, b) => Number(b.city === venue.city) - Number(a.city === venue.city) || b.rating - a.rating)
    .slice(0, 4);
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${venue.name} ${venue.area} ${venue.city} Nepal`)}`;

  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "EventVenue",
      name: venue.name,
      description: venue.description,
      image: venue.images,
      url: `${site.url}/venues/${venue.slug}`,
      maximumAttendeeCapacity: venue.capacity.max,
      address: { "@type": "PostalAddress", addressLocality: venue.city, streetAddress: venue.area, addressCountry: "NP" },
      aggregateRating: { "@type": "AggregateRating", ratingValue: venue.rating, reviewCount: venue.reviews },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Venues", item: `${site.url}/venues` },
        { "@type": "ListItem", position: 2, name: venue.name, item: `${site.url}/venues/${venue.slug}` },
      ],
    },
  ];

  return (
    <article className="wrap page">
      <nav aria-label="Breadcrumb" className="crumbs">
        <Link href="/venues">All venues</Link> / <span>{venue.name}</span>
      </nav>

      <header className="venue-head">
        <h1 className="display">{venue.name}</h1>
        <p className="venue-meta">
          <a href="#reviews" className="with-icon"><Star size={16} strokeWidth={1.5} aria-hidden /> {venue.rating} <span className="muted">({venue.reviews} reviews)</span></a>
          <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="with-icon muted link"><MapPin size={16} strokeWidth={1.5} aria-hidden /> {venue.area}, {venue.city}</a>
          <span className="muted">{venue.type}</span>
        </p>
      </header>

      <Gallery images={venue.images} name={venue.name} />

      <div className="venue-layout">
        <div className="venue-info">
          <dl className="stats">
            <div><dt>Max guests</dt><dd className="mono">{venue.capacity.max}</dd></div>
            <div><dt>Per plate</dt><dd className="mono">{npr(venue.pricePerPlate)}</dd></div>
            <div><dt>Hall rent</dt><dd className="mono">{npr(venue.hallRent)}</dd></div>
            <div><dt>Spaces</dt><dd className="mono">{venue.spaces.length}</dd></div>
          </dl>

          <section>
            <h2>About this venue</h2>
            <p>{venue.description}</p>
          </section>

          <section>
            <h2>Spaces</h2>
            <table className="table">
              <thead><tr><th>Space</th><th>Type</th><th className="num">Guests</th></tr></thead>
              <tbody>
                {venue.spaces.map((s) => (
                  <tr key={s.name}><td>{s.name}</td><td>{s.kind}</td><td className="mono num">{s.capacity}</td></tr>
                ))}
              </tbody>
            </table>
          </section>

          <section>
            <h2>Amenities</h2>
            <ul className="amenities">{venue.amenities.map((a) => <li key={a}>{a}</li>)}</ul>
          </section>

          <section>
            <h2>Good for</h2>
            <ul className="chips">{venue.eventTypes.map((a) => <li key={a}>{a}</li>)}</ul>
          </section>

          <section>
            <h2>Policies</h2>
            <ul className="policy-list">{venue.policies.map((p) => <li key={p}><Check size={16} strokeWidth={1.5} aria-hidden />{p}</li>)}</ul>
          </section>

          <section id="reviews">
            <div className="row-between">
              <h2>Reviews</h2>
              <span className="with-icon rating-big"><Star size={18} strokeWidth={1.5} aria-hidden /> {venue.rating} <span className="muted">· {venue.reviews} reviews</span></span>
            </div>
            <ul className="reviews">
              {reviews.map((r) => (
                <li key={r.name}>
                  <div className="review-head">
                    <span className="avatar" aria-hidden>{r.name.split(" ").map((w) => w[0]).join("")}</span>
                    <div>
                      <strong>{r.name}</strong>
                      <span className="muted">{r.event} · {r.date}</span>
                    </div>
                    <span className="review-stars" aria-label={`${r.rating} out of 5`}>
                      {Array.from({ length: 5 }, (_, k) => <Star key={k} size={14} strokeWidth={1.5} className={k < r.rating ? "on" : ""} aria-hidden />)}
                    </span>
                  </div>
                  <p>{r.text}</p>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <div className="row-between">
              <h2>Location</h2>
              <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="with-icon link">Open in Google Maps <ExternalLink size={14} strokeWidth={1.5} aria-hidden /></a>
            </div>
            <p>{venue.area}, {venue.city}, Nepal</p>
          </section>
        </div>

        <aside className="venue-aside" id="book">
          <BookingForm venue={venue} />
        </aside>
      </div>

      <section className="similar" aria-labelledby="similar-title">
        <div className="row-between">
          <h2 id="similar-title" className="display-sm">Similar venues</h2>
          <Link href="/venues" className="link">See all venues</Link>
        </div>
        <div className="grid">
          {similar.map((v) => <VenueCard key={v.slug} venue={v} />)}
        </div>
      </section>

      <MobileBookBar venue={venue} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
    </article>
  );
}
