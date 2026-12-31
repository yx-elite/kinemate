import { expect, type Locator, type Page, test } from "@playwright/test";
import { fakeApp, inDesktopApp as inApp, type WindowState } from "./desktop-app";
import { ask, freshLine, leftToSystem, stillBox, tile } from "./helpers";

// The desktop app's top row, with the tabs. The app hides the system's title bar and the page draws the
// row, but never the window's buttons: those are the system's, and no test here can see them. The tests
// stand in for the app's bridge.

const line = freshLine("desktop");

const tell = async (page: Page, state: WindowState) => (await fakeApp(page)).evaluate((app, state) => app.tell(state), state);

const inDesktopApp = (page: Page, platform: "darwin" | "win32") => inApp(page, { platform });
const row = (page: Page) => page.locator("[data-desktop-row]");
/** The tab of a module of the Line workspace. */
const tab = (page: Page, name: string) => row(page).getByRole("tab", { name: `${name}, Line` });
/** The names on the tabs, from left to right. */
const tabNames = (page: Page) => row(page).getByRole("tab").evaluateAll((tabs) => tabs.map((each) => each.getAttribute("aria-label")));
/** The tab that shows. A tab that is closing still fades out for a moment, and no longer counts. */
const shows = (page: Page, name: string) => expect(row(page).locator('[role="tab"][aria-selected="true"]:not([inert])')).toHaveAccessibleName(name);
/** No tab shows: the page is no module's, such as Home. */
const showsNone = (page: Page) => expect(row(page).locator('[role="tab"][aria-selected="true"]:not([inert])')).toHaveCount(0);
/** The name of a group of tabs, which folds it. */
const group = (page: Page, name: string) => row(page).getByRole("button", { name: `Group ${name}` });
/** Right-clicks a tab or a group, and picks a row of the menu, then one of the smaller menu it opens. */
async function pick(page: Page, what: Locator, ...names: string[]) {
  await what.click({ button: "right" });
  // It grows as it opens, and its rows move down: a pointer on a row too early ends on the one above it, and the smaller menu shuts.
  await stillBox(page.getByRole("menu").last());
  // A row's name ends with its keys, if it has any.
  for (const name of names) await page.getByRole("menuitem", { name: new RegExp(`^${name}\\b`) }).click();
}
/** Takes the middle of `what` in the hand. */
async function take(page: Page, what: Locator) {
  const box = (await what.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  return box;
}
const panel = (page: Page) => page.getByRole("complementary", { name: "Side panel" });
const workspaceHref = () => `/workspaces/${line.workspace.id}`;
const addModules = async (baseURL: string, ...names: string[]) => {
  for (const name of names) await ask(baseURL, `workspaces/${line.workspace.id}/modules`, { name });
};
/** Opens a module from its workspace's page, by a link, as you would from the sidebar. */
async function openModule(page: Page, name: string) {
  await page.goto(workspaceHref());
  await panel(page).getByRole("link", { name, exact: true }).click();
  await shows(page, `${name}, Line`);
}

/** The desktop app with these modules of Line, made here, in tabs as the app kept them before a restart. */
async function openTabs(page: Page, baseURL: string, platform: "darwin" | "win32", ...names: string[]) {
  await addModules(baseURL, ...names.filter((name) => name !== "Infeed"));
  await inDesktopApp(page, platform);
  const href = (name: string) => `${workspaceHref()}/modules/${name.toLowerCase()}`;
  const tabs = names.map((name) => ({ workspace: line.workspace.id, module: name.toLowerCase(), name, workspaceName: "Line", href: href(name) }));
  // Kept once, so a reload finds what the test changed.
  await page.addInitScript((kept) => localStorage.getItem("km-tabs") ?? localStorage.setItem("km-tabs", kept), JSON.stringify({ home: "/", tabs }));
  await page.goto(href(names[0]));
  await shows(page, `${names[0]}, Line`);
}

/** The desktop app on Windows with the tabs of Infeed and Outfeed open, Outfeed showing. */
async function openTwoTabs(page: Page, baseURL: string) {
  await addModules(baseURL, "Outfeed");
  await inDesktopApp(page, "win32");
  await openModule(page, "Infeed");
  await openModule(page, "Outfeed");
}

test("in a browser there is no top row, and the frame fills the window as before", { tag: ["@desktop", "@home"] }, async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(row(page)).toHaveCount(0);
  await expect(page.getByRole("tablist", { name: "Open tabs" })).toHaveCount(0);
  await expect(page.locator("html")).not.toHaveAttribute("data-desktop");
  const frame = (await page.getByRole("navigation", { name: "Main" }).boundingBox())!;
  expect([frame.y, frame.height]).toEqual([10, page.viewportSize()!.height - 20]);
  expect((await page.getByRole("main").boundingBox())!.y).toBe(10);
  // A module's page opens no tab either, and keeps nothing.
  await page.goto(`${workspaceHref()}/modules/infeed`);
  await expect(page.getByRole("heading", { name: "Infeed", level: 1 })).toBeVisible();
  await expect(row(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("km-tabs"))).toBeNull();
});

