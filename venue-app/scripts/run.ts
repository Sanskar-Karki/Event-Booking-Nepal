import { spawn } from "node:child_process";
import path from "node:path";
import { ROOT } from "./lib/env";
import { ready } from "./lib/ready";

// Starts the database if it is not running, brings its tables up to date, then starts the app.
const mode = process.argv[2] === "start" ? "start" : "dev";
const port = process.env.PORT ?? "3400";
const pg = await ready({ seed: true });
// With one-click sample logins on, only this computer may open the app, unless HOST says otherwise.
const host = process.env.HOST ?? (process.env.DEMO_LOGINS === "1" ? "localhost" : undefined);
const app = spawn(process.execPath, [path.join(ROOT, "node_modules/next/dist/bin/next"), mode, "-p", port, ...(host ? ["-H", host] : [])], { stdio: "inherit", cwd: ROOT, env: process.env });
let stopping = false;
const stop = async (code: number) => {
  if (stopping) return;
  stopping = true;
  app.kill("SIGTERM");
  await pg.stop().catch(() => {});
  process.exit(code);
};
app.on("exit", (code) => void stop(code ?? 0));
process.on("SIGINT", () => void stop(0));
process.on("SIGTERM", () => void stop(0));
