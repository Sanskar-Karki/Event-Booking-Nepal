import type { MetadataRoute } from "next";
import { venues } from "@/lib/venues";
import { site } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: site.url, priority: 1 },
    { url: `${site.url}/venues`, priority: 0.9 },
    { url: `${site.url}/business`, priority: 0.8 },
    ...venues.map((v) => ({ url: `${site.url}/venues/${v.slug}`, priority: 0.7 })),
  ];
}