test("on a Mac the tabs start right of the system's buttons, and the frame starts under the row", { tag: ["@desktop"] }, async ({ page }) => {
  await inDesktopApp(page, "darwin");
  await page.goto("/");
  await expect(row(page)).toBeVisible();
  expect((await row(page).boundingBox())!.height).toBe(40);
  // Home has no tab: the sidebar leads there.
  await expect(row(page).getByRole("button", { name: "New tab" })).toBeVisible();
  expect(await tabNames(page)).toEqual([]);
  const frame = (await page.getByRole("navigation", { name: "Main" }).boundingBox())!;
  expect([frame.y, frame.height]).toEqual([40, page.viewportSize()!.height - 50]);
  expect((await page.getByRole("main").boundingBox())!.y).toBe(40);
  // The system's three buttons stand in the first 80 px.
  await openModule(page, "Infeed");
  expect((await stillBox(tab(page, "Infeed"))).x).toBe(80);
  // In full screen they hide, and the tabs start where the frame starts.
  await tell(page, { fullScreen: true });
  await expect.poll(async () => (await tab(page, "Infeed").boundingBox())!.x).toBe(52);
  // The row reaches the window's other side, where a Mac has no buttons.
  expect((await row(page).boundingBox())!.width).toBe(page.viewportSize()!.width);
});

test("a module opens in its own tab, a second link to it shows that tab, and the tab remembers its page", { tag: ["@desktop", "@home"] }, async ({ page, baseURL }) => {
  await addModules(baseURL!, "Outfeed");
  await inDesktopApp(page, "darwin");
  await openModule(page, "Infeed");
  expect(await tabNames(page)).toEqual(["Infeed, Line"]);

  // Inside the module, its tab follows: the Versions page is where the tab comes back to.
  await panel(page).getByRole("link", { name: "Versions" }).click();
  await expect(page).toHaveURL(/\/modules\/infeed\/versions$/);

  // A second module, opened from its workspace, stands after the first. The workspace has no tab.
  await page.goto(workspaceHref());
  await showsNone(page);
  await panel(page).getByRole("link", { name: "Outfeed", exact: true }).click();
  await shows(page, "Outfeed, Line");
  expect(await tabNames(page)).toEqual(["Infeed, Line", "Outfeed, Line"]);

  // Each tab comes back to the page it showed.
  await tab(page, "Infeed").click();
  await expect(page).toHaveURL(/\/modules\/infeed\/versions$/);
  await tab(page, "Outfeed").click();
  await expect(page).toHaveURL(/\/modules\/outfeed$/);

  // A link to a module that has a tab shows that tab, and opens no second one.
  await openModule(page, "Infeed");
  await expect(page).toHaveURL(/\/modules\/infeed$/);
  expect(await tabNames(page)).toEqual(["Infeed, Line", "Outfeed, Line"]);

  // The workspace's name shows when you point at a tab.
  await tab(page, "Outfeed").getByText("Outfeed").hover();
  await expect(page.locator('[data-slot="tooltip-content"]')).toHaveText("Line");
});

