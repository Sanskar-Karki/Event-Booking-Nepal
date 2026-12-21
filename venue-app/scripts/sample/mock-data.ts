import type {
  Account,
  Adjustment,
  Booking,
  Activity,
  Expense,
  Period,
  Settlement,
  Transfer,
  Enquiry,
  EnquirySource,
  EnquiryStage,
  LostReason,
  WaitlistEntry,
  ExtraService,
  Hall,
  InventoryItem,
  MenuItem,
  MenuPackage,
  Payment,
  Purchase,
  StockMovement,
  Tenant,
} from "./types";
import { addDays, bsMonth, fromISO, toISO } from "./dates";
import { ACC, computeTotals, defaultChart, hallChargeFor } from "./logic";
import { SAAIT_DATES } from "./saait";

export const TENANTS: Tenant[] = [
  {
    id: "t1",
    slug: "royal-banquet",
    plan: "Pro",
    monthlyFee: 4500,
    subscription: "Active",
    joinedAt: "2026-07-20",
    name: "Royal Banquet & Party Palace",
    tagline: "Weddings, receptions and family functions since 2068",
    address: "Koteshwor-32, Kathmandu",
    city: "Kathmandu",
    phone: "01-4412345",
    pan: "601234567",
    vatRegistered: true,
    modules: ["booking", "enquiries", "payments", "inventory", "accounting", "restaurant"],
    saaitPremiumPct: 20,
    advancePct: 25,
    purchasePolicy: "expense",
    booksOpenedAt: "2026-07-17", // 1 Shrawan 2083 – start of the fiscal year
  },
  {
    id: "t2",
    slug: "shree-laxmi",
    plan: "Growth",
    monthlyFee: 3000,
    subscription: "Trial",
    joinedAt: "2026-09-15",
    name: "Shree Laxmi Party Venue",
    tagline: "Lakeside celebrations with a mountain view",
    address: "Lakeside-6, Pokhara",
    city: "Pokhara",
    phone: "061-532100",
    pan: "302998811",
    vatRegistered: false,
    modules: ["booking", "enquiries", "payments", "inventory", "accounting"],
    saaitPremiumPct: 10,
    advancePct: 20,
    purchasePolicy: "expense",
    booksOpenedAt: "2026-07-17",
  },
];

export const MENU_ITEMS: MenuItem[] = [
  { id: "m1", name: "Fresh Lime Soda", category: "Welcome Drink", veg: true },
  { id: "m2", name: "Mango Lassi", category: "Welcome Drink", veg: true },
  { id: "m3", name: "Paneer Tikka", category: "Starter", veg: true },
  { id: "m4", name: "Chicken Choila", category: "Starter", veg: false },
  { id: "m5", name: "Mutton Sekuwa", category: "Starter", veg: false },
  { id: "m6", name: "Veg Pakoda", category: "Starter", veg: true },
  { id: "m7", name: "Chicken Momo", category: "Starter", veg: false },
  { id: "m8", name: "Jeera Rice", category: "Main Course", veg: true },
  { id: "m9", name: "Pulao", category: "Main Course", veg: true },
  { id: "m10", name: "Dal Makhani", category: "Main Course", veg: true },
  { id: "m11", name: "Mutton Curry", category: "Main Course", veg: false },
  { id: "m12", name: "Butter Chicken", category: "Main Course", veg: false },
  { id: "m13", name: "Mixed Veg Curry", category: "Main Course", veg: true },
  { id: "m14", name: "Fish Fry", category: "Main Course", veg: false },
  { id: "m15", name: "Naan / Roti", category: "Main Course", veg: true },
  { id: "m16", name: "Gulab Jamun", category: "Dessert", veg: true },
  { id: "m17", name: "Rasbari", category: "Dessert", veg: true },
  { id: "m18", name: "Ice Cream", category: "Dessert", veg: true },
  { id: "m19", name: "Juju Dhau", category: "Dessert", veg: true },
  { id: "m20", name: "Soft Drinks", category: "Beverage", veg: true },
  { id: "m21", name: "Tea / Coffee", category: "Beverage", veg: true },
];

function hallsFor(tenantId: string): Hall[] {
  if (tenantId === "t1") {
    return [
      {
        id: "t1-h1", tenantId, name: "Grand Hall", color: "#2563EB", type: "Premium", capacity: 600,
        description: "Large pillar-free hall with stage, ideal for weddings and receptions.",
        charges: { Morning: 40000, Evening: 60000, "Whole Day": 90000 },
      },
      {
        id: "t1-h2", tenantId, name: "Crystal Hall", color: "#7C3AED", type: "Luxury", capacity: 300,
        description: "Chandelier hall with AC, suited to engagements and corporate dinners.",
        charges: { Morning: 30000, Evening: 45000, "Whole Day": 70000 },
      },
      {
        id: "t1-h3", tenantId, name: "Garden Lawn", color: "#0D9488", type: "Open Garden", capacity: 1000,
        description: "Open lawn with tent option for large weddings and day events.",
        charges: { Morning: 50000, Evening: 70000, "Whole Day": 110000 },
      },
      {
        id: "t1-h4", tenantId, name: "Mini Hall", color: "#C026D3", type: "Standard", capacity: 120,
        description: "Compact hall for birthdays, pasni and small family functions.",
        charges: { Morning: 10000, Evening: 15000, "Whole Day": 22000 },
      },
    ];
  }
  return [
    {
      id: "t2-h1", tenantId, name: "Machhapuchhre Hall", type: "Premium", capacity: 450,
      description: "Main hall with mountain-view terrace.",
      charges: { Morning: 25000, Evening: 40000, "Whole Day": 60000 },
    },
    {
      id: "t2-h2", tenantId, name: "Lakeside Lawn", type: "Open Garden", capacity: 700,
      description: "Open garden near Phewa lake.",
      charges: { Morning: 30000, Evening: 45000, "Whole Day": 70000 },
    },
  ];
}

