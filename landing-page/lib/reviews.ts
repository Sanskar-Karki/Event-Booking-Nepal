// SAMPLE REVIEWS, to go with the sample venues. Replace them with what guests of a venue really wrote.
import type { EventKind, Venue } from "./venues";

export type Review = { name: string; event: EventKind; when: string; stars: number; text: string };

const REVIEWS: Review[] = [
  { name: "Anisha Shrestha", event: "Wedding", when: "Mangsir 2083", stars: 5, text: "The team handled everything from the stage to the last plate. Our guests still talk about the food." },
  { name: "Sujata Gurung", event: "Reception", when: "Mangsir 2083", stars: 4, text: "Lovely place and helpful staff. Parking filled up quickly, so arrange a shuttle for a big group." },
  { name: "Rohan Thapa", event: "Birthday", when: "Kartik 2083", stars: 5, text: "We called two weeks ahead and they still fitted us in. Everything was ready an hour before the guests came." },
  { name: "Nirmala Joshi", event: "Pasni", when: "Kartik 2083", stars: 5, text: "Calm and just the right size for two families. The puja things were laid out when we arrived." },
  { name: "Priya Adhikari", event: "Engagement", when: "Ashwin 2083", stars: 4, text: "The decoration was beautiful. Dinner was a little slow at the start but picked up." },
  { name: "Bikash Maharjan", event: "Corporate", when: "Bhadra 2083", stars: 5, text: "Sound, projector and Wi-Fi all worked the first time, which is rare." },
  { name: "Suresh Dhakal", event: "Bratabandha", when: "Falgun 2082", stars: 5, text: "Room for the ritual in the courtyard, and a hot meal for everybody right after it." },
  { name: "Kabita Rai", event: "Picnic", when: "Falgun 2082", stars: 4, text: "Good lawn, good fire and space for the children to run. Bring warm clothes for the evening." },
];

/** Reviews of the kinds of events this venue is for */
export const reviewsFor = (venue: Venue) => REVIEWS.filter((r) => venue.eventTypes.includes(r.event)).slice(0, 4);
