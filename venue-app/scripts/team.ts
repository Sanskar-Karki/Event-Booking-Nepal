import { parseArgs } from "node:util";
import { asker, isPhone } from "./lib/ask";
import { ready } from "./lib/ready";

// npm run team                       puts somebody on the team that runs the service
// npm run team -- --phone X --remove takes them off it again
// The team sees every venue, its plan and its owner under /platform, never what is in a venue's books.
const { values: given } = parseArgs({ options: { name: { type: "string" }, phone: { type: "string" }, remove: { type: "boolean" } } });

const db = await ready({ seed: false });
process.env.DATABASE_URL = process.env.ADMIN_DATABASE_URL; // only the database owner may choose the team
const { anonymous, pool, sql } = await import("../src/server/core/db");
const { hashPassword } = await import("../src/server/core/auth");
const { readable } = await import("../src/server/core/signup");
const { plainPhone } = await import("../src/shared/phone");

const { ask, close } = asker();
try {
  const phone = plainPhone(await ask(given.phone, "Phone, used to sign in", isPhone));
  const known = await anonymous((tx) => tx.maybe<{ id: number; name: string }>(sql`select id, name from users where phone = ${phone}`));
  if (given.remove) {
    const gone = known && (await anonymous((tx) => tx.run(sql`delete from service_staff where user_id = ${known.id}`)));
    console.log(gone ? `\n${known.name} is no longer on the team.` : `\nNobody on the team signs in with ${phone}.`);
  } else {
    const name = known?.name ?? (await ask(given.name, "Name", (s) => s.trim().length > 1));
    const password = known ? null : readable();
    const hash = password && (await hashPassword(password));
    await anonymous(async (tx) => {
      const { id } = known ?? (await tx.one<{ id: number }>(sql`insert into users (name, phone, password_hash, password_given) values (${name}, ${phone}, ${hash}, true) returning id`));
      await tx.run(sql`insert into service_staff (user_id) values (${id}) on conflict do nothing`);
    });
    console.log(`\n${name} is on the team. All venues are at /platform.`);
    console.log(password ? `Sign in with ${phone} and this password: ${password}\nIt is shown only once. Change it after signing in.` : "Sign in with the phone and password they already use.");
  }
  const team = await anonymous((tx) => tx.many<{ name: string; phone: string }>(sql`select u.name, u.phone from service_staff s join users u on u.id = s.user_id order by s.created_at`));
  console.log(`On the team now: ${team.map((p) => `${p.name} (${p.phone})`).join(", ") || "nobody"}`);
} catch (e) {
  console.error(`\n${(e as Error).message}`);
  process.exitCode = 1;
} finally {
  close();
  await pool().end();
  await db.stop();
}