function packagesFor(tenantId: string): MenuPackage[] {
  const base = tenantId === "t1" ? 1 : 0.85;
  return [
    {
      id: `${tenantId}-p1`, tenantId, name: "Gold", tier: "Gold", pricingModel: "per_guest",
      price: Math.round(1200 * base), maxItems: 9,
      description: "Standard menu: welcome drink, 2 starters, 4 mains, 1 dessert.",
      itemIds: ["m1", "m6", "m7", "m8", "m10", "m13", "m15", "m16"],
    },
    {
      id: `${tenantId}-p2`, tenantId, name: "Diamond", tier: "Diamond", pricingModel: "per_guest",
      price: Math.round(1650 * base), maxItems: 13,
      description: "Premium menu: 2 drinks, 3 starters, 5 mains, 2 desserts.",
      itemIds: ["m1", "m2", "m3", "m4", "m7", "m9", "m10", "m12", "m13", "m15", "m16", "m18"],
    },
    {
      id: `${tenantId}-p3`, tenantId, name: "Platinum", tier: "Platinum", pricingModel: "per_guest",
      price: Math.round(2200 * base), maxItems: 18,
      description: "Highest tier: full starter spread, mutton and fish mains, 3 desserts, beverages.",
      itemIds: ["m1", "m2", "m3", "m4", "m5", "m7", "m9", "m10", "m11", "m12", "m14", "m15", "m16", "m17", "m19", "m20", "m21"],
    },
  ];
}

function servicesFor(tenantId: string): ExtraService[] {
  return [
    { id: `${tenantId}-s1`, tenantId, name: "DJ", price: 25000, description: "DJ with console, 5 hours" },
    { id: `${tenantId}-s2`, tenantId, name: "Decoration", price: 45000, description: "Stage, entrance and table decor" },
    { id: `${tenantId}-s3`, tenantId, name: "Photography", price: 35000, description: "2 photographers, edited album" },
    { id: `${tenantId}-s4`, tenantId, name: "Videography", price: 40000, description: "Full event video with highlights" },
    { id: `${tenantId}-s5`, tenantId, name: "Sound System", price: 15000, description: "Speakers and 2 wireless mics" },
    { id: `${tenantId}-s6`, tenantId, name: "Lighting", price: 20000, description: "Stage and ambient lighting" },
    { id: `${tenantId}-s7`, tenantId, name: "Panche Baja", price: 18000, description: "Traditional band, 9 members" },
    { id: `${tenantId}-s8`, tenantId, name: "Mehendi Artist", price: 12000, description: "2 artists, 4 hours" },
  ];
}

function inventoryFor(tenantId: string): InventoryItem[] {
  const items: Omit<InventoryItem, "tenantId">[] = [
    { id: "i1", name: "Basmati Rice", category: "Grocery", unit: "kg", stock: 420, reorderLevel: 200, unitCost: 185, perGuest: { Gold: 0.12, Diamond: 0.12, Platinum: 0.1 } },
    { id: "i2", name: "Chicken", category: "Meat", unit: "kg", stock: 95, reorderLevel: 120, unitCost: 420, perGuest: { Gold: 0.1, Diamond: 0.18, Platinum: 0.2 } },
    { id: "i3", name: "Mutton", category: "Meat", unit: "kg", stock: 30, reorderLevel: 40, unitCost: 1350, perGuest: { Platinum: 0.12 } },
    { id: "i4", name: "Paneer", category: "Dairy", unit: "kg", stock: 55, reorderLevel: 30, unitCost: 750, perGuest: { Diamond: 0.06, Platinum: 0.06 } },
    { id: "i5", name: "Cooking Oil", category: "Grocery", unit: "ltr", stock: 180, reorderLevel: 100, unitCost: 290, perGuest: { Gold: 0.04, Diamond: 0.05, Platinum: 0.06 } },
    { id: "i6", name: "Black Lentils (Dal)", category: "Grocery", unit: "kg", stock: 140, reorderLevel: 60, unitCost: 210, perGuest: { Gold: 0.05, Diamond: 0.05, Platinum: 0.05 } },
    { id: "i7", name: "Mixed Vegetables", category: "Vegetables", unit: "kg", stock: 60, reorderLevel: 80, unitCost: 110, perGuest: { Gold: 0.15, Diamond: 0.15, Platinum: 0.15 } },
    { id: "i8", name: "Fish (Rohu)", category: "Meat", unit: "kg", stock: 18, reorderLevel: 25, unitCost: 650, perGuest: { Platinum: 0.1 } },
    { id: "i9", name: "Milk", category: "Dairy", unit: "ltr", stock: 90, reorderLevel: 60, unitCost: 110, perGuest: { Gold: 0.08, Diamond: 0.1, Platinum: 0.12 } },
    { id: "i10", name: "Soft Drinks (crate)", category: "Beverage", unit: "crate", stock: 45, reorderLevel: 30, unitCost: 1150, perGuest: { Platinum: 0.05 } },
    { id: "i11", name: "Disposable Plates", category: "Disposable", unit: "pcs", stock: 2500, reorderLevel: 1500, unitCost: 6, perGuest: { Gold: 1.2, Diamond: 1.2, Platinum: 1.2 } },
    { id: "i12", name: "LPG Cylinder", category: "Gas", unit: "cyl", stock: 14, reorderLevel: 10, unitCost: 1910, perGuest: { Gold: 0.01, Diamond: 0.012, Platinum: 0.014 } },
  ];
  return items.map((i) => ({ ...i, id: `${tenantId}-${i.id}`, tenantId }));
}

