import { loadEnv } from "./lib/env";
import { migrate } from "./lib/migrations";

const env = loadEnv();
await migrate(env.adminUrl, env.appUrl, (s) => console.log(s));
console.log("Database is up to date.");