test("New tab lists only modules, and the tab stands where you asked for it", { tag: ["@desktop", "@home"] }, async ({ page, baseURL }) => {
  await addModules(baseURL!, "Lift", "Gripper");
  await openTabs(page, baseURL!, "win32", "Infeed", "Outfeed");
  const search = page.getByRole("dialog", { name: "New tab" });
  const open = async (name: string) => {
    await search.getByLabel("Search modules").fill(name);
    await expect(search.getByRole("option")).toHaveText([new RegExp(name)]);
    await page.keyboard.press("Enter");
    await shows(page, `${name}, Line`);
  };
  // "+" and its keys put the tab at the end.
  await row(page).getByRole("button", { name: "New tab" }).click();
  await expect(search.getByRole("option", { name: /Lift/ })).toBeVisible();
  await expect(search).not.toContainText("Settings");
  await open("Lift");
  await expect.poll(() => tabNames(page)).toEqual(["Infeed, Line", "Outfeed, Line", "Lift, Line"]);
  await page.keyboard.press("Control+t");
  await expect(search).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(search).toBeHidden();
  // From a tab's menu it stands right after that tab.
  await pick(page, tab(page, "Infeed"), "New tab to the right");
  await open("Gripper");
  await expect.poll(() => tabNames(page)).toEqual(["Infeed, Line", "Gripper, Line", "Outfeed, Line", "Lift, Line"]);
});

test("Settings has no tab, the tabs stay as they were, and their shortcuts are listed", { tag: ["@desktop", "@settings"] }, async ({ page, baseURL }) => {
  await openTabs(page, baseURL!, "win32", "Infeed", "Outfeed");
  await page.keyboard.press("Control+,");
  await expect(page).toHaveURL(/\/settings/);
  await showsNone(page);
  expect(await tabNames(page)).toEqual(["Infeed, Line", "Outfeed, Line"]);
  // From a page with no tab, Ctrl+Tab goes to the first one.
  await page.keyboard.press("Control+Tab");
  await shows(page, "Infeed, Line");
  // The tab is chosen before its page is there, and a menu opened meanwhile goes with the old page.
  await expect(page).toHaveURL(/\/modules\/infeed/);

  // The tabs' shortcuts are in the list of shortcuts, only in the desktop app.
  await page.getByRole("button", { name: "Your profile and settings" }).click();
  await page.getByRole("menuitem", { name: "Keyboard shortcuts" }).click();
  for (const words of ["New tabCtrl+T", "Close tabCtrl+W", "Reload tabCtrl+R", "Next tabCtrl+Tab", "Reopen closed tabCtrl+Shift+T"]) await expect(page.getByRole("dialog")).toContainText(words);
});

test("a tab closes by its x, the middle button or Ctrl+W, and the last one leaves the page you came from", { tag: ["@desktop"] }, async ({ page, baseURL }) => {
  await addModules(baseURL!, "Outfeed", "Lift", "Gripper");
  await inDesktopApp(page, "win32");
  for (const name of ["Infeed", "Outfeed", "Lift", "Gripper"]) await openModule(page, name);
  expect(await tabNames(page)).toEqual(["Infeed, Line", "Outfeed, Line", "Lift, Line", "Gripper, Line"]);

  // The middle button closes a tab you don't look at, and you stay where you are.
  await tab(page, "Outfeed").click({ button: "middle" });
  await expect(tab(page, "Outfeed")).toHaveCount(0);
  await shows(page, "Gripper, Line");
  await expect(page).toHaveURL(/\/modules\/gripper$/);

  // The x of a tab shows while you point at it.
  await tab(page, "Infeed").hover();
  await tab(page, "Infeed").getByRole("button", { name: "Close Infeed" }).click();
  await expect.poll(() => tabNames(page)).toEqual(["Lift, Line", "Gripper, Line"]);
  await shows(page, "Gripper, Line");

  // Closing the tab you look at shows the one beside it.
  await tab(page, "Gripper").getByRole("button", { name: "Close Gripper" }).click();
  await shows(page, "Lift, Line");
  await expect(page).toHaveURL(/\/modules\/lift$/);

  // Ctrl+W closes the last tab, which leaves the workspace's page. There it closes nothing.
  await page.keyboard.press("Control+w");
  await expect(page).toHaveURL(workspaceHref());
  await expect.poll(() => tabNames(page)).toEqual([]);
  await page.keyboard.press("Control+w");
  await expect(page).toHaveURL(workspaceHref());
});

