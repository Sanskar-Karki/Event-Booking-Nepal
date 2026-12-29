import { VALLEY } from "@/lib/valley-geo";
import { CITIES, type City, type Venue } from "@/lib/venues";

// A flat drawing is exact enough for an area this small: one degree east is 0.885 of one degree north here.
const SQUASH = 0.885, SIZE = 1000;
const points = VALLEY.features.flatMap((f) => f.geometry.coordinates[0]);
const west = Math.min(...points.map((p) => p[0])), east = Math.max(...points.map((p) => p[0]));
const south = Math.min(...points.map((p) => p[1])), north = Math.max(...points.map((p) => p[1]));
const x = (lng: number) => Math.round((lng - west) * SQUASH * SIZE), y = (lat: number) => Math.round((north - lat) * SIZE);
const LABEL: Record<City, [number, number]> = { Kathmandu: [85.385, 27.765], Lalitpur: [85.345, 27.53], Bhaktapur: [85.455, 27.69] };

/** Where in the valley a venue is */
export default function ValleyMap({ venue }: { venue: Venue }) {
  return (
    <svg className="valley" viewBox={`-6 -6 ${x(east) + 12} ${y(south) + 12}`} role="img" aria-label={`${venue.area} in ${venue.city}, on a map of the Kathmandu Valley`}>
      {CITIES.map((c) => {
        const ring = VALLEY.features.find((f) => f.properties.city === c)!.geometry.coordinates[0];
        return <path key={c} data-here={c === venue.city || undefined} d={`M${ring.map(([lng, lat]) => `${x(lng)} ${y(lat)}`).join("L")}Z`} />;
      })}
      {CITIES.map((c) => <text key={c} data-here={c === venue.city || undefined} x={x(LABEL[c][0])} y={y(LABEL[c][1])}>{c}</text>)}
      <circle cx={x(venue.geo.lng)} cy={y(venue.geo.lat)} r="8" />
    </svg>
  );
}