const FIRST_NAMES = ["Ramesh", "Sita", "Bikash", "Anita", "Suman", "Pramila", "Rajendra", "Kabita", "Nabin", "Sunita", "Dipak", "Asmita", "Hari", "Sarita", "Prakash", "Manisha"];
const LAST_NAMES = ["Shrestha", "Adhikari", "Thapa", "Karki", "Gurung", "Maharjan", "Poudel", "Rai", "Tamang", "KC", "Bhattarai", "Joshi"];
const ADDRESSES = ["Baneshwor, Kathmandu", "Lalitpur-3, Pulchowk", "Bhaktapur-7", "Koteshwor, Kathmandu", "Kalanki, Kathmandu", "Lakeside, Pokhara", "Chabahil, Kathmandu", "Budhanilkantha-5"];
const EVENT_TYPES = ["Wedding", "Reception", "Engagement", "Bratabandha", "Birthday", "Pasni", "Corporate Dinner", "Anniversary"];

// Deterministic pseudo-random so the demo looks the same on every reset
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

export const SHIFT_TIMES: Record<string, [string, string]> = {
  Morning: ["10:00", "15:00"],
  Evening: ["17:00", "22:00"],
  "Whole Day": ["10:00", "22:00"],
};

export interface SeedData {
  halls: Hall[];
  packages: MenuPackage[];
  services: ExtraService[];
  bookings: Booking[];
  payments: Payment[];
  inventory: InventoryItem[];
  movements: StockMovement[];
  purchases: Purchase[];
  settlements: Settlement[];
  expenses: Expense[];
  transfers: Transfer[];
  adjustments: Adjustment[];
  accounts: Account[];
  periods: Period[];
  enquiries: Enquiry[];
  waitlist: WaitlistEntry[];
  activity: Activity[];
}

