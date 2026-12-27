export const site = {
  name: "Sewa",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  /** Where "Request a demo" emails go. */
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "hello@example.com",
  /** The venue app. Sign-in links stay hidden until this is set. */
  appUrl: process.env.NEXT_PUBLIC_APP_URL,
  description:
    "Discover and book party venues, or run your venue business with one app for bookings and accounting.",
};
