import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { venue, ago, code, makeEvent, opened, owner, R, today, type Venue } from "./helpers";
import { write } from "@/server/core/db";
import { addDays } from "@/shared/dates";
import * as ev from "@/server/core/events";
import * as money from "@/server/modules/accounts/money";
import * as S from "@/shared/schemas";

// These tests skip the app completely and attack the database with raw SQL, signed in as the app's own role.

let a: Venue;
let b: Venue;
let raw: pg.Client;

beforeAll(async () => {
  [a, b] = [await venue(), await venue()];
  for (const v of [a, b])
    await write(v.ctx, (tx) => money.expense(tx, v.ctx, S.expense.parse({ date: ago(3), accountId: v.acc("Main Cash"), lines: [{ accountId: v.acc("Daily Supplies"), description: "Ice", net: R(500) }] })));
  raw = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await raw.connect();
  for (const v of [a, b])
    await attack(v, [`insert into halls (tenant_id, name) values ($1, 'Grand Hall')`, [v.id]], [`insert into price_items (tenant_id, kind, name, price) values ($1, 'menu', 'Gold', 120000)`, [v.id]], [`insert into calendar_days (tenant_id, day, wedding) values ($1, $2, true)`, [v.id, today]]);
});
afterAll(() => raw.end());

/** Runs statements in one transaction for a venue and reports what the database said */
async function attack(v: Venue | null, ...statements: [string, unknown[]?][]): Promise<string> {
  await raw.query("begin");
  try {
    if (v) await raw.query("select set_config('app.tenant_id', $1, true)", [String(v.id)]);
    for (const [q, p] of statements) await raw.query(q, p ?? []);
    await raw.query("commit");
    return "OK";
  } catch (e) {
    await raw.query("rollback");
    return (e as { code: string }).code;
  }
}
const entry = (v: Venue, date = today, type = "journal", amount = 1000): [string, unknown[]] => [
  `insert into journal_entries (tenant_id, number, type, entry_date, period_id, amount, narration, created_by_name) values ($1, 'X', $2, $3, 0, $4, 'attack', 'attacker')`,
  [v.id, type, date, amount],
];
const line = (v: Venue, acc: string, debit: number, credit: number, n: number): [string, unknown[]] => [
  `insert into journal_lines (tenant_id, entry_id, line_no, entry_date, account_id, debit, credit) values ($1, (select max(id) from journal_entries), $2, '2000-01-01', $3, $4, $5)`,
  [v.id, n, v.acc(acc), debit, credit],
];

describe("the role the app runs as", () => {
  it("is not a superuser and does not bypass row security", async () => {
    const r = await raw.query("select current_user, rolsuper, rolbypassrls from pg_roles where rolname = current_user");
    expect(r.rows[0]).toEqual({ current_user: "mandap_app", rolsuper: false, rolbypassrls: false });
  });
  it("accepts a correct entry, so the refusals below mean something", async () => {
    expect(await attack(a, entry(a), line(a, "Main Cash", 1000, 0, 1), line(a, "Other Income", 0, 1000, 2))).toBe("OK");
  });
});

