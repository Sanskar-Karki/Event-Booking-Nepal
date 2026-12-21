import { loadEnv } from "./lib/env";

const env = loadEnv();
// Sample history is entered as the database owner, the only role allowed to set past "created at" times.
process.env.DATABASE_URL = env.adminUrl;

const { seedDemo } = await import("./lib/seed-demo");
const { pool } = await import("../src/server/core/db");
try {
  await seedDemo();
} finally {
  await pool().end();
}
