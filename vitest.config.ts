import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // The web app's `@/` alias, so tests can load its helper routes.
  resolve: { alias: [{ find: /^@\//, replacement: fileURLToPath(new URL("./apps/web/src/", import.meta.url)) }] },
  test: {
    include: ["{apps,packages}/*/src/**/*.test.{ts,tsx}"],
    passWithNoTests: true,
  },
});