describe("the ledger cannot be corrupted", () => {
  it("refuses an unbalanced entry", async () => {
    expect(await attack(a, entry(a), line(a, "Main Cash", 1000, 0, 1), line(a, "Other Income", 0, 900, 2))).toBe("MA008");
  });
  it("refuses an entry with no lines, and one whose headline amount is wrong", async () => {
    expect(await attack(a, entry(a))).toBe("MA008");
    expect(await attack(a, entry(a, today, "journal", 5), line(a, "Main Cash", 1000, 0, 1), line(a, "Other Income", 0, 1000, 2))).toBe("MA008");
  });
  it("refuses to edit or delete posted rows", async () => {
    for (const t of ["journal_entries", "journal_lines", "audit_log", "bill_lines", "sales_documents", "voucher_counters"]) {
      expect(await attack(a, [`delete from ${t}`]), t).toBe("42501"); // no permission at all
      expect(await attack(a, [`update ${t} set tenant_id = tenant_id`]), t).toBe("42501");
    }
  });
  it("refuses even the database owner", async () => {
    const o = new pg.Client({ connectionString: process.env.ADMIN_DATABASE_URL });
    await o.connect();
    expect(await code(o.query("update journal_entries set amount = 1"))).toBe("MA004");
    expect(await code(o.query("delete from journal_lines"))).toBe("MA004");
    expect(await code(o.query("truncate journal_lines cascade"))).toBe("MA004");
    await o.end();
  });
  it("refuses to add lines to an old entry, even balanced ones", async () => {
    expect(await attack(a, line(a, "Main Cash", 500, 0, 8), line(a, "Other Income", 0, 500, 9))).toBe("MA004");
  });
  it("refuses dates in the future or before the books opened", async () => {
    expect(await attack(a, entry(a, addDays(today, 1)))).toBe("MA003");
    expect(await attack(a, entry(a, addDays(opened, -1)))).toBe("MA007");
  });
  it("keeps customer and supplier accounts tied to an event or a bill", async () => {
    expect(await attack(a, entry(a), line(a, "Customer Advances", 0, 1000, 1))).toBe("MA006");
    expect(await attack(a, entry(a), line(a, "Supplier Bills Payable", 0, 1000, 1))).toBe("MA006");
  });
  it("stamps the real time on every entry, whatever the app sends", async () => {
    await raw.query("begin");
    await raw.query("select set_config('app.tenant_id', $1, true)", [String(a.id)]);
    const r = await raw.query(`insert into journal_entries (tenant_id, number, type, entry_date, period_id, amount, narration, created_by_name, created_at) values ($1, 'X', 'journal', $2, 0, 1, 'x', 'x', '2001-01-01') returning created_at > now() - interval '1 minute' as fresh`, [a.id, today]);
    await raw.query("rollback");
    expect(r.rows[0].fresh).toBe(true);
  });
});

describe("venues cannot see or touch each other", () => {
  const tables = ["journal_entries", "journal_lines", "accounts", "audit_log", "periods", "tax_rates", "memberships", "tenants", "voucher_counters", "halls", "price_items", "calendar_days"];
  it("shows each venue only its own rows", async () => {
    for (const t of tables) {
      await raw.query("begin");
      await raw.query("select set_config('app.tenant_id', $1, true)", [String(a.id)]);
      const col = t === "tenants" ? "id" : "tenant_id";
      const r = await raw.query(`select count(*)::int as n, count(*) filter (where ${col} <> $1)::int as other from ${t}`, [a.id]);
      await raw.query("commit");
      expect(r.rows[0].n, t).toBeGreaterThan(0);
      expect(r.rows[0].other, t).toBe(0);
    }
  });
  it("shows nothing when no venue is selected", async () => {
    for (const t of tables) expect((await raw.query(`select 1 from ${t}`)).rowCount, t).toBe(0);
  });
  // so a table added later cannot be forgotten
  it("has row security on every table, and a rule by venue wherever the app may read", async () => {
    const { rows } = await owner.query<{ name: string; locked: boolean; readable: boolean; rules: string | null }>(`
      select c.relname as name, c.relrowsecurity as locked,
        has_table_privilege('mandap_app', c.oid, 'select') or has_any_column_privilege('mandap_app', c.oid, 'select') as readable,
        (select string_agg(coalesce(pg_get_expr(p.polqual, p.polrelid), pg_get_expr(p.polwithcheck, p.polrelid)), ' | ') from pg_policy p where p.polrelid = c.oid) as rules
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname <> 'schema_migrations'`);
    expect(rows.length).toBeGreaterThan(25);
    expect(rows.filter((t) => !t.locked).map((t) => t.name)).toEqual([]);
    expect(rows.filter((t) => t.readable && !t.rules?.includes("app.tenant_id()")).map((t) => t.name)).toEqual([]);
  });
  it("refuses to write into another venue", async () => {
    expect(await attack(a, entry(b))).toBe("42501");
    expect(await attack(a, [`insert into suppliers (tenant_id, name) values ($1, 'x')`, [b.id]])).toBe("42501");
  });
  it("refuses a line that points at another venue's account", async () => {
    expect(await attack(a, entry(a), [`insert into journal_lines (tenant_id, entry_id, line_no, entry_date, account_id, debit) values ($1, (select max(id) from journal_entries), 1, now(), $2, 1000)`, [a.id, b.acc("Main Cash")]])).toBe("MA005");
  });
  it("refuses a booking in another venue's hall", async () => {
    expect(await attack(a, [`insert into events (tenant_id, booking_ref, event_ref, customer_name, event_type, event_date, hall_id) select $1, 'X-1', 'X-1', 'x', 'Wedding', $2, max(id) from halls`, [a.id, today]])).toBe("OK");
    const theirs = (await owner.query("select id from halls where tenant_id = $1", [b.id])).rows[0].id;
    expect(await attack(a, [`insert into events (tenant_id, booking_ref, event_ref, customer_name, event_type, event_date, hall_id) values ($1, 'X-2', 'X-2', 'x', 'Wedding', $2, $3)`, [a.id, today, theirs]])).toBe("23503");
  });
  it("hides password hashes, sessions and sign-in attempts", async () => {
    expect(await attack(a, ["select password_hash from users"])).toBe("42501");
    expect(await attack(a, ["select * from sessions"])).toBe("42501");
    expect(await attack(a, ["select * from login_attempts"])).toBe("42501");
    expect(await attack(a, ["insert into memberships values ($1, 1, 'Owner')", [a.id]])).toBe("42501");
  });
});

