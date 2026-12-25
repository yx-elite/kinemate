import { rm } from "node:fs/promises";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { secondHelper, testWorkspaces } from "../playwright.config";
import { ask, makeLine } from "./helpers";
import { changeSettings } from "./provider";

const folder = path.join(testWorkspaces, "home");
const folderOf = (page: Page, name: string) => page.getByRole("main").getByRole("listitem").filter({ has: page.getByRole("link", { name: `Open ${name}` }) });
const buildingNow = (page: Page) => page.getByRole("complementary", { name: "Side panel" }).getByRole("region", { name: "Building now" });

// Each test starts with an empty recent list.
test.beforeEach(async ({ baseURL }) => {
  const cleared = await fetch(`${baseURL}/api/workspaces/recent`, { method: "DELETE", headers: { origin: baseURL! } });
  expect(cleared.ok).toBe(true);
});
test.afterEach(() => rm(folder, { recursive: true, force: true }));

test("a module someone else builds shows their face on its workspace's folder, opens from the side panel, and goes when they stop", { tag: ["@home", "@teamwork"] }, async ({ page, baseURL }) => {
  const workspace = await makeLine(baseURL!, folder);
  await ask(secondHelper, "workspaces/open", { path: workspace.path });
  const lock = { route: `workspaces/${workspace.id}/modules/infeed/lock`, window: crypto.randomUUID() };
  await ask(secondHelper, lock.route, { window: lock.window, action: "take" });

  await page.goto("/");
  const face = folderOf(page, "Line").getByRole("img", { name: "Engineer B is building" });
  await expect(face).toBeVisible();
  const row = buildingNow(page).getByRole("link");
  await expect(row).toHaveText(/Infeed\s*Engineer B/);
  await row.click();
  await expect(page).toHaveURL(/\/modules\/infeed$/);

  await ask(secondHelper, lock.route, { window: lock.window, action: "stop" });
  await page.goto("/");
  await expect(folderOf(page, "Line").getByRole("link", { name: "Open Line" })).toBeVisible();
  await expect(face).toBeHidden({ timeout: 10_000 });
  await expect(buildingNow(page)).toBeHidden();
});

/** Opens home with `count` workspaces. Returns how long the second load took to learn who builds what, in ms. */
async function loadHomeWith(count: number, page: Page, baseURL: string): Promise<number> {
  for (let i = 0; i < count; i++) await makeLine(baseURL, path.join(folder, `line-${i}`));
  // The first load also warms up the server, so only the second one counts.
  await page.goto("/");
  const builders = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/workspaces");
  await page.goto("/");
  expect((await builders).ok()).toBe(true);
  await expect(page.getByRole("main").getByRole("link", { name: "Open Line" })).toHaveCount(count);
  return page.evaluate(() => Math.max(...performance.getEntriesByType("resource").filter((entry) => entry.name.endsWith("/api/workspaces")).map((entry) => (entry as PerformanceResourceTiming).responseEnd)));
}

test("home with 25 workspaces shows every folder and learns who builds what", { tag: ["@home"] }, async ({ page, baseURL }) => {
  await loadHomeWith(25, page, baseURL!);
});

// A time limit on a shared CI runner measures the runner, so the limit is checked on your computer only.
test("home with 100 workspaces, the most it keeps, loads with who builds what in under 300 ms", { tag: ["@local", "@home"] }, async ({ page, baseURL }) => {
  const loaded = await loadHomeWith(100, page, baseURL!);
  console.log(`Home with 100 workspaces and their builders loaded in ${Math.round(loaded)} ms`);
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
    await expect(folderOf(page, "Line").getByRole("img", { name: "Ana Lim is building" })).toBeVisible();
    await expect(buildingNow(page).getByRole("link")).toHaveText(/Infeed\s*Ana Lim/);
  } finally {
    await ask(baseURL!, lock.route, { window: lock.window, action: "stop" });
    await changeSettings({ profile: undefined });
  }
});

test("in Search the arrow keys keep the chosen row in sight and tell a screen reader which one it is, also with the pointer on the list", { tag: ["@home", "@settings"] }, async ({ page, baseURL }) => {
  for (let i = 0; i < 5; i++) await makeLine(baseURL!, path.join(folder, `line-${i}`));
  await page.goto("/");
  await page.keyboard.press("ControlOrMeta+k");
  const search = page.getByRole("dialog");
  const field = search.getByLabel("Search workspaces, modules and settings", { exact: true });
  await expect(field).toBeFocused();
  // Five workspaces, their modules, then the pages of Settings: more rows than the list shows at once.
  const rows = search.getByRole("option");
  await expect(rows).toHaveCount(17);
  const chosen = async (at: number) => {
    const row = rows.nth(at);
    await expect(row).toHaveAttribute("aria-selected", "true");
    await expect(search.getByRole("option", { selected: true })).toHaveCount(1);
    await expect(row).toBeInViewport({ ratio: 0.99 });
    await expect(field).toHaveAttribute("aria-activedescendant", /./);
    expect(await field.getAttribute("aria-activedescendant")).toBe(await row.getAttribute("id"));
  };
  await rows.nth(1).hover();
  await chosen(1);
  for (let press = 0; press < 12; press++) await page.keyboard.press("ArrowDown");
  await chosen(13);
  for (let press = 0; press < 13; press++) await page.keyboard.press("ArrowUp");
  await chosen(0);
  // Up from the first row goes round to the last.
  await page.keyboard.press("ArrowUp");
  await chosen(16);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/settings/about");
});

test("when Search can't read your workspaces it says why, never that nothing matches", { tag: ["@home"] }, async ({ page }) => {
  await page.route("**/api/search", (route) => route.fulfill({ status: 409, json: { error: { code: "TEST", message: "The list can't be read." } } }));
  await page.goto("/");
  await page.keyboard.press("ControlOrMeta+k");
  const search = page.getByRole("dialog");
  await search.getByLabel("Search workspaces, modules and settings", { exact: true }).fill("Infeed");
  await expect(search.getByRole("alert")).toHaveText("The list can't be read.");
  await expect(search.getByText("No matching")).toHaveCount(0);
});