export function seed(today: Date): SeedData {
  const halls: Hall[] = [];
  const packages: MenuPackage[] = [];
  const services: ExtraService[] = [];
  const bookings: Booking[] = [];
  const payments: Payment[] = [];
  const inventory: InventoryItem[] = [];
  const movements: StockMovement[] = [];
  const purchases: Purchase[] = [];
  const settlements: Settlement[] = [];
  const expenses: Expense[] = [];
  const transfers: Transfer[] = [];
  const adjustments: Adjustment[] = [];
  const accounts: Account[] = [];
  const periods: Period[] = [];
  const enquiries: Enquiry[] = [];
  const waitlist: WaitlistEntry[] = [];
  const activity: Activity[] = [];
  const todayISO = toISO(today);
  const dayMs = 864e5;
  // Upcoming saait dates as day offsets, so mock demand clusters on them like it does in reality
  const saaitOffsets = SAAIT_DATES.map((d) => Math.round((fromISO(d).getTime() - fromISO(todayISO).getTime()) / dayMs)).filter(
    (o) => o > 0 && o <= 90,
  );

  for (const tenant of TENANTS) {
    const tHalls = hallsFor(tenant.id);
    const tPackages = packagesFor(tenant.id);
    const tServices = servicesFor(tenant.id);
    halls.push(...tHalls);
    packages.push(...tPackages);
    services.push(...tServices);
    inventory.push(...inventoryFor(tenant.id));

    const rand = rng(tenant.id === "t1" ? 7 : 42);
    const count = tenant.id === "t1" ? 70 : 28;
    const taken = new Set<string>();
    let n = 1;
    // The first few saait evenings are sold out in every hall – that's where the waiting list comes from
    const soldOut = saaitOffsets.slice(0, 4);
    // Plus an event today and tomorrow, so the Today screen always has something to prepare
    const forced = [{ offset: 0, h: 1 }, { offset: 1, h: 0 }, ...soldOut.flatMap((offset) => tHalls.map((_, h) => ({ offset, h })))];

    for (let i = 0; i < count * 6 && n <= count; i++) {
      const force = forced.shift();
      const onSaait = !!force || (saaitOffsets.length > 0 && rand() < 0.4);
      const offset = force
        ? force.offset
        : onSaait
          ? saaitOffsets[Math.floor(rand() * saaitOffsets.length)]
          : Math.floor(rand() * 80) - 25; // ~25 days back to ~55 days ahead
      const date = toISO(addDays(today, offset));
      const hall = force ? tHalls[force.h] : tHalls[Math.floor(rand() * tHalls.length)];
      const shiftRoll = rand();
      const shift = force ? "Evening" : shiftRoll < 0.45 ? "Evening" : shiftRoll < 0.8 ? "Morning" : "Whole Day";
      const keys = shift === "Whole Day" ? ["Morning", "Evening"] : [shift];
      if (keys.some((k) => taken.has(`${hall.id}|${date}|${k}`))) continue;
      keys.forEach((k) => taken.add(`${hall.id}|${date}|${k}`));

      const pkg = tPackages[Math.floor(rand() * tPackages.length)];
      const eventType = onSaait ? (rand() < 0.7 ? "Wedding" : "Reception") : EVENT_TYPES[Math.floor(rand() * EVENT_TYPES.length)];
      // Small family functions don't fill a 1,000-seat lawn
      const typeCap = ["Birthday", "Pasni", "Anniversary"].includes(eventType) ? 220 : eventType === "Corporate Dinner" ? 300 : 900;
      const guests = Math.max(50, Math.round((Math.min(hall.capacity, typeCap) * (0.45 + rand() * 0.5)) / 10) * 10);
      const svcCount = Math.floor(rand() * 4);
      const svc = [...tServices].sort(() => rand() - 0.5).slice(0, svcCount);
      const first = FIRST_NAMES[Math.floor(rand() * FIRST_NAMES.length)];
      const last = LAST_NAMES[Math.floor(rand() * LAST_NAMES.length)];
      // About 1 in 6 bookings is a returning family (pasni → bratabandha → wedding over the years)
      const returning = bookings.filter((b) => b.tenantId === tenant.id);
      const repeatOf = returning.length > 5 && rand() < 0.18 ? returning[Math.floor(rand() * returning.length)] : undefined;
      const sourceRoll = rand();
      const source: Booking["source"] = repeatOf
        ? "Repeat customer"
        : sourceRoll < 0.35 ? "Phone call" : sourceRoll < 0.65 ? "Referral" : sourceRoll < 0.75 ? "Walk-in" : sourceRoll < 0.85 ? "Viber" : sourceRoll < 0.93 ? "partySewa" : "Messenger";
      const past = offset < 0;
      const statusRoll = rand();
      const status: Booking["status"] = past
        ? statusRoll < 0.9 ? "Completed" : "Cancelled"
        : statusRoll < 0.65 || force ? "Confirmed" : statusRoll < 0.93 ? "Unconfirmed" : "Cancelled";
      const [startTime, endTime] = SHIFT_TIMES[shift];
      const bsYear = 2083;
      const id = `BK-${bsYear}-${String(n).padStart(4, "0")}`;

      const booking: Booking = {
        id,
        eventId: `EV-${bsYear}-${String(n).padStart(4, "0")}`,
        tenantId: tenant.id,
        createdAt: toISO(addDays(today, Math.min(offset, 0) - 20 - Math.floor(rand() * 40))),
        date,
        eventType,
        guests,
        shift,
        startTime,
        endTime,
        hallId: hall.id,
        hallCharge: hallChargeFor(hall, shift, date, tenant.saaitPremiumPct),
        packageId: pkg.id,
        packagePrice: pkg.price,
        packagePricingModel: pkg.pricingModel,
        menuItemIds: [...pkg.itemIds],
        services: svc.map((s) => ({ serviceId: s.id, name: s.name, price: s.price })),
        customer: repeatOf
          ? { ...repeatOf.customer }
          : {
              name: `${first} ${last}`,
              phone: `98${Math.floor(10000000 + rand() * 89999999)}`,
              email: rand() < 0.6 ? `${first.toLowerCase()}.${last.toLowerCase()}@gmail.com` : "",
              address: ADDRESSES[Math.floor(rand() * ADDRESSES.length)],
            },
        source,
        discount: rand() < 0.35 ? Math.round((rand() * 25000) / 1000) * 1000 : 0,
        status,
        notes: rand() < 0.3 ? "Less spicy food for elders. 40 guests vegetarian." : "",
      };
      bookings.push(booking);

      // Payments: confirmed/completed bookings have an advance; completed ones mostly paid off
      const approxTotal = booking.hallCharge + booking.packagePrice * guests + svc.reduce((a, s) => a + s.price, 0);
      if (status !== "Unconfirmed") {
        const advance = Math.round((approxTotal * (0.2 + rand() * 0.2)) / 5000) * 5000;
        payments.push({
          id: `${tenant.id}-PM-${n}-a`, tenantId: tenant.id, bookingId: id,
          date: booking.createdAt, kind: "Advance",
          method: (["Cash", "eSewa", "Bank Transfer", "Fonepay QR"] as const)[Math.floor(rand() * 4)],
          amount: advance, receivedBy: "Front Desk", note: "Booking advance",
        });
        if (status === "Completed") {
          // Most completed events are settled in full a day or two after the event (final payment against the
          // receivable); a few paid only part on the event day and still owe a balance
          const settled = n % 4 !== 3; // every fourth completed event still owes a balance
          const finalDate = toISO(addDays(fromISO(date), 1 + Math.floor(rand() * 3)));
          payments.push({
            id: `${tenant.id}-PM-${n}-b`, tenantId: tenant.id, bookingId: id,
            date: settled ? (finalDate < todayISO ? finalDate : todayISO) : date,
            kind: settled ? "Final" : "Payment", method: rand() < 0.5 ? "Cash" : "Bank Transfer",
            amount: settled ? computeTotals(booking, tenant.vatRegistered).total - advance : Math.round((approxTotal * 0.5) / 1000) * 1000,
            receivedBy: "Manager", note: settled ? "Final settlement after the event" : "Part payment on event day",
          });
        }
        if (status === "Cancelled") {
          payments.push({
            id: `${tenant.id}-PM-${n}-r`, tenantId: tenant.id, bookingId: id,
            date: toISO(addDays(today, -Math.floor(rand() * 10))), kind: "Refund", method: "Bank Transfer",
            amount: Math.round((advance * 0.5) / 1000) * 1000, receivedBy: "Manager", note: "50% refund as per policy",
          });
        }
      }
      n++;
    }

    // Enquiries: the sales pipeline before a booking exists
    // Weighted to reality: most bookings start with a phone call or a personal referral
    const SOURCES: EnquirySource[] = ["Phone call", "Phone call", "Phone call", "Referral", "Referral", "Referral", "Repeat customer", "Walk-in", "Viber", "Messenger", "partySewa"];
    const REFERRERS = ["Past customer – Shrestha family", "Relative of owner", "Decorator partner – Rangoli Decor", "Photographer – Frames Studio", "Staff – Ram (manager)", "Past customer – Karki family", "Pandit ji – Krishna Prasad"];
    const STAGES: EnquiryStage[] = ["New", "New", "Contacted", "Contacted", "Site Visit", "Quote Sent", "Quote Sent", "Won", "Lost", "Lost"];
    const REASONS: LostReason[] = ["Date not available", "Date not available", "Price too high", "Chose another venue", "No response"];
    const tBookings = bookings.filter((b) => b.tenantId === tenant.id && b.status !== "Cancelled");
    const enquiryCount = tenant.id === "t1" ? 30 : 14;
    for (let e = 0; e < enquiryCount; e++) {
      const stage = STAGES[Math.floor(rand() * STAGES.length)];
      const first = FIRST_NAMES[Math.floor(rand() * FIRST_NAMES.length)];
      const last = LAST_NAMES[Math.floor(rand() * LAST_NAMES.length)];
      const wantsSaait = saaitOffsets.length > 0 && rand() < 0.55;
      const offset = wantsSaait ? saaitOffsets[Math.floor(rand() * saaitOffsets.length)] : 5 + Math.floor(rand() * 80);
      const won = stage === "Won" ? tBookings[e % tBookings.length] : undefined;
      const createdAgo = Math.floor(rand() * 30);
      const enquiryType = won ? won.eventType : wantsSaait ? "Wedding" : EVENT_TYPES[Math.floor(rand() * EVENT_TYPES.length)];
      const followAgo = Math.floor(rand() * 9) - 2; // a few overdue, some due today, most upcoming
      enquiries.push({
        id: `${tenant.id}-EQ-${String(e + 1).padStart(3, "0")}`,
        tenantId: tenant.id,
        createdAt: toISO(addDays(today, -createdAgo)),
        name: won ? won.customer.name : `${first} ${last}`,
        phone: won ? won.customer.phone : `98${Math.floor(10000000 + rand() * 89999999)}`,
        ...(() => {
          const source = SOURCES[Math.floor(rand() * SOURCES.length)];
          return { source, referredBy: source === "Referral" ? REFERRERS[Math.floor(rand() * REFERRERS.length)] : undefined };
        })(),
        eventType: enquiryType,
        date: won ? won.date : toISO(addDays(today, offset)),
        shift: won ? won.shift : rand() < 0.6 ? "Evening" : "Morning",
        guests: won ? won.guests : Math.round(((["Birthday", "Pasni", "Anniversary"].includes(enquiryType) ? 60 : 150) + rand() * (["Birthday", "Pasni", "Anniversary"].includes(enquiryType) ? 140 : 450)) / 10) * 10,
        budgetPerPlate: Math.round((1200 + rand() * 1000) / 100) * 100,
        stage,
        followUp: toISO(addDays(today, followAgo)),
        notes: stage === "Site Visit" ? "Coming Saturday with family to see the hall and taste food" : stage === "Quote Sent" ? "Sent Diamond package quote on Viber" : "",
        lostReason: stage === "Lost" ? (wantsSaait ? "Date not available" : REASONS[Math.floor(rand() * REASONS.length)]) : undefined,
        bookingId: won?.id,
      });
    }

    // Waiting list on saait dates where every hall is taken for the evening
    for (const off of soldOut) {
      const date = toISO(addDays(today, off));
      const people = 1 + Math.floor(rand() * 3);
      for (let w = 0; w < people; w++) {
        const first = FIRST_NAMES[Math.floor(rand() * FIRST_NAMES.length)];
        const last = LAST_NAMES[Math.floor(rand() * LAST_NAMES.length)];
        waitlist.push({
          id: `${tenant.id}-WL-${off}-${w}`, tenantId: tenant.id, createdAt: toISO(addDays(today, -Math.floor(rand() * 10))),
          date, shift: "Evening", name: `${first} ${last}`, phone: `98${Math.floor(10000000 + rand() * 89999999)}`,
          guests: Math.round((200 + rand() * 300) / 10) * 10,
        });
      }
    }

    // Chart of accounts with opening balances (1 Shrawan 2083)
    const chart = defaultChart(tenant.id);
    const openings: Record<string, number> = tenant.id === "t1"
      ? { [ACC.cash]: 185000, [ACC.petty]: 25000, [ACC.bank]: 2650000, [ACC.esewa]: 48000, [ACC.khalti]: 15500, [ACC.stock]: 0 }
      : { [ACC.cash]: 60000, [ACC.petty]: 15000, [ACC.bank]: 940000, [ACC.esewa]: 22000, [ACC.khalti]: 6000 };
    for (const a of chart) if (openings[a.name]) a.openingBalance = openings[a.name];
    accounts.push(...chart);

    // Supplier bills (direct credit purchases), settlements, daily expenses, transfers – spread over ~75 days
    const accountant = tenant.id === "t1" ? "Bishnu Adhikari" : "Sunita Poudel";
    const kitchen = tenant.id === "t1" ? "Dil Kumar Rai" : "Anish (Pokhara desk)";
    const at = (date: string, h = 10) => `${date}T${String(h).padStart(2, "0")}:${String(Math.floor(rand() * 60)).padStart(2, "0")}:00`;
    const SUPPLIERS = [
      { name: "Kalimati Traders", phone: "9851012345", category: ACC.food, items: "Vegetables 180 kg, onions 60 kg, potatoes 90 kg" },
      { name: "Bhatbhateni Wholesale", phone: "01-4780000", category: ACC.food, items: "Basmati rice 200 kg, dal 60 kg, oil 80 ltr" },
      { name: "Himalayan Meat Suppliers", phone: "9841555666", category: ACC.food, items: "Chicken 120 kg, mutton 45 kg" },
      { name: "Nepal Gas Udyog", phone: "9803000111", category: "LPG & Fuel", items: "LPG cylinders 14.2 kg × 12" },
      { name: "Dairy Development Corp.", phone: "01-5522222", category: ACC.food, items: "Milk 150 ltr, paneer 40 kg, curd 60 kg" },
      { name: "Coca-Cola Distributor (Bottlers Nepal)", phone: "9801234567", category: "Beverages", items: "Soft drinks 40 crates, mineral water 60 jars" },
      { name: "Shree Cleaning Mart", phone: "9849000222", category: "Cleaning Supplies", items: "Phenyl 20 ltr, detergent 30 kg, garbage bags" },
    ];
    const billCount = tenant.id === "t1" ? 16 : 9;
    for (let p = 0; p < billCount; p++) {
      const sup = SUPPLIERS[p % SUPPLIERS.length];
      const amount = Math.round(((sup.category === "Cleaning Supplies" ? 6000 : sup.category === "LPG & Fuel" ? 18000 : 25000) + rand() * (sup.category === ACC.food ? 120000 : 30000)) / 500) * 500;
      const daysAgo = 2 + Math.floor(rand() * 74);
      const date = toISO(addDays(today, -daysAgo));
      const dueDate = toISO(addDays(fromISO(date), 30));
      const id = `${tenant.id}-PO-${p + 1}`;
      purchases.push({
        id, tenantId: tenant.id, date, supplier: sup.name, supplierPhone: sup.phone,
        billNo: `${sup.name.split(" ")[0].slice(0, 3).toUpperCase()}-${2083}-${String(1040 + p * 7 + Math.floor(rand() * 6)).padStart(4, "0")}`,
        dueDate, category: sup.category, amount, items: sup.items, createdBy: kitchen, createdAt: at(date, 11),
      });
      // 55% fully settled (mostly at month-end from the bank), 20% partially paid, the rest still unpaid
      const roll = rand();
      if (roll < 0.55 && daysAgo > 8) {
        const sDate = toISO(addDays(fromISO(date), Math.min(daysAgo - 1, 7 + Math.floor(rand() * 24))));
        settlements.push({
          id: `${tenant.id}-ST-${p + 1}`, tenantId: tenant.id, purchaseId: id, date: sDate, amount,
          paidFrom: rand() < 0.7 ? ACC.bank : ACC.cash, reference: rand() < 0.5 ? `NIC chq ${304100 + p}` : "Cash voucher",
          createdBy: accountant, createdAt: at(sDate, 16),
        });
      } else if (roll < 0.75 && daysAgo > 4) {
        const part = Math.round((amount * (0.3 + rand() * 0.4)) / 500) * 500;
        const sDate = toISO(addDays(fromISO(date), Math.min(daysAgo - 1, 3 + Math.floor(rand() * 10))));
        settlements.push({
          id: `${tenant.id}-ST-${p + 1}`, tenantId: tenant.id, purchaseId: id, date: sDate, amount: part,
          paidFrom: ACC.cash, reference: "Part payment, balance at month-end", createdBy: accountant, createdAt: at(sDate, 15),
        });
      }
    }

    // Utility payments – daily operating costs paid on the spot
    const UTILITIES: { category: string; description: string; payee: string; min: number; max: number; from: string }[] = [
      { category: "Electricity & Water", description: "NEA electricity bill", payee: "Nepal Electricity Authority", min: 38000, max: 62000, from: ACC.bank },
      { category: "Electricity & Water", description: "Water tanker 2 trips", payee: "Bagmati Water Supply", min: 4000, max: 7000, from: ACC.cash },
      { category: "Daily Supplies", description: "Fresh vegetables and herbs for today's event", payee: "Kalimati morning market", min: 3500, max: 9000, from: ACC.petty },
      { category: "Daily Supplies", description: "Ice blocks and lemons", payee: "", min: 800, max: 2500, from: ACC.petty },
      { category: "Cleaning Supplies", description: "Phenyl, dishwash and gloves", payee: "Shree Cleaning Mart", min: 1500, max: 4500, from: ACC.cash },
      { category: "Repairs & Maintenance", description: "Plumber – kitchen sink leak", payee: "Ram Plumbing Works", min: 2500, max: 6500, from: ACC.cash },
      { category: "Repairs & Maintenance", description: "Generator servicing", payee: "Everest Power Service", min: 8000, max: 15000, from: ACC.bank },
      { category: "Daily Wages", description: "Waiters and helpers for the evening event", payee: "Event staff (12 people)", min: 12000, max: 30000, from: ACC.cash },
      { category: "Transport & Fuel", description: "Diesel for generator and van", payee: "Sajha Petrol Pump", min: 3000, max: 9000, from: ACC.cash },
      { category: "LPG & Fuel", description: "Emergency LPG cylinder, paid cash", payee: "Local gas shop", min: 1900, max: 3800, from: ACC.petty },
    ];
    const expenseCount = tenant.id === "t1" ? 34 : 16;
    for (let e = 0; e < expenseCount; e++) {
      const u = UTILITIES[Math.floor(rand() * UTILITIES.length)];
      const date = toISO(addDays(today, -Math.floor(rand() * 76)));
      const amount = Math.round((u.min + rand() * (u.max - u.min)) / 100) * 100;
      expenses.push({
        id: `${tenant.id}-EX-${e + 1}`, tenantId: tenant.id, date, category: u.category, description: u.description, payee: u.payee, amount,
        paidFrom: u.from, reference: u.from === ACC.bank ? `Bank ref ${700200 + e}` : rand() < 0.5 ? `Receipt #${120 + e}` : "",
        createdBy: rand() < 0.6 ? accountant : kitchen, createdAt: at(date, 9 + Math.floor(rand() * 9)),
      });
    }
    // One duplicate entry caught and reversed – the original stays in history
    const dup = expenses.find((x) => x.tenantId === tenant.id && x.category === "Electricity & Water" && x.description.startsWith("NEA"));
    if (dup) {
      const rDate = toISO(addDays(fromISO(dup.date), 2));
      dup.reversal = { date: rDate, at: at(rDate, 17), by: accountant, reason: "Entered twice – same NEA bill was already recorded" };
    }

    // Fund transfers: cash banked after big events, petty cash topped up
    const transferCount = tenant.id === "t1" ? 6 : 3;
    for (let t = 0; t < transferCount; t++) {
      const toBank = t % 2 === 0;
      const date = toISO(addDays(today, -(3 + Math.floor(rand() * 70))));
      transfers.push({
        id: `${tenant.id}-TR-${t + 1}`, tenantId: tenant.id, date,
        from: toBank ? ACC.cash : ACC.bank, to: toBank ? ACC.bank : ACC.petty,
        amount: toBank ? Math.round((150000 + rand() * 450000) / 5000) * 5000 : Math.round((15000 + rand() * 10000) / 1000) * 1000,
        reference: toBank ? `Cash deposit slip ${55120 + t}` : "Petty cash top-up",
        createdBy: accountant, createdAt: at(date, 12),
      });
    }
    // One authorised adjustment: petty cash count came up short
    const adjDate = toISO(addDays(today, -9));
    adjustments.push({
      id: `${tenant.id}-AJ-1`, tenantId: tenant.id, date: adjDate, account: ACC.petty, direction: "decrease", amount: 350,
      reason: "Month-end petty cash count short by Rs 350 – approved by owner", createdBy: accountant, createdAt: at(adjDate, 18),
    });

    // Monthly periods: older months closed after review, last month waiting for review, this month open
    const thisKey = bsMonth(todayISO).key;
    const seen = new Set<string>();
    for (let d = fromISO(tenant.booksOpenedAt); toISO(d) <= todayISO; d = addDays(d, 1)) {
      const m = bsMonth(toISO(d));
      if (seen.has(m.key)) continue;
      seen.add(m.key);
      const isCurrent = m.key === thisKey;
      const monthEnd = toISO(addDays(d, 32));
      periods.push({
        tenantId: tenant.id, key: m.key, label: m.label,
        status: isCurrent ? "Open" : "Closed",
        history: isCurrent ? [] : [{ action: "Sent for review", by: accountant, at: `${monthEnd}T10:30:00` }, { action: "Closed", by: tenant.id === "t1" ? "Krishna Shrestha" : "Krishna Shrestha", at: `${monthEnd}T18:05:00` }],
      });
    }
    // Last month is still being reviewed; the month before was reopened once to add a missed bill
    const prev = periods.filter((x) => x.tenantId === tenant.id);
    if (prev.length >= 2) {
      const last = prev[prev.length - 2];
      last.status = "Pending Review";
      last.history = [{ action: "Sent for review", by: accountant, at: `${toISO(addDays(today, -2))}T10:30:00` }];
    }
    if (prev.length >= 3) {
      const older = prev[prev.length - 3];
      older.history.push(
        { action: "Reopened", by: "Krishna Shrestha", at: `${toISO(addDays(today, -20))}T09:12:00`, reason: "Missed NEA electricity bill for the month" },
        { action: "Closed", by: "Krishna Shrestha", at: `${toISO(addDays(today, -20))}T09:40:00` },
      );
    }

    const tInv = inventory.filter((i) => i.tenantId === tenant.id);
    for (let m = 0; m < 16; m++) {
      const item = tInv[Math.floor(rand() * tInv.length)];
      const purchase = rand() < 0.45;
      movements.push({
        id: `${tenant.id}-MV-${m}`, tenantId: tenant.id,
        date: toISO(addDays(today, -Math.floor(rand() * 14))), itemId: item.id,
        type: purchase ? "Purchase" : "Consumed",
        qty: Math.round(purchase ? item.reorderLevel * 0.8 : item.reorderLevel * 0.3),
        reference: purchase ? `${tenant.id}-PO-${1 + Math.floor(rand() * 8)}` : bookings.filter((b) => b.tenantId === tenant.id)[m]?.id ?? "Kitchen",
      });
    }
  }

  // Activity history for the last 10 days, attributed to the venue's staff
  const STAFF: Record<string, { id: string; name: string; role: string }[]> = {
    t1: [
      { id: "u3", name: "Sabina Gurung", role: "Front desk" },
      { id: "u2", name: "Ram Bahadur Thapa", role: "Manager" },
      { id: "u4", name: "Bishnu Adhikari", role: "Accountant" },
    ],
    t2: [
      { id: "u7", name: "Anish (Pokhara desk)", role: "Front desk" },
      { id: "u6", name: "Sunita Poudel", role: "Manager" },
    ],
  };
  const arand = rng(99);
  const stamp = (date: string) => `${date}T${String(9 + Math.floor(arand() * 10)).padStart(2, "0")}:${String(Math.floor(arand() * 60)).padStart(2, "0")}:00`;
  const recent = (d: string) => d >= toISO(addDays(today, -10)) && d <= todayISO;
  for (const t of TENANTS) {
    const staff = STAFF[t.id];
    const pick = () => staff[Math.floor(arand() * staff.length)];
    const add = (date: string, a: Omit<Activity, "id" | "tenantId" | "at" | "userId" | "userName" | "role">, who = pick()) =>
      activity.push({ id: `${t.id}-AC-${activity.length}`, tenantId: t.id, at: stamp(date), userId: who.id, userName: who.name, role: who.role, ...a });
    for (const b of bookings.filter((x) => x.tenantId === t.id && recent(x.createdAt)))
      add(b.createdAt, { action: "Created booking", detail: `${b.eventType} for ${b.customer.name} on ${b.date}`, ref: b.id });
    for (const p of payments.filter((x) => x.tenantId === t.id && recent(x.date)))
      add(p.date, {
        action: p.kind === "Refund" ? "Issued refund" : "Took payment",
        detail: `Rs. ${p.amount.toLocaleString("en-IN")} by ${p.method}`,
        ref: p.bookingId,
        amount: p.amount,
        flag: p.kind === "Refund" ? "refund" : undefined,
      }, p.kind === "Refund" ? staff.find((s) => s.role === "Accountant" || s.role === "Manager") : undefined);
    for (const e of enquiries.filter((x) => x.tenantId === t.id && recent(x.createdAt)))
      add(e.createdAt, { action: "Logged a call", detail: `${e.name} – ${e.eventType}, ${e.source}`, ref: e.id });
    const tb = bookings.filter((x) => x.tenantId === t.id && x.discount >= 15000);
    for (const b of tb.slice(0, 2))
      add(toISO(addDays(today, -Math.floor(arand() * 5))), {
        action: "Gave discount",
        detail: `Rs. ${b.discount.toLocaleString("en-IN")} to ${b.customer.name}`,
        ref: b.id,
        flag: "discount",
      }, staff.find((s) => s.role === "Manager"));
    const cx = bookings.find((x) => x.tenantId === t.id && x.status === "Cancelled" && x.date >= todayISO);
    if (cx)
      add(toISO(addDays(today, -2)), { action: "Cancelled booking", detail: `${cx.eventType} for ${cx.customer.name}`, ref: cx.id, flag: "cancel" }, staff.find((s) => s.role === "Manager"));
  }
  activity.sort((a, b) => b.at.localeCompare(a.at));

  movements.sort((a, b) => b.date.localeCompare(a.date));
  purchases.sort((a, b) => b.date.localeCompare(a.date));
  settlements.sort((a, b) => b.date.localeCompare(a.date));
  expenses.sort((a, b) => b.date.localeCompare(a.date));
  transfers.sort((a, b) => b.date.localeCompare(a.date));
  return { halls, packages, services, bookings, payments, inventory, movements, purchases, settlements, expenses, transfers, adjustments, accounts, periods, enquiries, waitlist, activity };
}