test("Ctrl+Shift+T opens the tabs you closed again, the last one first", { tag: ["@desktop"] }, async ({ page, baseURL }) => {
  await openTwoTabs(page, baseURL!);
  await page.keyboard.press("Control+w");
  await shows(page, "Infeed, Line");
  await page.keyboard.press("Control+w");
  await expect.poll(() => tabNames(page)).toEqual([]);

  await page.keyboard.press("Control+Shift+t");
  await shows(page, "Infeed, Line");
  await expect(page).toHaveURL(/\/modules\/infeed$/);
  await page.keyboard.press("Control+Shift+t");
  await shows(page, "Outfeed, Line");
  await expect.poll(() => tabNames(page)).toEqual(["Infeed, Line", "Outfeed, Line"]);
  // No closed tab is left, so the keys do nothing.
  await page.keyboard.press("Control+Shift+t");
  await shows(page, "Outfeed, Line");
  expect(await tabNames(page)).toEqual(["Infeed, Line", "Outfeed, Line"]);
});

test("Ctrl+Tab goes round the tabs, Ctrl with a number picks one, and Ctrl+R loads its page again", { tag: ["@desktop"] }, async ({ page, baseURL }) => {
  await openTabs(page, baseURL!, "win32", "Infeed", "Outfeed", "Lift");
  await page.keyboard.press("Control+Tab");
  await shows(page, "Outfeed, Line");
  await expect(page).toHaveURL(/\/modules\/outfeed$/);
  await page.keyboard.press("Control+Shift+Tab");
  await shows(page, "Infeed, Line");
  await page.keyboard.press("Control+Shift+Tab");
  await shows(page, "Lift, Line");
  await page.keyboard.press("Control+Tab");
  await shows(page, "Infeed, Line");
  await page.keyboard.press("Control+9");
  await shows(page, "Lift, Line");
  await page.keyboard.press("Control+2");
  await shows(page, "Outfeed, Line");

  await page.evaluate(() => Object.assign(window, { before: true }));
  await page.keyboard.press("Control+r");
  await expect.poll(() => page.evaluate(() => "before" in window).catch(() => true)).toBe(false);
  await shows(page, "Outfeed, Line");
  expect(await tabNames(page)).toEqual(["Infeed, Line", "Outfeed, Line", "Lift, Line"]);
});

test("the menu of a tab pins it first, and closes the others but never a pinned one", { tag: ["@desktop"] }, async ({ page, baseURL }) => {
  await openTabs(page, baseURL!, "darwin", "Infeed", "Outfeed", "Lift", "Gripper");
  await pick(page, tab(page, "Lift"), "Pin");
  await expect.poll(() => tabNames(page)).toEqual(["Lift, Line", "Infeed, Line", "Outfeed, Line", "Gripper, Line"]);
  await expect(tab(page, "Lift").getByRole("button")).toHaveCount(0);

  await pick(page, tab(page, "Outfeed"), "Close tabs to the right");
  await expect.poll(() => tabNames(page)).toEqual(["Lift, Line", "Infeed, Line", "Outfeed, Line"]);
  await shows(page, "Infeed, Line");
  // The tab you looked at goes with the others, so the one you asked from shows.
  await pick(page, tab(page, "Outfeed"), "Close other tabs");
  await shows(page, "Outfeed, Line");
  await expect.poll(() => tabNames(page)).toEqual(["Lift, Line", "Outfeed, Line"]);
  await pick(page, tab(page, "Outfeed"), "Reopen closed tab");
  await shows(page, "Infeed, Line");

  await pick(page, tab(page, "Lift"), "Unpin");
  await expect(tab(page, "Lift").getByRole("button", { name: "Close Lift" })).toHaveCount(1);
});

