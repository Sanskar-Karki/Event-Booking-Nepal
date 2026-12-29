import pg from "pg";
import type { Permission, Role } from "@/shared/permissions";

// bigint → number. Paisa stay exact up to 9,00,71,99,25,47,409 rupees; anything larger is refused, never rounded.
pg.types.setTypeParser(20, (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new Error(`Number too large to be exact: ${v}`);
  return n;
});
pg.types.setTypeParser(1700, Number); // numeric: only used for quantities
pg.types.setTypeParser(1082, (v) => v); // date stays "yyyy-mm-dd"

declare global {
  var __mandapPool: pg.Pool | undefined;
}

export function pool(): pg.Pool {
  if (!globalThis.__mandapPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. Run `npm run setup` first.");
    globalThis.__mandapPool = new pg.Pool({ connectionString: url, max: Number(process.env.DB_POOL_MAX ?? 10), idleTimeoutMillis: 30_000, connectionTimeoutMillis: 8_000, statement_timeout: 20_000 });
    globalThis.__mandapPool.on("error", (e) => console.error("[db] idle connection error:", e.message));
  }
  return globalThis.__mandapPool;
}

/** A piece of SQL with its values kept apart, so nothing typed by a person ever becomes SQL text */
export class Sql {
  constructor(
    readonly strings: readonly string[],
    readonly values: readonly unknown[],
  ) {}
}
export const sql = (strings: TemplateStringsArray, ...values: unknown[]) => new Sql(strings, values);
export const empty = new Sql([""], []);
export const and = (parts: Sql[]): Sql => parts.reduce((a, b) => sql`${a} and ${b}`, sql`true`);

function compile(q: Sql, values: unknown[] = []): { text: string; values: unknown[] } {
  let text = q.strings[0];
  q.values.forEach((v, i) => {
    if (v instanceof Sql) text += compile(v, values).text;
    else {
      values.push(v);
      text += `$${values.length}`;
    }
    text += q.strings[i + 1];
  });
  return { text, values };
}

export class Tx {
  constructor(private client: pg.PoolClient) {}
  async many<T extends object>(q: Sql): Promise<T[]> {
    const { text, values } = compile(q);
    return (await this.client.query<T>(text, values)).rows;
  }
  async maybe<T extends object>(q: Sql): Promise<T | null> {
    return (await this.many<T>(q))[0] ?? null;
  }
  async one<T extends object>(q: Sql): Promise<T> {
    const r = await this.maybe<T>(q);
    if (!r) throw new Error("Expected one row, got none");
    return r;
  }
  async run(q: Sql): Promise<number> {
    const { text, values } = compile(q);
    return (await this.client.query(text, values)).rowCount ?? 0;
  }
}

/** Who is acting, and for which venue. Every service call takes one. */
export interface Ctx {
  tenantId: number;
  userId: number | null;
  userName: string;
  role: Role;
  can: (p: Permission) => boolean;
  /** The venue's trial or paid time is over: everything can be read, nothing changed */
  readOnly?: boolean;
  /** Only for replaying history when setting up demo data */
  clock?: string;
}

async function transaction<T>(begin: string, ctx: Ctx | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  let broken: Error | undefined;
  try {
    await client.query(begin);
    if (ctx) await client.query("select set_config('app.tenant_id', $1, true)", [String(ctx.tenantId)]);
    const out = await fn(new Tx(client));
    await client.query("commit"); // balance and overpayment rules are checked here
    return out;
  } catch (e) {
    await client.query("rollback").catch((x: Error) => (broken = x));
    throw e;
  } finally {
    client.release(broken);
  }
}

/** Runs `fn` as one all-or-nothing posting for the venue. Retries when Postgres picks this transaction to break a deadlock. */
export async function write<T>(ctx: Ctx, fn: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await transaction("begin", ctx, fn);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if ((code === "40P01" || code === "40001") && attempt < 4) {
        await new Promise((r) => setTimeout(r, 15 * attempt + Math.random() * 25));
        continue;
      }
      throw e;
    }
  }
}

/** Read-only, with one consistent snapshot so totals on a page always agree with each other */
export const read = <T>(ctx: Ctx, fn: (tx: Tx) => Promise<T>) => transaction("begin isolation level repeatable read read only", ctx, fn);

/** No venue selected: only the app.auth_* functions return anything here */
export const anonymous = <T>(fn: (tx: Tx) => Promise<T>) => transaction("begin", null, fn);
