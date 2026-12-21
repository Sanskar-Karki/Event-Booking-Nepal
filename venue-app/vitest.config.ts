import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: { globalSetup: "tests/global.ts", testTimeout: 30_000, hookTimeout: 60_000, fileParallelism: true, include: ["tests/**/*.test.ts"] },
});
