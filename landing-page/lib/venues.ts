export const CITIES = ["Kathmandu", "Lalitpur", "Bhaktapur"] as const;
export type City = (typeof CITIES)[number];
export const isCity = (c: string | null | undefined): c is City => !!c && (CITIES as readonly string[]).includes(c);

/** What people celebrate. Venues and the filter on the list use the same words. */
export const EVENTS = ["Wedding", "Reception", "Engagement", "Bratabandha", "Pasni", "Birthday", "Corporate", "Picnic"] as const;
export type EventKind = (typeof EVENTS)[number];
export const isEvent = (e: string | null | undefined): e is EventKind => !!e && (EVENTS as readonly string[]).includes(e);

/** alt says what is in the picture, for people who cannot see it */
export type Photo = { src: string; alt: string };

export type Venue = {
  slug: string;
  name: string;
  city: City;
  area: string;
  type: string;
  capacity: { min: number; max: number };
  pricePerPlate: number;
  hallRent: number;
  rating: number;
  reviews: number;
  photos: Photo[];
  summary: string;
  description: string;
  amenities: string[];
  spaces: { name: string; capacity: number; kind: string }[];
  eventTypes: EventKind[];
  policies: string[];
  /** With a number, the page shows a Call button */
  phone?: string;
  /** Where the venue is, for the maps */
  geo: { lat: number; lng: number };
};

/**
 * SAMPLE DATA: the venues below are made up, with free pictures from unsplash.com.
 * While this is true the pages say so, and search engines are asked to leave the venue pages out.
 * Set it to false when the list holds real venues that agreed to be shown.
 */
export const SAMPLE_LISTINGS = true;

const photo = (id: string, alt: string): Photo => ({ src: `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1600&q=75`, alt });

