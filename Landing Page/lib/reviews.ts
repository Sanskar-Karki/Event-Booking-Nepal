// Sample reviews for the demo. Replace with real reviews from your database.
export type Review = { name: string; event: string; date: string; rating: number; text: string };

const pool: Review[] = [
  { name: "Anisha Shrestha", event: "Wedding", date: "Nov 2026", rating: 5, text: "The team handled everything from the stage to the last plate. Our guests still talk about the food." },
  { name: "Rohan Thapa", event: "Birthday", date: "Oct 2026", rating: 5, text: "Booked two weeks ahead and they still fit us in. Setup was ready an hour before guests arrived." },
  { name: "Sujata Gurung", event: "Reception", date: "Sep 2026", rating: 4, text: "Lovely space and helpful staff. Parking filled up quickly, so arrange a shuttle for big groups." },
  { name: "Bikash Maharjan", event: "Corporate", date: "Aug 2026", rating: 5, text: "Sound, projector and Wi-Fi all worked first time, which is rare. Clear invoice at the end too." },
  { name: "Priya Adhikari", event: "Engagement", date: "Jul 2026", rating: 4, text: "Decoration was beautiful. Dinner service was a little slow at the start but picked up." },
];

export function reviewsFor(slug: string, count = 3): Review[] {
  const seed = [...slug].reduce((a, c) => a + c.charCodeAt(0), 0);
  return Array.from({ length: count }, (_, k) => pool[(seed + k * 2) % pool.length]);
}
