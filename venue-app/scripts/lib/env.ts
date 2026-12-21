import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = path.join(ROOT, ".env.local");

export const LOCAL_PORT = 54330;

/** Reads .env.local into process.env (never overriding what is already set). Creates it for local use on first run. */
export function loadEnv() {
  if (!existsSync(FILE) && !process.env.DATABASE_URL) {
    const owner = randomBytes(18).toString("hex");
    const app = randomBytes(18).toString("hex");
    writeFileSync(
      FILE,
      [
        "# Created by `npm run setup` for this computer. See .env.example for hosting on your own Postgres.",
        "LOCAL_DB=1",
        `ADMIN_DATABASE_URL=postgres://postgres:${owner}@localhost:${LOCAL_PORT}/mandap`,
        `DATABASE_URL=postgres://mandap_app:${app}@localhost:${LOCAL_PORT}/mandap`,
        "# Shows the demo sign-in buttons. Remove for real use.",
        "DEMO_LOGINS=1",
        "",
      ].join("\n"),
      { mode: 0o600 },
    );
  }
  if (existsSync(FILE))
    for (const line of readFileSync(FILE, "utf8").split("\n")) {
      const m = line.match(/^([A-Z_]+)=(.*)$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim();
    }
  const need = (k: string) => {
    const v = process.env[k];
    if (!v) throw new Error(`${k} is not set. See .env.example.`);
    return v;
  };
  return { local: process.env.LOCAL_DB === "1", adminUrl: need("ADMIN_DATABASE_URL"), appUrl: need("DATABASE_URL") };
}
