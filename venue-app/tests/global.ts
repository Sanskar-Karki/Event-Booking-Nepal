import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { startPostgres } from "../scripts/lib/localdb";
import { migrate } from "../scripts/lib/migrations";

// A fresh, real Postgres server for every test run. The code under test signs in as the same restricted role as in production.
export default async function setup() {
  const dir = mkdtempSync(path.join(tmpdir(), "mandap-test-"));
  const port = 54400 + Math.floor(Math.random() * 400);
  process.env.ADMIN_DATABASE_URL = `postgres://postgres:owner@localhost:${port}/mandap_test`;
  process.env.DATABASE_URL = `postgres://mandap_app:app@localhost:${port}/mandap_test`;
  const pg = await startPostgres({ dir: path.join(dir, "pg"), url: process.env.ADMIN_DATABASE_URL, persistent: false });
  if (!pg.started) throw new Error(`port ${port} is busy`);
  await migrate(process.env.ADMIN_DATABASE_URL, process.env.DATABASE_URL);
  return async () => {
    await pg.stop();
    rmSync(dir, { recursive: true, force: true });
  };
}
