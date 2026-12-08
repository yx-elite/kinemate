import { rm } from "node:fs/promises";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { secondHelper, testWorkspaces } from "../playwright.config";
import { ask, makeLine } from "./helpers";

const folder = path.join(testWorkspaces, "home");
const card = (page: Page, name: string) => page.getByRole("main").getByRole("listitem").filter({ has: page.getByRole("link", { name: `Open ${name}` }) });

// Each test starts with an empty recent list.
test.beforeEach(async ({ baseURL }) => {
  const cleared = await fetch(`${baseURL}/api/workspaces/recent`, { method: "DELETE", headers: { origin: baseURL! } });
  expect(cleared.ok).toBe(true);
});
test.afterEach(() => rm(folder, { recursive: true, force: true }));

test("a module someone else builds shows as a face on its workspace card, opens from the list, and goes when they stop", async ({ page, baseURL }) => {
  const workspace = await makeLine(baseURL!, folder);
  await ask(secondHelper, "workspaces/open", { path: workspace.path });
  const lock = { route: `workspaces/${workspace.id}/modules/infeed/lock`, window: crypto.randomUUID() };
  await ask(secondHelper, lock.route, { window: lock.window, action: "take" });

  await page.goto("/");
  const summary = card(page, "Line").getByRole("button", { name: "1 active" });
  await expect(summary.getByRole("img", { name: "Engineer B" })).toBeVisible();
  // Pointing at the card first slides "Open" in, which moves the faces aside.
  await card(page, "Line").hover();
  await summary.hover();
  const row = page.getByRole("list", { name: "Building now" }).getByRole("link");
  await expect(row).toHaveText(/Engineer B\s*Infeed/);
  await row.click();
  await expect(page).toHaveURL(/\/modules\/infeed$/);

  await ask(secondHelper, lock.route, { window: lock.window, action: "stop" });
  await page.goto("/");
  await expect(card(page, "Line").getByRole("link", { name: "Open Line" })).toBeVisible();
  await expect(summary).toBeHidden({ timeout: 10_000 });
});

test("home with 20 workspaces loads, with who builds what, in under 300 ms", async ({ page, baseURL }) => {
  for (let i = 0; i < 20; i++) await makeLine(baseURL!, path.join(folder, `line-${i}`));
  // The first load also warms up the server, so only the second one counts.
  await page.goto("/");
  const builders = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/workspaces");
  await page.goto("/");
  await builders;
  await expect(page.getByRole("main").getByRole("link", { name: "Open Line" })).toHaveCount(20);
  const loaded = await page.evaluate(() => Math.max(...performance.getEntriesByType("resource").filter((entry) => entry.name.endsWith("/api/workspaces")).map((entry) => (entry as PerformanceResourceTiming).responseEnd)));
  console.log(`Home with 20 workspaces and their builders loaded in ${Math.round(loaded)} ms`);
  expect(loaded).toBeLessThan(300);
});