test("a group of tabs gets a name, folds away with a click, and is there again after a reload", { tag: ["@desktop"] }, async ({ page, baseURL }) => {
  await openTabs(page, baseURL!, "darwin", "Infeed", "Outfeed", "Lift", "Gripper");
  // A new group starts with its workspace's name, ready to be written over.
  await pick(page, tab(page, "Infeed"), "Add to new group");
  const name = row(page).getByLabel("Group name");
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("Line");
  // A right-click in the field is the system's, for Cut, Copy and Paste, not the group's own menu.
  expect(await leftToSystem(name)).toBe(true);
  await page.keyboard.type("Pallets");
  await page.keyboard.press("Enter");
  await pick(page, tab(page, "Lift"), "Add to group", "Pallets");
  await expect(group(page, "Pallets")).toHaveAccessibleName("Group Pallets, 2 tabs");
  await expect.poll(() => tabNames(page)).toEqual(["Infeed, Line", "Lift, Line", "Outfeed, Line", "Gripper, Line"]);

  // Folded, only the tab you look at still shows.
  await group(page, "Pallets").click();
  await expect(group(page, "Pallets")).toHaveAttribute("aria-expanded", "false");
  await expect.poll(() => tabNames(page)).toEqual(["Infeed, Line", "Outfeed, Line", "Gripper, Line"]);
  await tab(page, "Gripper").click();
  await expect.poll(() => tabNames(page)).toEqual(["Outfeed, Line", "Gripper, Line"]);
  await page.reload();
  await expect.poll(() => tabNames(page)).toEqual(["Outfeed, Line", "Gripper, Line"]);
  await group(page, "Pallets").click();
  await expect.poll(() => tabNames(page)).toEqual(["Infeed, Line", "Lift, Line", "Outfeed, Line", "Gripper, Line"]);

  // Escape keeps the name it had.
  await pick(page, group(page, "Pallets"), "Rename");
  await expect(name).toBeFocused();
  await page.keyboard.type("Cartons");
  await page.keyboard.press("Escape");
  await expect(group(page, "Pallets")).toBeVisible();

  await pick(page, tab(page, "Infeed"), "Remove from group");
  await expect(group(page, "Pallets")).toHaveAccessibleName("Group Pallets, 1 tab");
  await pick(page, group(page, "Pallets"), "Ungroup");
  await expect(group(page, "Pallets")).toHaveCount(0);
  expect((await tabNames(page)).toSorted()).toEqual(["Gripper, Line", "Infeed, Line", "Lift, Line", "Outfeed, Line"]);
});

test("the tabs sort into a group per workspace and by name", { tag: ["@desktop"] }, async ({ page, baseURL }) => {
  const other = await ask(baseURL!, "workspaces", { parent: line.parent, name: "Cell" });
  for (const name of ["Robot", "Buffer"]) await ask(baseURL!, `workspaces/${other.id}/modules`, { name });
  await openTabs(page, baseURL!, "darwin", "Infeed", "Conveyor");
  for (const name of ["Robot", "Buffer"]) {
    await page.goto(`/workspaces/${other.id}/modules/${name.toLowerCase()}`);
    await shows(page, `${name}, Cell`);
  }
  await pick(page, tab(page, "Infeed"), "Arrange tabs", "Group by workspace");
  await expect(group(page, "Line")).toHaveAccessibleName("Group Line, 2 tabs");
  await expect(group(page, "Cell")).toHaveAccessibleName("Group Cell, 2 tabs");
  await pick(page, tab(page, "Infeed"), "Arrange tabs", "Sort by name");
  await expect.poll(() => tabNames(page)).toEqual(["Buffer, Cell", "Robot, Cell", "Conveyor, Line", "Infeed, Line"]);
  await pick(page, tab(page, "Infeed"), "Arrange tabs", "Ungroup all");
  await expect(row(page).getByRole("button", { name: /^Group / })).toHaveCount(0);
});

