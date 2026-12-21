import pg from "pg";
import { afterAll } from "vitest";
import { addDays, bsToISO, fiscalYearStart, todayNepal } from "@/shared/dates";
import { roleCan, type Role } from "@/shared/permissions";
import type { SystemKey } from "@/shared/types";
import { pool, read, sql, Tx, write, type Ctx } from "@/server/core/db";
import { hashPassword } from "@/server/core/auth";
import { createChart } from "@/server/core/setup";
import { createEvent } from "@/server/core/events";
import * as S from "@/shared/schemas";

export const today = todayNepal();
/** Books open at the start of last fiscal year, so there are always finished months to close */
export const opened = bsToISO(fiscalYearStart(today) - 1, 4, 1);
export const ago = (n: number) => addDays(today, -n);
export const R = (rupees: number) => Math.round(rupees * 100);

export const owner = new pg.Pool({ connectionString: process.env.ADMIN_DATABASE_URL, max: 4 });
afterAll(async () => {
  await owner.end();
  await pool().end();
  globalThis.__mandapPool = undefined;
});

let seq = 0;
export async function venue(opts: { vat?: boolean; policy?: "expense" | "inventory" } = {}) {
  const c = await owner.connect();
  try {
    const tag = `${process.pid}-${Date.now()}-${++seq}`;
    const t = (await c.query(`insert into tenants (slug, name, vat_registered, purchase_policy, books_open_date) values ($1, $2, $3, $4, $5) returning id`, [tag, `Venue ${tag}`, opts.vat ?? true, opts.policy ?? "expense", opened])).rows[0].id as number;
    const phone = `98${String(Date.now()).slice(-6)}${String(seq).padStart(3, "0")}${process.pid % 100}`;
    const u = (await c.query(`insert into users (name, phone, password_hash) values ('Test Owner', $1, $2) returning id`, [phone, await hashPassword("correct horse")])).rows[0].id as number;
    await c.query(`insert into memberships values ($1, $2, 'Owner')`, [t, u]);
    await createChart(new Tx(c), t);
    const as = (role: Role): Ctx => ({ tenantId: t, userId: u, userName: `Test ${role}`, role, can: (p) => roleCan(role, p) });
    const ctx = as("Owner");
    const accounts = await read(ctx, (tx) => tx.many<{ id: number; name: string; system_key: SystemKey | null }>(sql`select id, name, system_key from accounts where tenant_id = ${t}`));
    const id = (name: string) => accounts.find((a) => a.name === name)!.id;
    return { id: t, phone, ctx, as, acc: id };
  } finally {
    c.release();
  }
}
export type Venue = Awaited<ReturnType<typeof venue>>;

/** Balances by account name, debit positive */
export async function balances(v: Venue): Promise<Record<string, number>> {
  const rows = await read(v.ctx, (tx) => tx.many<{ name: string; b: number }>(sql`select a.name, sum(l.debit - l.credit)::bigint as b from journal_lines l join accounts a on a.id = l.account_id where l.tenant_id = ${v.id} group by a.name having sum(l.debit - l.credit) <> 0`));
  return Object.fromEntries(rows.map((r) => [r.name, r.b]));
}

export const makeEvent = (v: Venue, over: Partial<S.In<typeof S.eventCreate>> = {}) =>
  write(v.ctx, (tx) =>
    createEvent(tx, v.ctx, S.eventCreate.parse({ customerName: "Sita Shrestha", eventType: "Wedding", eventDate: ago(10), hallAmount: R(100000), cateringAmount: R(350000), serviceAmount: R(50000), ...over })),
  );

export async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "OK";
  } catch (e) {
    return (e as { code?: string }).code ?? String(e);
  }
}
export { R as rupees };
