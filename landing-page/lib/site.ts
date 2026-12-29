// Set these where the site is hosted (or in landing-page/.env.local while you work on it).
const local = process.env.NODE_ENV === "development";

export const site = {
  name: "Sewa",
  /** NEXT_PUBLIC_SITE_URL: the public address of this site, for search engines and shared links */
  url: process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") || "http://localhost:3000",
  /** NEXT_PUBLIC_CONTACT_EMAIL: where "Request a demo" goes */
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || "hello@example.com",
  /** NEXT_PUBLIC_APP_URL: the venue app. Without it the live site has no "Open an account" and no "Sign in". */
  appUrl: process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") || (local ? "http://localhost:3400" : undefined),
  description: "See party palaces in the Kathmandu Valley with photos, prices and free dates. For owners: one app for bookings and accounts.",
};

/** An email that already says what it is about */
export const demo = { href: `mailto:${site.contactEmail}?subject=${encodeURIComponent("Demo of Sewa for Business")}`, label: "Request a demo" };
/** What an owner does next: open an account alone, or write to us while the address of the app is not set */
export const start = site.appUrl ? { href: `${site.appUrl}/signup`, label: "Open an account" } : demo;
