import { existsSync } from "node:fs";
import net from "node:net";
import EmbeddedPostgres from "embedded-postgres";

/** A real Postgres server that lives in a folder: no Docker, nothing installed system-wide. */
export async function startPostgres(opts: { dir: string; url: string; persistent?: boolean }) {
  const u = new URL(opts.url);
  const port = Number(u.port);
  const db = u.pathname.slice(1);
  if (await portOpen(port)) return { started: false, stop: async () => {} };
  const logs: string[] = [];
  const pg = new EmbeddedPostgres({
    databaseDir: opts.dir,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    port,
    persistent: opts.persistent ?? true,
    authMethod: "scram-sha-256",
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: (m) => void logs.push(String(m)),
    onError: (m) => void logs.push(String(m)),
  });
  try {
    if (!existsSync(`${opts.dir}/PG_VERSION`)) await pg.initialise();
    await pg.start();
  } catch (e) {
    throw new Error(`Could not start Postgres on port ${port}.\n${logs.slice(-8).join("\n")}`, { cause: e });
  }
  const c = pg.getPgClient();
  await c.connect();
  const exists = await c.query("select 1 from pg_database where datname = $1", [db]);
  if (!exists.rowCount) await c.query(`create database ${c.escapeIdentifier(db)}`);
  await c.end();
  return { started: true, stop: () => pg.stop() };
}

function portOpen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.connect({ port, host: "127.0.0.1" });
    s.once("connect", () => (s.destroy(), resolve(true)));
    s.once("error", () => resolve(false));
  });
}
