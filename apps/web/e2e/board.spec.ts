import { expect, type Page, test } from "@playwright/test";
import { ask, freshLine, tile, tileCard } from "./helpers";
import { changeSettings } from "./provider";

const line = freshLine("board");
const here = () => `/workspaces/${line.workspace.id}`;
const sidePanel = (page: Page) => page.getByRole("complementary", { name: "Side panel" });
const details = (page: Page) => page.getByRole("complementary", { name: "Details" });
const detailsOf = (page: Page, module: string) => page.getByRole("main").getByRole("button", { name: `Details of ${module}`, exact: true });
const modules = (page: Page) => page.getByRole("region", { name: "Modules" });
const names = (page: Page) => modules(page).getByRole("article").getByRole("heading").allInnerTexts();
const view = (page: Page, name: "Grid" | "List") => page.getByRole("radiogroup", { name: "Show modules as" }).getByRole("radio", { name }).click();

test.beforeEach(async ({ baseURL }) => {
  // The line has an Infeed. The module added last changed last, so it stands first until one is opened.
  for (const name of ["Gripper", "Outfeed"]) await ask(baseURL!, `workspaces/${line.workspace.id}/modules`, { name });
});
test.afterEach(() => changeSettings({ pinned: [] }));

test("a click opens a module, and its i shows its details beside the list until Escape", { tag: ["@home"] }, async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(here());
  await expect(tile(page, "Gripper")).toBeVisible();
  await expect(details(page)).toBeHidden();
  await detailsOf(page, "Gripper").click();
  await expect(details(page).getByRole("heading", { name: "Gripper" })).toBeVisible();
  // A module with no motion has nothing to play there, and says so.
  await expect(details(page).getByRole("button", { name: "Motion" })).toBeDisabled();
  await expect(details(page).locator('[data-says="No motion yet"]')).toBeVisible();
  await details(page).getByRole("button", { name: "Copy folder path" }).click();
  await expect(page.getByText("Path copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/Line\.kinemate[\\/]modules[\\/]gripper$/);

  // Another module's "i" shows that one. The same "i" again puts the details away, and so does Escape.
  await detailsOf(page, "Infeed").click();
  await expect(details(page).getByRole("heading", { name: "Infeed" })).toBeVisible();
  await detailsOf(page, "Infeed").click();
  await expect(details(page)).toBeHidden();
  await detailsOf(page, "Infeed").click();
  await expect(details(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(details(page)).toBeHidden();

  await tile(page, "Outfeed").click();
  await expect(page).toHaveURL(/\/modules\/outfeed$/);
});

test("the one you opened last stands first, and a pinned one before it, for modules and for workspaces", { tag: ["@home"] }, async ({ page, baseURL }) => {
  await page.goto(`${here()}/modules/infeed`);
  await expect(page.getByRole("heading", { name: "Infeed", level: 1 })).toBeVisible();
  await page.goto(here());
  await expect.poll(async () => (await names(page))[0]).toBe("Infeed");
  await tile(page, "Gripper").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Pin to the top" }).click();
  await expect.poll(async () => (await names(page)).slice(0, 2)).toEqual(["Gripper", "Infeed"]);
  await expect(modules(page).getByRole("heading", { level: 2 })).toHaveText(["Pinned", "Recent", "Other modules"]);
  // The push pin on its picture pulls it out again, and another push puts it back.
  await tileCard(page, "Gripper").getByRole("button", { name: "Unpin Gripper" }).click();
  await expect.poll(async () => (await names(page))[0]).toBe("Infeed");
  await tile(page, "Gripper").hover();
  // The page shows a pin before it is saved, so wait for that before the page loads again.
  const saved = page.waitForResponse((answer) => answer.url().includes("/api/settings") && answer.request().postData()?.includes('"on":true') === true);
  await tileCard(page, "Gripper").getByRole("button", { name: "Pin Gripper to the top" }).click();
  await expect.poll(async () => (await names(page)).slice(0, 2)).toEqual(["Gripper", "Infeed"]);
  // It moved to its group, and the keyboard is still on its pin.
  await expect(tileCard(page, "Gripper").getByRole("button", { name: "Unpin Gripper" })).toBeFocused();
  await saved;
  await page.reload();
  expect((await names(page)).slice(0, 2)).toEqual(["Gripper", "Infeed"]);
  await expect(sidePanel(page).getByRole("link", { name: /^(Gripper|Infeed|Outfeed)/ }).first()).toHaveAccessibleName(/^Gripper/);

  // Home shows the workspaces as folders, with a way back to the module opened last beside them.
  await ask(baseURL!, "workspaces", { parent: line.parent, name: "Packer" });
  await page.goto("/");
  const folders = page.getByRole("list", { name: "Workspaces" }).getByRole("link");
  await expect(folders.first()).toHaveAccessibleName("Open Packer");
  await page.getByRole("link", { name: "Open Line" }).first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Pin to the top" }).click();
  await expect(folders.first()).toHaveAccessibleName("Open Line");
  await sidePanel(page).getByRole("link", { name: "Infeed" }).click();
  await expect(page).toHaveURL(/\/modules\/infeed$/);
});

test("a module pinned from its menu in the side panel keeps its pin in sight", { tag: ["@home"] }, async ({ page }) => {
  await page.goto(here());
  await sidePanel(page).getByRole("link", { name: "Outfeed" }).hover();
  await sidePanel(page).getByRole("button", { name: "More actions for Outfeed" }).click();
  await page.getByRole("menuitem", { name: "Pin to the top" }).click();
  await page.mouse.move(700, 500);
  // The menu gives the focus back to its button, which must not hide the pin.
  await expect(page.getByRole("menu")).toBeHidden();
  await expect(sidePanel(page).getByRole("button", { name: "More actions for Outfeed" })).toBeFocused();
  await expect(sidePanel(page).getByRole("img", { name: "Pinned" }).locator("..")).toHaveCSS("opacity", "1");
});

test("the side panel comes back as wide as you left it, and a double-click sets it back", { tag: ["@home"] }, async ({ page }) => {
  await page.goto(here());
  const nav = page.getByRole("navigation", { name: "Main" });
  const edge = page.getByRole("separator", { name: "Resize side panel" });
  await expect(edge).toHaveAttribute("aria-valuenow", "264");
  const box = (await edge.boundingBox())!;
  await page.mouse.move(box.x + 6, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 66, box.y + 200, { steps: 4 });
  await page.mouse.up();
  await expect(edge).toHaveAttribute("aria-valuenow", "324");
  await expect.poll(async () => (await page.context().cookies()).find(({ name }) => name === "km-side-width")?.value).toBe("324");
  await page.reload();
  await expect(nav).toHaveCSS("width", "324px");
  await edge.dblclick();
  await expect(edge).toHaveAttribute("aria-valuenow", "264");
  await expect.poll(async () => (await page.context().cookies()).find(({ name }) => name === "km-side-width")?.value).toBe("");
  await page.reload();
  await expect(nav).toHaveCSS("width", "264px");
});

test("a workspace comes back in the view you left it in", { tag: ["@home"] }, async ({ page }) => {
  await page.goto(here());
  await view(page, "List");
  const rows = modules(page).getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText("No motion yet");
  await page.reload();
  await expect(rows.first()).toContainText("No motion yet");

  await view(page, "Grid");
  await expect(tile(page, "Infeed")).toBeVisible();
});

test.describe("on a new computer", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the side panel is away until you show it, and stays as you leave it", { tag: ["@home"] }, async ({ page }) => {
    await page.goto(here());
    await expect(tile(page, "Infeed")).toBeVisible();
    await expect(sidePanel(page)).toBeHidden();
    await page.getByRole("button", { name: "Show side panel" }).click();
    await expect(sidePanel(page).getByRole("link", { name: "Infeed" })).toBeVisible();
    await page.reload();
    await expect(sidePanel(page).getByRole("link", { name: "Infeed" })).toBeVisible();
    await page.getByRole("button", { name: "Hide side panel" }).click();
    await expect(sidePanel(page)).toBeHidden();
    await page.goto("/");
    await expect(sidePanel(page)).toBeHidden();
  });
});