test("tabs move by a drag, into a group too, and are there again after a reload", { tag: ["@desktop"] }, async ({ page, baseURL }) => {
  await openTabs(page, baseURL!, "darwin", "Infeed", "Outfeed", "Lift", "Gripper");
  // Infeed, dragged past Outfeed and Lift. It follows the pointer on the way.
  const to = (await tab(page, "Lift").boundingBox())!;
  const from = await take(page, tab(page, "Infeed"));
  const y = from.y + from.height / 2;
  await page.mouse.move(from.x + from.width / 2 + 60, y, { steps: 4 });
  expect(Math.round((await tab(page, "Infeed").boundingBox())!.x - from.x)).toBe(60);
  await page.mouse.move(to.x + to.width / 2 + 20, y, { steps: 12 });
  await page.mouse.up();
  await expect.poll(() => tabNames(page)).toEqual(["Outfeed, Line", "Lift, Line", "Infeed, Line", "Gripper, Line"]);
  // The drag was no click: the tab you looked at still shows, now where you dropped it.
  await shows(page, "Infeed, Line");
  await tab(page, "Gripper").click();
  await shows(page, "Gripper, Line");

  // Outfeed, dropped between two tabs of a group, joins it.
  await pick(page, tab(page, "Lift"), "Add to new group");
  await page.keyboard.press("Enter");
  await pick(page, tab(page, "Infeed"), "Add to group", "Line");
  await expect(group(page, "Line")).toHaveAccessibleName("Group Line, 2 tabs");
  await stillBox(tab(page, "Infeed"));
  await take(page, tab(page, "Outfeed"));
  const infeed = (await tab(page, "Infeed").boundingBox())!;
  await page.mouse.move(infeed.x - 20, y, { steps: 16 });
  await expect.poll(() => tabNames(page)).toEqual(["Lift, Line", "Outfeed, Line", "Infeed, Line", "Gripper, Line"]);
  await page.mouse.up();
  await expect(group(page, "Line")).toHaveAccessibleName("Group Line, 3 tabs");
  await shows(page, "Gripper, Line");

  // The group's name takes all of its tabs along.
  await stillBox(tab(page, "Gripper"));
  await take(page, group(page, "Line"));
  await page.mouse.move(from.x + 400, y, { steps: 16 });
  await page.mouse.up();
  const after = ["Gripper, Line", "Lift, Line", "Outfeed, Line", "Infeed, Line"];
  await expect.poll(() => tabNames(page)).toEqual(after);

  // After a restart the app opens Home, with the tabs as they were.
  await page.goto("/");
  await expect.poll(() => tabNames(page)).toEqual(after);
  await expect(group(page, "Line")).toHaveAccessibleName("Group Line, 3 tabs");
  await showsNone(page);
});

