import pg from "pg";
import { loadEnv } from "./lib/env";
import { startPostgres } from "./lib/localdb";
import { DATA_DIR, ready } from "./lib/ready";

// npm run setup      creates the local database, its tables and the sample venues
// npm run db:reset   the same, after deleting everything in the LOCAL database
if (process.argv.includes("--reset")) {
  const env = loadEnv();
  const host = new URL(env.adminUrl).hostname;
  if (!env.local || !["localhost", "127.0.0.1"].includes(host)) throw new Error("Reset only works on the local sample database (LOCAL_DB=1).");
  const local = await startPostgres({ dir: DATA_DIR, url: env.adminUrl });
  const c = new pg.Client({ connectionString: env.adminUrl });
  await c.connect();
  await c.query("drop schema if exists app cascade; drop schema public cascade; create schema public");
  await c.end();
  console.log("Database: emptied");
  await (await ready({ seed: true })).stop();
  await local.stop();
} else {
  await (await ready({ seed: true })).stop();
}
console.log("Ready. Run `npm run dev`, or `npm run build && npm start`.");
