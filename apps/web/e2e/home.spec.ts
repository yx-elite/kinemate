import { rm } from "node:fs/promises";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { secondHelper, testWorkspaces } from "../playwright.config";
import { ask, makeLine } from "./helpers";
import { changeSettings } from "./provider";

const folder = path.join(testWorkspaces, "home");
const card = (page: Page, name: string) => page.getByRole("main").getByRole("listitem").filter({ has: page.getByRole("link", { name: `Open ${name}` }) });

// Each test starts with an empty recent list.
test.beforeEach(async ({ baseURL }) => {
  const cleared = await fetch(`${baseURL}/api/workspaces/recent`, { method: "DELETE", headers: { origin: baseURL! } });
  expect(cleared.ok).toBe(true);
});
test.afterEach(() => rm(folder, { recursive: true, force: true }));

test("a module someone else builds shows as a face on its workspace card, opens from the list, and goes when they stop", { tag: ["@home", "@teamwork"] }, async ({ page, baseURL }) => {
  const workspace = await makeLine(baseURL!, folder);
  await ask(secondHelper, "workspaces/open", { path: workspace.path });
  const lock = { route: `workspaces/${workspace.id}/modules/infeed/lock`, window: crypto.randomUUID() };
  await ask(secondHelper, lock.route, { window: lock.window, action: "take" });

  await page.goto("/");
  const summary = card(page, "Line").getByRole("button", { name: "1 active" });
  await expect(summary.getByRole("img", { name: "Engineer B" })).toBeVisible();
  // Pointing at the card with one builder slides "Open" in beside the face.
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

/** Opens home with 20 workspaces. Returns how long the second load took to learn who builds what, in ms. */
async function loadHomeWith20(page: Page, baseURL: string): Promise<number> {
  for (let i = 0; i < 20; i++) await makeLine(baseURL, path.join(folder, `line-${i}`));
  // The first load also warms up the server, so only the second one counts.
  await page.goto("/");
  const builders = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/workspaces");
  await page.goto("/");
  expect((await builders).ok()).toBe(true);
  await expect(page.getByRole("main").getByRole("link", { name: "Open Line" })).toHaveCount(20);
  return page.evaluate(() => Math.max(...performance.getEntriesByType("resource").filter((entry) => entry.name.endsWith("/api/workspaces")).map((entry) => (entry as PerformanceResourceTiming).responseEnd)));
}

test("home with 20 workspaces shows every card and learns who builds what", { tag: ["@home"] }, async ({ page, baseURL }) => {
  await loadHomeWith20(page, baseURL!);
});

// A time limit on a shared CI runner measures the runner, so the limit is checked on your computer only.
test("home with 20 workspaces loads, with who builds what, in under 300 ms", { tag: ["@local", "@home"] }, async ({ page, baseURL }) => {
  const loaded = await loadHomeWith20(page, baseURL!);
  console.log(`Home with 20 workspaces and their builders loaded in ${Math.round(loaded)} ms`);
  expect(loaded).toBeLessThan(300);
});

test("a teammate sees the name and picture you chose in Settings on the module you build", { tag: ["@home", "@teamwork", "@settings"] }, async ({ page, baseURL }) => {
  const workspace = await makeLine(baseURL!, folder);
  await page.goto("/settings/profile");
  await page.getByLabel("Display name").fill("Ana Lim");
  await page.getByRole("radio", { name: "Lilac" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Profile saved")).toBeVisible();

  const lock = { route: `workspaces/${workspace.id}/modules/infeed/lock`, window: crypto.randomUUID() };
  try {
    await ask(baseURL!, lock.route, { window: lock.window, action: "take" });
    // The teammate's home lists only this workspace, so other files' workspaces named Line don't count.
    await fetch(`${secondHelper}/api/workspaces/recent`, { method: "DELETE", headers: { origin: secondHelper } });
    await ask(secondHelper, "workspaces/open", { path: workspace.path });
    await page.goto(secondHelper);
    const summary = card(page, "Line").getByRole("button", { name: "1 active" });
    await expect(summary.getByRole("img", { name: "Ana Lim" })).toBeVisible();
    await card(page, "Line").hover();
    await summary.hover();
    await expect(page.getByRole("list", { name: "Building now" }).getByRole("link")).toHaveText(/Ana Lim\s*Infeed/);
  } finally {
    await ask(baseURL!, lock.route, { window: lock.window, action: "stop" });
    await changeSettings({ profile: undefined });
  }
});