test("a renamed module's tab takes the new name, and a deleted module's tab closes", { tag: ["@desktop", "@home"] }, async ({ page, baseURL }) => {
  await addModules(baseURL!, "Outfeed");
  await inDesktopApp(page, "darwin");
  await openModule(page, "Infeed");
  await openModule(page, "Outfeed");
  await page.goto(workspaceHref());

  await panel(page).getByRole("link", { name: "Infeed", exact: true }).hover();
  await panel(page).getByRole("button", { name: "More actions for Infeed" }).click();
  await page.getByRole("menuitem", { name: "Rename…" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("Pallet infeed");
  await page.getByRole("dialog").getByRole("button", { name: "Rename" }).click();
  await expect.poll(() => tabNames(page)).toEqual(["Pallet infeed, Line", "Outfeed, Line"]);

  await tile(page, "Outfeed").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete module…" }).click();
  await page.getByRole("dialog").getByLabel("Type Outfeed to confirm").fill("Outfeed");
  await page.getByRole("dialog").getByRole("button", { name: "Delete module" }).click();
  await expect.poll(() => tabNames(page)).toEqual(["Pallet infeed, Line"]);
  // The renamed module's tab still leads to it.
  await tab(page, "Pallet infeed").click();
  await expect(page.getByRole("heading", { name: "Pallet infeed", level: 1 })).toBeVisible();
});

test("with more tabs than fit, the row scrolls and lists every tab", { tag: ["@desktop"] }, async ({ page, baseURL }) => {
  const names = ["Infeed", "Outfeed", "Lift", "Gripper", "Labeller", "Packer", "Wrapper", "Sorter", "Buffer", "Turner"];
  const widths = () => row(page).getByRole("tab").evaluateAll((tabs) => [...new Set(tabs.map((each) => Math.round(each.getBoundingClientRect().width)))]);
  await page.setViewportSize({ width: 900, height: 700 });
  await openTabs(page, baseURL!, "win32", ...names);
  await expect(row(page).getByRole("tab")).toHaveCount(10);
  // All tabs are as wide as each other: the least width here, and their full one in a wide window.
  await expect.poll(widths).toEqual([84]);
  await page.setViewportSize({ width: 2400, height: 700 });
  await expect.poll(widths).toEqual([200]);
  await page.setViewportSize({ width: 900, height: 700 });
  await expect.poll(widths).toEqual([84]);
  const strip = row(page).getByRole("tablist");
  const inSight = async (name: string) => {
    const [box, around] = [(await tab(page, name).boundingBox())!, (await strip.boundingBox())!];
    return box.x >= around.x && box.x + box.width <= around.x + around.width;
  };
  expect(await inSight("Infeed")).toBe(true);
  expect(await inSight("Turner")).toBe(false);
  // The system's buttons and the empty part you move the window by keep their room.
  const list = (await row(page).getByRole("button", { name: "All tabs" }).boundingBox())!;
  expect(list.x + list.width).toBeLessThanOrEqual(900 - 138 - 48);

  // The list shows every tab, and picking one brings it in sight.
  await row(page).getByRole("button", { name: "All tabs" }).click();
  await expect(page.getByRole("menuitem")).toHaveCount(10);
  await page.getByRole("menuitem", { name: /Turner/ }).click();
  await shows(page, "Turner, Line");
  await expect.poll(() => inSight("Turner")).toBe(true);
  expect(await inSight("Infeed")).toBe(false);

  // The wheel scrolls the tabs back.
  await tab(page, "Turner").hover();
  await page.mouse.wheel(0, -3000);
  await expect.poll(() => inSight("Infeed")).toBe(true);
});

test("on Windows the row ends where the system's buttons start, a dialog stays under them, and the app hears of a new theme", { tag: ["@desktop", "@settings"] }, async ({ page, request, baseURL }) => {
  const asOnSystem = () => request.post("/api/settings", { data: { theme: "system" }, headers: { origin: baseURL! } });
  /** The theme the page said last. */
  const theme = async () => (await fakeApp(page)).evaluate((app) => app.themes.at(-1));
  await asOnSystem();
  await inDesktopApp(page, "win32");
  await openModule(page, "Infeed");
  // No system buttons at the left to leave room for: the tabs start where the frame starts.
  expect((await stillBox(tab(page, "Infeed"))).x).toBe(52);
  // The page draws no button of the window. Here no system says how wide its buttons are, so the row leaves three of 46 px.
  for (const name of ["Minimise", "Maximise", "Close"]) await expect(row(page).getByRole("button", { name, exact: true })).toHaveCount(0);
  const { width } = page.viewportSize()!;
  expect(await row(page).boundingBox()).toEqual({ x: 0, y: 0, width: width - 138, height: 40 });

  // In a low window a long dialog scrolls, and never comes up beside the buttons, which stay on top of it.
  await page.setViewportSize({ width: 700, height: 320 });
  await page.keyboard.press("?");
  const dialog = page.getByRole("dialog");
  const box = await stillBox(dialog);
  expect(box.y).toBeGreaterThanOrEqual(40);
  expect(box.y + box.height).toBeLessThanOrEqual(320);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  // The app hears of the theme the page starts in, and of a new one at once.
  await page.setViewportSize({ width, height: 720 });
  await page.goto("/settings/appearance");
  await expect.poll(theme).toBe("system");
  await page.getByText("Dark", { exact: true }).click();
  await expect.poll(theme).toBe("dark");
  await asOnSystem();
});

test("before the app is set up, Welcome has the bare row, with no tabs and clear of the window's buttons", { tag: ["@desktop", "@welcome"] }, async ({ page }) => {
  await inDesktopApp(page, "win32");
  await page.goto("/welcome");
  await expect(row(page)).toBeAttached();
  expect((await row(page).boundingBox())!.width).toBe(page.viewportSize()!.width - 138);
  await expect(row(page).getByRole("tab")).toHaveCount(0);
});
