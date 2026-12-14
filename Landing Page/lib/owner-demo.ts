// Sample data for the owner pages: one venue (Royal Garden Banquet), December 2026.
// Figures agree with each other: December's net matches the preview card, open balances
// match booked dates on the calendar.

export const months = [
  { m: "Jul", income: 620000, expenses: 410000 },
  { m: "Aug", income: 540000, expenses: 390000 },
  { m: "Sep", income: 780000, expenses: 460000 },
  { m: "Oct", income: 1120000, expenses: 610000 },
  { m: "Nov", income: 1840000, expenses: 930000 },
  { m: "Dec", income: 405000, expenses: 141000, partial: true },
].map((r) => ({ ...r, profit: r.income - r.expenses }));

export const novIncome = [
  { label: "Catering", amt: 1210000 },
  { label: "Hall rent", amt: 420000 },
  { label: "Decoration and extras", amt: 210000 },
];
export const novExpenses = [
  { label: "Food and kitchen", amt: 480000 },
  { label: "Staff wages", amt: 190000 },
  { label: "Decor vendors", amt: 120000 },
  { label: "Utilities", amt: 75000 },
  { label: "Maintenance", amt: 65000 },
];

export const receivables = [
  { who: "Joshi engagement", note: "Balance for 30 Nov", amt: 60000, status: "overdue" as const, when: "8 days overdue" },
  { who: "Tamang birthday", note: "Balance for Sat 12 Dec", amt: 45000, status: "soon" as const, when: "Due in 4 days" },
  { who: "Shrestha wedding", note: "Balance for Sat 19 Dec", amt: 340000, status: "ok" as const, when: "Due in 11 days" },
];
export const payables = [
  { who: "Himal Decor", note: "Stage and flowers, 12–13 Dec", amt: 38000, when: "Due 15 Dec" },
  { who: "Everest Grocers", note: "Kitchen supplies, December", amt: 72000, when: "Due 20 Dec" },
];

// Shrestha wedding: 450 guests × Rs 1,450 + Rs 40,000 hall rent
export const wedding = {
  name: "Shrestha wedding", contact: "Ramesh Shrestha", phone: "98XXXXXX21",
  date: "Sat 19 Dec 2026", space: "Garden Lawn", guests: 450, perPlate: 1450, hallRent: 40000,
  advance: 352500,
  costs: [
    { label: "Food and kitchen", amt: 182000 },
    { label: "Himal Decor, stage and flowers", amt: 64000 },
    { label: "Staff, 14 people", amt: 42000 },
    { label: "Lights and generator", amt: 22000 },
  ],
};
export const weddingTotal = wedding.guests * wedding.perPlate + wedding.hallRent;

// Hall timeline, 14–20 Dec. start/len are day indexes (0 = Mon 14).
export const halls = [
  { name: "Grand Hall", events: [{ start: 4, len: 1, label: "Karki reception" }, { start: 5, len: 1, label: "Rai wedding" }] },
  { name: "Garden Lawn", events: [{ start: 4, len: 1, label: "Hold · Basnet", hold: true }, { start: 5, len: 1, label: "Shrestha wedding" }, { start: 6, len: 1, label: "Lama reception" }] },
  { name: "Crystal Room", events: [{ start: 1, len: 1, label: "Office lunch" }, { start: 3, len: 2, label: "Workshop, 2 days" }] },
];
export const timelineDays = ["Mon 14", "Tue 15", "Wed 16", "Thu 17", "Fri 18", "Sat 19", "Sun 20"];
