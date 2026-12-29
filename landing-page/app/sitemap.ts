import type { MetadataRoute } from "next";
import { SAMPLE_LISTINGS, venues } from "@/lib/venues";
import { site } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["", "/venues", "/business", ...(SAMPLE_LISTINGS ? [] : venues.map((v) => `/venues/${v.slug}`))];
  return pages.map((p) => ({ url: site.url + p }));
}
