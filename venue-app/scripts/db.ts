import { ready } from "./lib/ready";

// Keeps only the database running, for looking at it with psql or TablePlus
const pg = await ready({ seed: false });
if (!pg.started) console.log("The database was already running.");
else {
  console.log("Press Ctrl+C to stop. The address is ADMIN_DATABASE_URL in .env.local.");
  const stop = () => void pg.stop().then(() => process.exit(0));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  setInterval(() => {}, 1 << 30);
}
