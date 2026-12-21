import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { ready } from "./lib/ready";

// npm run venue
// Opens a real venue with empty books and an owner who can sign in. Asks for what is not given as an option.
const { values: given } = parseArgs({ options: { name: { type: "string" }, city: { type: "string" }, owner: { type: "string" }, phone: { type: "string" }, vat: { type: "string" }, opened: { type: "string" } } });

const db = await ready({ seed: false });
process.env.DATABASE_URL = process.env.ADMIN_DATABASE_URL; // only the database owner may add a venue
const { anonymous, pool } = await import("../src/server/core/db");
const { createVenue } = await import("./lib/new-venue");
const { bsToISO, formatBS, toBS, todayNepal } = await import("../src/shared/dates");

const rl = createInterface({ input: process.stdin, output: process.stdout });
const ask = async (value: string | undefined, question: string, ok: (s: string) => boolean, or = "") => {
  if (value !== undefined) {
    if (!ok(value)) throw new Error(`Not valid: ${question} "${value}"`);
    return value;
  }
  for (;;) {
    const a = (await rl.question(`${question}${or ? ` [${or}]` : ""}: `)).trim() || or;
    if (ok(a)) return a;
  }
};
const now = toBS(todayNepal());
try {
  const name = await ask(given.name, "Venue name", (s) => s.length > 1);
  const city = await ask(given.city, "City", (s) => s.length > 1);
  const ownerName = await ask(given.owner, "Owner's name", (s) => s.length > 1);
  const ownerPhone = await ask(given.phone, "Owner's phone, used to sign in", (s) => /^\+?\d{7,15}$/.test(s));
  const vat = (await ask(given.vat, "Registered for VAT? yes or no", (s) => /^(yes|no)$/i.test(s), "no")).toLowerCase() === "yes";
  const opened = await ask(given.opened, "First day of the books, as YYYY-MM-DD (AD)", (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)), bsToISO(now.year, now.month, 1));
  const { password } = await anonymous((tx) => createVenue(tx, { name, city, ownerName, ownerPhone, vat, opened }));
  console.log(`\n${name} is ready. Its books open on ${formatBS(opened)}.`);
  console.log(password ? `Sign in with ${ownerPhone} and this password: ${password}\nIt is shown only once. Change it after signing in.` : `${ownerPhone} already has a login. The new venue is in the list at the top left.`);
  console.log("Next: Accounts, then Opening balances.");
} finally {
  rl.close();
  await pool().end();
  await db.stop();
}
