export type Venue = {
  slug: string;
  name: string;
  city: string;
  area: string;
  type: string;
  capacity: { min: number; max: number };
  pricePerPlate: number;
  hallRent: number;
  rating: number;
  reviews: number;
  images: string[];
  summary: string;
  description: string;
  amenities: string[];
  spaces: { name: string; capacity: number; kind: string }[];
  eventTypes: string[];
  policies: string[];
  /** Where the venue is, for the map. */
  geo: { lat: number; lng: number };
};

const img = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1200&q=70`;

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
    images: [
      img("photo-1519167758481-83f550bb49b3"),
      img("photo-1464366400600-7168b8af9bc3"),
      img("photo-1511795409834-ef04bbd61622"),
    ],
    summary: "A grand hall with a lawn for weddings and large receptions.",
    description:
      "Royal Garden Banquet pairs a pillar-free indoor hall with an open lawn, so you can hold the ceremony outside and dinner inside. The in-house kitchen serves Nepali, Indian and continental menus, and the team handles decoration, sound and lighting.",
    amenities: ["Parking for 120 cars", "In-house catering", "Bridal suite", "Power backup", "Valet", "Stage & sound", "Air conditioning", "Wheelchair access"],
    spaces: [
      { name: "Grand Hall", capacity: 500, kind: "Indoor" },
      { name: "Garden Lawn", capacity: 800, kind: "Outdoor" },
      { name: "Crystal Room", capacity: 120, kind: "Indoor" },
    ],
    eventTypes: ["Wedding", "Reception", "Engagement", "Corporate"],
    policies: ["30% advance to confirm a date", "Free cancellation up to 30 days before", "Music until 11 pm", "Outside alcohol allowed with a corkage fee"],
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
    images: [
      img("photo-1470337458703-46ad1756a187"),
      img("photo-1414235077428-338989a2e8c0"),
      img("photo-1528605248644-14dd04022da1"),
    ],
    summary: "Open-air terrace with valley views, for birthdays and cocktail nights.",
    description:
      "Skyline Rooftop sits seven floors up with a view across the valley. It suits birthdays, cocktail evenings and small corporate mixers. A covered section keeps the party going if it rains.",
    amenities: ["Bar counter", "DJ console", "Covered seating", "Fairy lighting", "Lift access", "Live grill"],
    spaces: [
      { name: "Open Terrace", capacity: 150, kind: "Outdoor" },
      { name: "Glass Lounge", capacity: 50, kind: "Indoor" },
    ],
    eventTypes: ["Birthday", "Cocktail", "Corporate", "Anniversary"],
    policies: ["50% advance to confirm", "Free cancellation up to 14 days before", "Music until 10 pm", "No outside food"],
    geo: { lat: 27.6787, lng: 85.3069 },
  },

  {
    slug: "the-courtyard-house",
    name: "The Courtyard House",
    city: "Bhaktapur",
    area: "Durbar Square",
    type: "Heritage",
    capacity: { min: 20, max: 120 },
    pricePerPlate: 1600,
    hallRent: 30000,
    rating: 4.6,
    reviews: 74,
    images: [
      img("photo-1530103862676-de8c9debad1d"),
      img("photo-1533174072545-7a4b6ad7a6c3"),
      img("photo-1492684223066-81342ee5ff30"),
    ],
    summary: "A restored Newari courtyard for intimate ceremonies and dinners.",
    description:
      "The Courtyard House is a restored Newari home with carved windows around a brick courtyard. It suits intimate weddings, pasni and bratabandha ceremonies, and family dinners with traditional menus.",
    amenities: ["Traditional menu", "Courtyard seating", "Puja setup", "Photography spots", "Heritage tour"],
    spaces: [
      { name: "Main Courtyard", capacity: 120, kind: "Outdoor" },
      { name: "Upper Dabali", capacity: 40, kind: "Indoor" },
    ],
    eventTypes: ["Pasni", "Bratabandha", "Intimate wedding", "Family dinner"],
    policies: ["30% advance to confirm", "Free cancellation up to 21 days before", "No amplified music after 9 pm"],
    geo: { lat: 27.6722, lng: 85.4279 },
  },
  {
    slug: "metro-convention-centre",
    name: "Metro Convention Centre",
    city: "Kathmandu",
    area: "Tripureshwor",
    type: "Convention",
    capacity: { min: 200, max: 1500 },
    pricePerPlate: 1350,
    hallRent: 90000,
    rating: 4.5,
    reviews: 189,
    images: [
      img("photo-1540575467063-178a50c2df87"),
      img("photo-1505373877841-8d25f7d46678"),
      img("photo-1475721027785-f74eccf877e2"),
    ],
    summary: "Large halls that split into smaller rooms, for conferences and big receptions.",
    description:
      "Metro Convention Centre has three halls that combine into one space for up to 1,500 guests. It has projection, simultaneous translation booths and a loading bay for exhibitors.",
    amenities: ["Projection & LED wall", "Translation booths", "Loading bay", "Parking for 300 cars", "Green rooms", "High-speed Wi-Fi"],
    spaces: [
      { name: "Hall A+B+C", capacity: 1500, kind: "Indoor" },
      { name: "Hall A", capacity: 600, kind: "Indoor" },
      { name: "Boardroom", capacity: 30, kind: "Indoor" },
    ],
    eventTypes: ["Conference", "Expo", "Reception", "Award night"],
    policies: ["25% advance to confirm", "Free cancellation up to 60 days before", "Setup access from 6 am"],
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
    images: [
      img("photo-1523438885200-e635ba2c371e"),
      img("photo-1510076857177-7470076d4098"),
      img("photo-1519225421980-715cb0215aed"),
    ],
    summary: "Green lawns under pine trees, for daytime parties and picnics.",
    description:
      "Pinewood Farmhouse is a quiet estate at the edge of the forest. Families book it for day-long parties, picnics and small weddings, with bonfire evenings in winter.",
    amenities: ["Bonfire area", "Kids play zone", "Barbecue", "Large lawn", "Parking for 80 cars"],
    spaces: [
      { name: "Pine Lawn", capacity: 300, kind: "Outdoor" },
      { name: "Barn Hall", capacity: 100, kind: "Indoor" },
    ],
    eventTypes: ["Birthday", "Picnic", "Wedding", "Team outing"],
    policies: ["30% advance to confirm", "Free cancellation up to 14 days before", "Events end by 10 pm"],
    geo: { lat: 27.5926, lng: 85.3797 },
  },
];

export const CITIES = ["Kathmandu", "Lalitpur", "Bhaktapur"] as const;
export type City = (typeof CITIES)[number];
export const isCity = (c: string | null | undefined): c is City => !!c && (CITIES as readonly string[]).includes(c);

export const getVenue = (slug: string) => venues.find((v) => v.slug === slug);
export const npr = (n: number) => "Rs " + n.toLocaleString("en-IN");
