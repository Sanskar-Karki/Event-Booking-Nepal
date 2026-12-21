import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { ROOT } from "./env";

/** Applies db/migrations/*.sql in order, each in its own transaction, and sets the app role's password. */
export async function migrate(adminUrl: string, appUrl: string, log: (s: string) => void = () => {}) {
  const c = new pg.Client({ connectionString: adminUrl });
  await c.connect();
  try {
    await c.query("select pg_advisory_lock(727301)"); // two deploys at once: the second waits
    await c.query("create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz not null default now())");
    const done = new Set((await c.query<{ name: string }>("select name from public.schema_migrations")).rows.map((r) => r.name));
    const dir = path.join(ROOT, "db/migrations");
    for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      if (done.has(name)) continue;
      await c.query("begin");
      try {
        await c.query(readFileSync(path.join(dir, name), "utf8"));
        await c.query("insert into public.schema_migrations (name) values ($1)", [name]);
        await c.query("commit");
      } catch (e) {
        await c.query("rollback");
        throw new Error(`Migration ${name} failed: ${(e as Error).message}`, { cause: e });
      }
      log(`applied ${name}`);
    }
    const u = new URL(appUrl);
    if (decodeURIComponent(u.username).split(".")[0] !== "mandap_app") throw new Error("DATABASE_URL must sign in as mandap_app (the restricted role), not as the database owner.");
    await c.query(`alter role mandap_app login password ${c.escapeLiteral(decodeURIComponent(u.password))}`);
  } finally {
    await c.end();
  }
}
