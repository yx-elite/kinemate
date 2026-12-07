import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const port = 3100;
const secondPort = 3110;
// Settings for test runs live here, never in your real settings folder.
export const testHome = path.resolve(".cache", "e2e-home");
// A second helper with its own settings and its own person acts as another computer.
export const secondHome = path.resolve(".cache", "e2e-home-second");
export const secondHelper = `http://127.0.0.1:${secondPort}`;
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
  // Playwright starts these one after another, so the second one starts after the build.
  webServer: [
    {
      command: process.env.CI ? `pnpm start --port ${port}` : `pnpm build && pnpm start --port ${port}`,
      url: `http://127.0.0.1:${port}`,
      env: { KINEMATE_HOME: testHome, KINEMATE_USER: "Engineer A", KINEMATE_COMPUTER: "Computer A" },
      // Never reuse a server: one started without KINEMATE_HOME would write your real settings.
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: `pnpm start --port ${secondPort}`,
      url: secondHelper,
      env: { KINEMATE_HOME: secondHome, KINEMATE_USER: "Engineer B", KINEMATE_COMPUTER: "Computer B" },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
