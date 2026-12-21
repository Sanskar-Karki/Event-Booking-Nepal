import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Signing out and switching venue reload the whole page on purpose: nothing of the other venue may stay in memory.
      "@next/next/no-location-assign-relative-destination": "off",
      // (a(), b()) is used in short event handlers
      "@typescript-eslint/no-unused-expressions": "off",
    },
  },
  globalIgnores([".next/**", "next-env.d.ts", ".data/**"]),
]);

