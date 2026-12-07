import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const port = 3100;
// Settings for test runs live here, never in your real settings folder.
export const testHome = path.resolve(".cache", "e2e-home");
// Workspaces made by the tests go here.
export const testWorkspaces = path.resolve(".cache", "e2e-workspaces");

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  forbidOnly: !!process.env.CI,
  // All tests share one server and one settings file, so they take turns.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: `http://127.0.0.1:${port}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: process.env.CI ? `pnpm start --port ${port}` : `pnpm build && pnpm start --port ${port}`,
    url: `http://127.0.0.1:${port}`,
    env: { KINEMATE_HOME: testHome },
    // Never reuse a server: one started without KINEMATE_HOME would write your real settings.
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