describe("closing a month", () => {
  it("goes in order, locks postings, and reopens newest first", async () => {
    const v = await venue();
    const post = (d: string) => attack(v, entry(v, d), line(v, "Main Cash", 1000, 0, 1), line(v, "Other Income", 0, 1000, 2));
    // periods are created by the app on first use
    await write(v.ctx, (tx) => money.transfer(tx, v.ctx, S.transfer.parse({ date: opened, fromId: v.acc("Main Cash"), toId: v.acc("Petty Cash"), amount: 100 })));
    await write(v.ctx, (tx) => money.transfer(tx, v.ctx, S.transfer.parse({ date: today, fromId: v.acc("Main Cash"), toId: v.acc("Petty Cash"), amount: 100 })));
    const set = (n: number, s: string) => attack(v, [`update periods set status = $1 where id = (select id from periods order by start_date offset $2 limit 1)`, [s, n]]);
    expect(await set(1, "closed")).toBe("MA012");
    expect(await post(opened)).toBe("OK");
    expect(await set(0, "closed")).toBe("OK");
    expect(await post(opened)).toBe("MA002");
    expect(await set(1, "closed")).toBe("OK");
    expect(await set(0, "open")).toBe("MA013");
    expect(await set(1, "open")).toBe("OK");
    expect(await set(0, "open")).toBe("OK");
    expect(await post(opened)).toBe("OK");
    expect(await attack(v, [`update periods set status = 'closed' where $1::date between start_date and end_date`, [today]])).toBe("MA011");
    expect(await attack(v, [`update periods set end_date = end_date - 1`])).toBe("MA004");
  });
});

describe("double booking is impossible in the database itself", () => {
  const put = (ref: string, shift: string, status = "confirmed"): [string, unknown[]] => [
    `insert into events (tenant_id, booking_ref, event_ref, customer_name, event_type, event_date, hall_id, shift, status) values ($1, $2, $2, 'x', 'Wedding', '2027-02-02', (select min(id) from halls), $3, $4)`,
    [b.id, ref, shift, status],
  ];
  it("refuses a second booking for the same hall and time, however it is written", async () => {
    expect(await attack(b, put("D-1", "Evening"))).toBe("OK");
    expect(await attack(b, put("D-2", "evening"))).toBe("23P01");
    expect(await attack(b, put("D-3", "Whole day"))).toBe("23P01");
    expect(await attack(b, put("D-4", ""))).toBe("23P01");
    expect(await attack(b, put("D-5", "Evening", "cancelled"))).toBe("OK");
    expect(await attack(b, put("D-6", "Morning", "tentative"))).toBe("OK");
    expect(await attack(b, [`update events set status = 'confirmed' where booking_ref = 'D-5'`])).toBe("23P01");
  });
});

describe("overpaying is impossible in the database itself", () => {
  it("refuses to take a customer's advance below zero", async () => {
    const e = await makeEvent(a);
    await write(a.ctx, (tx) => ev.collect(tx, a.ctx, e.id, S.collect.parse({ amount: R(1000), accountId: a.acc("Main Cash"), date: ago(12) })));
    const out = (n: number, amount: number): [string, unknown[]] => [`insert into journal_lines (tenant_id, entry_id, line_no, entry_date, account_id, debit, event_id) values ($1, (select max(id) from journal_entries), $2, now(), $3, $4, $5)`, [a.id, n, a.acc("Customer Advances"), amount, e.id]];
    expect(await attack(a, entry(a, today, "refund", R(1001)), out(1, R(1001)), line(a, "Main Cash", 0, R(1001), 2))).toBe("MA010");
    expect(await attack(a, entry(a, today, "refund", R(1000)), out(1, R(1000)), line(a, "Main Cash", 0, R(1000), 2))).toBe("OK");
  });
});
