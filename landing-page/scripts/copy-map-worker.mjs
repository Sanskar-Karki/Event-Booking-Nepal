// MapLibre runs its tile work in a Web Worker that the bundler does not copy,
// so serve the worker files from /public/maplibre. Runs before dev and build.
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const from = join("node_modules", "maplibre-gl", "dist");
const to = join("public", "maplibre");
mkdirSync(to, { recursive: true });
for (const f of readdirSync(from)) {
  if (/^maplibre-gl-(worker|shared)\.mjs$/.test(f)) copyFileSync(join(from, f), join(to, f));
}
console.log("map worker copied to public/maplibre");