export const venues: Venue[] = [
  {
    slug: "royal-garden-banquet",
    name: "Royal Garden Banquet",
    city: "Kathmandu",
    area: "Baneshwor",
    type: "Banquet hall",
    capacity: { min: 100, max: 800 },
    pricePerPlate: 1450,
    hallRent: 40000,
    rating: 4.7,
    reviews: 212,
    photos: [
      photo("1745573674471-e057af420757", "Wedding stage with a red sofa, white drapes and garlands of red and white flowers"),
      photo("1519167758481-83f550bb49b3", "Hall with round tables under chandeliers"),
      photo("1793387279181-62c76ac921c3", "Lawn with low white tables under a string of lights"),
      photo("1555244162-803834f70033", "Buffet with warm dishes in steel pans"),
    ],
    summary: "A grand hall with a lawn for weddings and large receptions.",
    description:
      "Royal Garden Banquet pairs a pillar-free indoor hall with an open lawn, so you can hold the ceremony outside and dinner inside. The in-house kitchen serves Nepali, Indian and continental menus, and the team handles decoration, sound and lighting.",
    amenities: ["Parking for 120 cars", "In-house catering", "Bridal suite", "Backup power", "Valet parking", "Stage and sound", "Air conditioning", "Wheelchair access"],
    spaces: [
      { name: "Garden Lawn", capacity: 800, kind: "Outdoor" },
      { name: "Grand Hall", capacity: 500, kind: "Indoor" },
      { name: "Crystal Room", capacity: 120, kind: "Indoor" },
    ],
    eventTypes: ["Wedding", "Reception", "Engagement", "Corporate"],
    policies: ["30% advance to confirm a date", "Free cancellation up to 30 days before", "Music until 11 pm", "Your own drinks are welcome for a corkage fee"],
    geo: { lat: 27.6915, lng: 85.3420 },
  },
  {
    slug: "skyline-rooftop",
    name: "Skyline Rooftop",
    city: "Lalitpur",
    area: "Jhamsikhel",
    type: "Rooftop",
    capacity: { min: 30, max: 150 },
    pricePerPlate: 1800,
    hallRent: 25000,
    rating: 4.8,
    reviews: 96,
    photos: [
      photo("1792959999025-806d4344f66f", "Terrace with a long bench, marble tables and orange lamps"),
      photo("1780236523332-3ad261a522b1", "Roof terrace with a string of lights at sunset"),
      photo("1555396273-367ea4eb4db5", "Covered lounge with wooden tables and tall windows"),
      photo("1556125574-d7f27ec36a06", "Table laid for an 18th birthday with golden balloons"),
    ],
    summary: "Open-air terrace with valley views, for birthdays and engagement parties.",
    description:
      "Skyline Rooftop sits seven floors up with a view across the valley. It suits birthdays, engagement parties and small company evenings. A covered section keeps the party going if it rains.",
    amenities: ["Bar counter", "DJ console", "Covered seating", "String lights", "Lift access", "Live grill"],
    spaces: [
      { name: "Open Terrace", capacity: 150, kind: "Outdoor" },
      { name: "Glass Lounge", capacity: 50, kind: "Indoor" },
    ],
    eventTypes: ["Birthday", "Engagement", "Corporate"],
    policies: ["50% advance to confirm a date", "Free cancellation up to 14 days before", "Music until 10 pm", "No food from outside"],
    geo: { lat: 27.6787, lng: 85.3069 },
  },
  {
    slug: "the-courtyard-house",
    name: "The Courtyard House",
    city: "Bhaktapur",
    area: "Durbar Square",
    type: "Heritage house",
    capacity: { min: 20, max: 120 },
    pricePerPlate: 1600,
    hallRent: 30000,
    rating: 4.6,
    reviews: 74,
    photos: [
      photo("1693118375776-c1257f897ff4", "Wooden balcony with carved lattice along a brick wall"),
      photo("1618851142562-ff30d09313a9", "Temples around Bhaktapur Durbar Square, close to the house"),
      photo("1774024051129-90d3fb8e30fe", "Hands of a couple in a wedding ritual with flowers and fruit"),
      photo("1522413452208-996ff3f3e740", "Wooden table laid with white plates and green branches"),
    ],
    summary: "A restored Newari courtyard for small ceremonies and dinners.",
    description:
      "The Courtyard House is a restored Newari home with carved windows around a brick courtyard. It suits small weddings, pasni and bratabandha ceremonies, and family dinners with traditional menus.",
    amenities: ["Traditional menu", "Courtyard seating", "Puja setup", "Corners for photos", "Guided tour of the house"],
    spaces: [
      { name: "Main Courtyard", capacity: 120, kind: "Outdoor" },
      { name: "Upper Dabali", capacity: 40, kind: "Indoor" },
    ],
    eventTypes: ["Pasni", "Bratabandha", "Wedding"],
    policies: ["30% advance to confirm a date", "Free cancellation up to 21 days before", "No loudspeakers after 9 pm"],
    geo: { lat: 27.6722, lng: 85.4279 },
  },
  {
    slug: "metro-convention-centre",
    name: "Metro Convention Centre",
    city: "Kathmandu",
    area: "Tripureshwor",
    type: "Convention centre",
    capacity: { min: 200, max: 1500 },
    pricePerPlate: 1350,
    hallRent: 90000,
    rating: 4.5,
    reviews: 189,
    photos: [
      photo("1511578314322-379afb476865", "Conference hall with round tables and three screens"),
      photo("1587271407850-8d438ca9fdf2", "Wedding ceremony on a flower stage under a chandelier"),
      photo("1582653291997-079a1c04e5a1", "Meeting room with a long table and white chairs"),
      photo("1505373877841-8d25f7d46678", "Talk in front of a full hall with a large screen"),
    ],
    summary: "Large halls that split into smaller rooms, for conferences and big receptions.",
    description:
      "Metro Convention Centre has three halls that combine into one space for up to 1,500 guests. It has projectors, booths for translators and a loading bay for exhibitors.",
    amenities: ["Projector and LED wall", "Translation booths", "Loading bay", "Parking for 300 cars", "Green rooms", "Fast Wi-Fi"],
    spaces: [
      { name: "Halls A, B and C together", capacity: 1500, kind: "Indoor" },
      { name: "Hall A", capacity: 600, kind: "Indoor" },
      { name: "Boardroom", capacity: 30, kind: "Indoor" },
    ],
    eventTypes: ["Corporate", "Reception"],
    policies: ["25% advance to confirm a date", "Free cancellation up to 60 days before", "Doors open for setup from 6 am"],
    geo: { lat: 27.6942, lng: 85.3132 },
  },
  {
    slug: "pinewood-farmhouse",
    name: "Pinewood Farmhouse",
    city: "Lalitpur",
    area: "Godawari",
    type: "Farmhouse",
    capacity: { min: 40, max: 300 },
    pricePerPlate: 1250,
    hallRent: 20000,
    rating: 4.7,
    reviews: 121,
    photos: [
      photo("1558036117-15d82a90b9b1", "Wooden farmhouse on a wide lawn at sunset"),
      photo("1510076857177-7470076d4098", "Barn with white drapes and curtains of small lights"),
      photo("1519225421980-715cb0215aed", "Long table with wild flowers in glass vases"),
      photo("1530062845289-9109b2c9c868", "Lunch shared at a wooden table outdoors"),
    ],
    summary: "Green lawns under pine trees, for daytime parties and picnics.",
    description:
      "Pinewood Farmhouse is a quiet estate at the edge of the forest. Families come for day-long parties, picnics and small weddings, with bonfire evenings in winter.",
    amenities: ["Bonfire area", "Play area for children", "Barbecue", "Large lawn", "Parking for 80 cars"],
    spaces: [
      { name: "Pine Lawn", capacity: 300, kind: "Outdoor" },
      { name: "Barn Hall", capacity: 100, kind: "Indoor" },
    ],
    eventTypes: ["Picnic", "Birthday", "Wedding", "Corporate"],
    policies: ["30% advance to confirm a date", "Free cancellation up to 14 days before", "Events end by 10 pm"],
    geo: { lat: 27.5926, lng: 85.3797 },
  },
];

export const getVenue = (slug: string) => venues.find((v) => v.slug === slug);

/** 1500 → "1,500", 412500 → "4,12,500" */
export const count = (n: number) => n.toLocaleString("en-IN");
/** "Rs 4,12,500", never broken over two lines */
export const npr = (n: number) => `Rs\u00a0${count(n)}`;
export const directions = (v: Venue) => `https://www.google.com/maps/dir/?api=1&destination=${v.geo.lat},${v.geo.lng}`;
