import path from "node:path";
import { spawnSync } from "node:child_process";
import { loadEnv, ROOT } from "./env";
import { startPostgres } from "./localdb";
import { migrate } from "./migrations";

export const DATA_DIR = path.join(ROOT, ".data/postgres");

/** Everything the app needs before it can start: a database, its tables, and (on this computer) sample data */
export async function ready(opts: { seed: boolean }) {
  const env = loadEnv();
  const pg = env.local ? await startPostgres({ dir: DATA_DIR, url: env.adminUrl }) : { started: false, stop: async () => {} };
  if (pg.started) console.log(`Database: started (${path.relative(ROOT, DATA_DIR)})`);
  await migrate(env.adminUrl, env.appUrl, (m) => console.log(m));
  if (opts.seed && env.local) {
    const r = spawnSync(process.execPath, [path.join(ROOT, "node_modules/tsx/dist/cli.mjs"), path.join(ROOT, "scripts/seed.ts")], { stdio: "inherit", cwd: ROOT, env: process.env });
    if (r.status !== 0) {
      await pg.stop();
      throw new Error("Could not enter the sample data. Run `npm run db:reset` to start clean.");
    }
  }
  return pg;
}
