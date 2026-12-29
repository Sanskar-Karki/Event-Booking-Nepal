import { randomInt } from "node:crypto";
import { hashPassword } from "../../src/server/core/auth";
import { sql, type Tx } from "../../src/server/core/db";
import { createChart } from "../../src/server/core/setup";
import { readable } from "../../src/server/core/signup";

export interface NewVenue {
  name: string;
  city: string;
  ownerName: string;
  ownerPhone: string;
  vat: boolean;
  /** First day of the books, ISO */
  opened: string;
}

/** A venue with empty books. Runs as the database owner. An owner who already has a login keeps their password. */
export async function createVenue(tx: Tx, v: NewVenue): Promise<{ id: number; password: string | null }> {
  const slug = `${v.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "venue"}-${randomInt(1e6)}`;
  const t = await tx.one<{ id: number }>(sql`insert into tenants (slug, name, city, vat_registered, books_open_date) values (${slug}, ${v.name}, ${v.city}, ${v.vat}, ${v.opened}) returning id`);
  await createChart(tx, t.id);
  let password: string | null = null;
  let u = await tx.maybe<{ id: number }>(sql`select id from users where phone = ${v.ownerPhone}`);
  if (!u) {
    password = readable();
    u = await tx.one<{ id: number }>(sql`insert into users (name, phone, password_hash, password_given) values (${v.ownerName}, ${v.ownerPhone}, ${await hashPassword(password)}, true) returning id`);
  }
  await tx.run(sql`insert into memberships (tenant_id, user_id, role) values (${t.id}, ${u.id}, 'Owner')`);
  return { id: t.id, password };
}
