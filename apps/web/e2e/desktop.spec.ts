import { expect, type Page, test } from "@playwright/test";
import { fakeApp, inDesktopApp as inApp, type WindowState } from "./desktop-app";
import { ask, freshLine } from "./helpers";

// The desktop app's top row: the tabs, and on Windows the window's buttons. The app hides the
// system's title bar and the page draws the row. The tests stand in for the app's bridge.

const line = freshLine("desktop");

const asked = async (page: Page) => (await fakeApp(page)).evaluate((app) => app.asked);
const tell = async (page: Page, state: WindowState) => (await fakeApp(page)).evaluate((app, state) => app.tell(state), state);

const inDesktopApp = (page: Page, platform: "darwin" | "win32") => inApp(page, { platform });
const row = (page: Page) => page.locator("[data-desktop-row]");
const home = (page: Page) => row(page).getByRole("tab", { name: "Home" });
/** The tab of a module of the Line workspace. */
const tab = (page: Page, name: string) => row(page).getByRole("tab", { name: `${name}, Line` });
/** The names on the tabs, from left to right. */
const tabNames = (page: Page) => row(page).getByRole("tab").evaluateAll((tabs) => tabs.map((each) => each.getAttribute("aria-label")));
/** The tab that shows. A tab that is closing still fades out for a moment, and no longer counts. */
const shows = (page: Page, name: string) => expect(row(page).locator('[role="tab"][aria-selected="true"]:not([inert])')).toHaveAccessibleName(name);
const panel = (page: Page) => page.getByRole("complementary", { name: "Side panel" });
const workspaceHref = () => `/workspaces/${line.workspace.id}`;
const addModules = async (baseURL: string, ...names: string[]) => {
  for (const name of names) await ask(baseURL, `workspaces/${line.workspace.id}/modules`, { name });
};
/** Opens a module from its workspace's page, by a link, as you would from Home. */
async function openModule(page: Page, name: string) {
  await page.goto(workspaceHref());
  await panel(page).getByRole("link", { name, exact: true }).click();
  await shows(page, `${name}, Line`);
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

test("on a Mac the row starts with the pinned Home tab, right of the system's buttons, and the frame starts under it", { tag: ["@desktop"] }, async ({ page }) => {
  await inDesktopApp(page, "darwin");
  await page.goto("/");
  await expect(row(page)).toBeVisible();
  expect((await row(page).boundingBox())!.height).toBe(40);
  expect(await tabNames(page)).toEqual(["Home"]);
  await shows(page, "Home");
  // Home has no close button, and the Mac has its own window buttons.
  await expect(row(page).getByRole("button", { name: /^Close/ })).toHaveCount(0);
  await expect(row(page).getByRole("button", { name: "Minimise" })).toHaveCount(0);
  // The system's three buttons stand in the first 80 px.
  expect((await home(page).boundingBox())!.x).toBe(80);
  const frame = (await page.getByRole("navigation", { name: "Main" }).boundingBox())!;
  expect([frame.y, frame.height]).toEqual([40, page.viewportSize()!.height - 50]);
  expect((await page.getByRole("main").boundingBox())!.y).toBe(40);
  // In full screen they hide, and the tabs start where the frame starts.
  await tell(page, { maximised: false, fullScreen: true });
  await expect.poll(async () => (await home(page).boundingBox())!.x).toBe(52);
  // A double-click on the row is the system's on a Mac.
  await row(page).dblclick({ position: { x: 700, y: 20 } });
  expect(await asked(page)).toEqual([]);
});

test("a module opens in its own tab, a second link to it shows that tab, and the tab remembers its page", { tag: ["@desktop", "@home"] }, async ({ page, baseURL }) => {
  await addModules(baseURL!, "Outfeed");
  await inDesktopApp(page, "darwin");
  await openModule(page, "Infeed");
  expect(await tabNames(page)).toEqual(["Home", "Infeed, Line"]);
  await expect(tab(page, "Infeed").getByRole("button", { name: "Close Infeed" })).toBeVisible();

  // Inside the module, its tab follows: the Versions page is where the tab comes back to.
  await panel(page).getByRole("link", { name: "Versions" }).click();
  await expect(page).toHaveURL(/\/modules\/infeed\/versions$/);
  await home(page).click();
  await expect(page).toHaveURL(workspaceHref());
  await shows(page, "Home");

  // A second module, opened from Home, stands after the first.
  await panel(page).getByRole("link", { name: "Outfeed", exact: true }).click();
  await shows(page, "Outfeed, Line");
  expect(await tabNames(page)).toEqual(["Home", "Infeed, Line", "Outfeed, Line"]);

  // Each tab comes back to the page it showed.
  await tab(page, "Infeed").click();
  await expect(page).toHaveURL(/\/modules\/infeed\/versions$/);
  await tab(page, "Outfeed").click();
  await expect(page).toHaveURL(/\/modules\/outfeed$/);

  // A link to a module that has a tab shows that tab, and opens no second one.
  await home(page).click();
  await panel(page).getByRole("link", { name: "Infeed", exact: true }).click();
  await shows(page, "Infeed, Line");
  await expect(page).toHaveURL(/\/modules\/infeed$/);
  expect(await tabNames(page)).toEqual(["Home", "Infeed, Line", "Outfeed, Line"]);

  // The workspace's name shows when you point at a tab.
  await tab(page, "Outfeed").getByText("Outfeed").hover();
  await expect(page.locator('[data-slot="tooltip-content"]')).toHaveText("Line");
});

test("Settings shows in the Home tab from anywhere, Home comes back to it, and New tab goes to Home", { tag: ["@desktop", "@settings"] }, async ({ page }) => {
  await inDesktopApp(page, "win32");
  await openModule(page, "Infeed");
  await page.keyboard.press("Control+,");
  await expect(page).toHaveURL(/\/settings/);
  await shows(page, "Home");
  expect(await tabNames(page)).toEqual(["Home", "Infeed, Line"]);

  await tab(page, "Infeed").click();
  await expect(page).toHaveURL(/\/modules\/infeed$/);
  // The Home tab shows what it showed last. A click on it while it shows goes to Home itself.
  await home(page).click();
  await expect(page).toHaveURL(/\/settings/);
  await home(page).click();
  await expect(page).toHaveURL(/\/$/);

  await tab(page, "Infeed").click();
  await shows(page, "Infeed, Line");
  await row(page).getByRole("button", { name: "New tab" }).click();
  await expect(page).toHaveURL(/\/$/);
  await shows(page, "Home");
  expect(await tabNames(page)).toEqual(["Home", "Infeed, Line"]);

  // The tabs' shortcuts are in the list of shortcuts, only in the desktop app.
  await page.getByRole("button", { name: "Your profile and settings" }).click();
  await page.getByRole("menuitem", { name: "Keyboard shortcuts" }).click();
  await expect(page.getByRole("dialog")).toContainText("Close tabCtrl+W");
  await expect(page.getByRole("dialog")).toContainText("Next tabCtrl+Tab");
  await expect(page.getByRole("dialog")).toContainText("Reopen the closed tabCtrl+Shift+T");
});

test("a tab closes by its x, the middle button or Ctrl+W, never Home, and the last one leaves Home", { tag: ["@desktop"] }, async ({ page, baseURL }) => {
  await addModules(baseURL!, "Outfeed", "Lift", "Gripper");
  await inDesktopApp(page, "win32");
  for (const name of ["Infeed", "Outfeed", "Lift", "Gripper"]) await openModule(page, name);
  expect(await tabNames(page)).toEqual(["Home", "Infeed, Line", "Outfeed, Line", "Lift, Line", "Gripper, Line"]);

  // The middle button closes a tab you don't look at, and you stay where you are.
  await tab(page, "Outfeed").click({ button: "middle" });
  await expect(tab(page, "Outfeed")).toHaveCount(0);
  await shows(page, "Gripper, Line");
  await expect(page).toHaveURL(/\/modules\/gripper$/);

  // The x of a tab you only point at closes it too.
  await tab(page, "Infeed").hover();
  await tab(page, "Infeed").getByRole("button", { name: "Close Infeed" }).click();
  await expect.poll(() => tabNames(page)).toEqual(["Home", "Lift, Line", "Gripper, Line"]);
  await shows(page, "Gripper, Line");

  // Closing the tab you look at shows the one beside it.
  await tab(page, "Gripper").getByRole("button", { name: "Close Gripper" }).click();
  await shows(page, "Lift, Line");
  await expect(page).toHaveURL(/\/modules\/lift$/);

  // Ctrl+W closes the last module's tab, which leaves Home. There it closes nothing, least of all the window.
  await page.keyboard.press("Control+w");
  await shows(page, "Home");
  await expect(page).toHaveURL(workspaceHref());
  await expect.poll(() => tabNames(page)).toEqual(["Home"]);
  await page.keyboard.press("Control+w");
  expect(await tabNames(page)).toEqual(["Home"]);
  expect(await asked(page)).toEqual([]);
});

test("Ctrl+Shift+T opens the tabs you closed again, the last one first", { tag: ["@desktop"] }, async ({ page, baseURL }) => {
  await openTwoTabs(page, baseURL!);
  await page.keyboard.press("Control+w");
  await shows(page, "Infeed, Line");
  await page.keyboard.press("Control+w");
  await shows(page, "Home");
  await expect.poll(() => tabNames(page)).toEqual(["Home"]);

  await page.keyboard.press("Control+Shift+t");
  await shows(page, "Infeed, Line");
  await expect(page).toHaveURL(/\/modules\/infeed$/);
  await page.keyboard.press("Control+Shift+t");
  await shows(page, "Outfeed, Line");
  await expect.poll(() => tabNames(page)).toEqual(["Home", "Infeed, Line", "Outfeed, Line"]);
  // No closed tab is left, so the keys do nothing.
  await page.keyboard.press("Control+Shift+t");
  await shows(page, "Outfeed, Line");
  expect(await tabNames(page)).toEqual(["Home", "Infeed, Line", "Outfeed, Line"]);
});

test("Ctrl+Tab goes round the tabs, and Ctrl with a number picks one", { tag: ["@desktop"] }, async ({ page, baseURL }) => {
  await openTwoTabs(page, baseURL!);
  await page.keyboard.press("Control+Tab");
  await shows(page, "Home");
  await page.keyboard.press("Control+Tab");
  await shows(page, "Infeed, Line");
  await expect(page).toHaveURL(/\/modules\/infeed$/);
  await page.keyboard.press("Control+Shift+Tab");
  await shows(page, "Home");
  await page.keyboard.press("Control+9");
  await shows(page, "Outfeed, Line");
  await page.keyboard.press("Control+2");
  await shows(page, "Infeed, Line");
  await page.keyboard.press("Control+1");
  await shows(page, "Home");
});

test("tabs move by a drag, Home stays first, and the tabs are there again after a reload", { tag: ["@desktop"] }, async ({ page, baseURL }) => {
  await addModules(baseURL!, "Outfeed", "Lift");
  await inDesktopApp(page, "darwin");
  for (const name of ["Infeed", "Outfeed", "Lift"]) await openModule(page, name);

  // Infeed, dragged past Outfeed and Lift, stands last. It follows the pointer on the way.
  const from = (await tab(page, "Infeed").boundingBox())!;
  const to = (await tab(page, "Lift").boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 60, from.y + from.height / 2, { steps: 4 });
  expect(Math.round((await tab(page, "Infeed").boundingBox())!.x - from.x)).toBe(60);
  await page.mouse.move(to.x + to.width / 2 + 20, from.y + from.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect.poll(() => tabNames(page)).toEqual(["Home", "Outfeed, Line", "Lift, Line", "Infeed, Line"]);
  // The drag was no click: the tab you looked at still shows.
  await shows(page, "Lift, Line");

  // A tab dragged over Home never takes its place.
  const lift = (await tab(page, "Lift").boundingBox())!;
  await page.mouse.move(lift.x + lift.width / 2, lift.y + lift.height / 2);
  await page.mouse.down();
  await page.mouse.move(40, lift.y + lift.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect.poll(() => tabNames(page)).toEqual(["Home", "Lift, Line", "Outfeed, Line", "Infeed, Line"]);

  await page.reload();
  await expect.poll(() => tabNames(page)).toEqual(["Home", "Lift, Line", "Outfeed, Line", "Infeed, Line"]);
  await shows(page, "Lift, Line");
  // After a restart the app opens Home, with the tabs as they were.
  await page.goto("/");
  await expect.poll(() => tabNames(page)).toEqual(["Home", "Lift, Line", "Outfeed, Line", "Infeed, Line"]);
  await shows(page, "Home");
});

test("a renamed module's tab takes the new name, and a deleted module's tab closes", { tag: ["@desktop", "@home"] }, async ({ page, baseURL }) => {
  await addModules(baseURL!, "Outfeed");
  await inDesktopApp(page, "darwin");
  await openModule(page, "Infeed");
  await openModule(page, "Outfeed");
  await home(page).click();
  await expect(page).toHaveURL(workspaceHref());

  await panel(page).getByRole("link", { name: "Infeed", exact: true }).hover();
  await panel(page).getByRole("button", { name: "More actions for Infeed" }).click();
  await page.getByRole("menuitem", { name: "Rename…" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("Pallet infeed");
  await page.getByRole("dialog").getByRole("button", { name: "Rename" }).click();
  await expect.poll(() => tabNames(page)).toEqual(["Home", "Pallet infeed, Line", "Outfeed, Line"]);

  await page.getByRole("main").getByRole("link", { name: /Outfeed/ }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete module…" }).click();
  await page.getByRole("dialog").getByLabel("Type Outfeed to confirm").fill("Outfeed");
  await page.getByRole("dialog").getByRole("button", { name: "Delete module" }).click();
  await expect.poll(() => tabNames(page)).toEqual(["Home", "Pallet infeed, Line"]);
  // The renamed module's tab still leads to it.
  await tab(page, "Pallet infeed").click();
  await expect(page.getByRole("heading", { name: "Pallet infeed", level: 1 })).toBeVisible();
});

test("with more tabs than fit, the row scrolls under Home and lists every tab", { tag: ["@desktop"] }, async ({ page, baseURL }) => {
  const names = ["Outfeed", "Lift", "Gripper", "Labeller", "Packer", "Wrapper", "Sorter", "Buffer", "Turner"];
  await addModules(baseURL!, ...names);
  await inDesktopApp(page, "win32");
  await page.setViewportSize({ width: 900, height: 700 });
  // The tabs as the app kept them before a restart.
  const id = line.workspace.id;
  await page.addInitScript(({ id, names }) => localStorage.setItem("km-tabs", JSON.stringify({ home: "/", tabs: names.map((name) => ({ workspace: id, module: name.toLowerCase(), name, workspaceName: "Line", href: `/workspaces/${id}/modules/${name.toLowerCase()}` })) })), { id, names: ["Infeed", ...names] });
  await page.goto("/");
  await expect(row(page).getByRole("tab")).toHaveCount(11);
  const strip = row(page).getByRole("tablist");
  const inSight = async (name: string) => {
    const [box, around, pinned] = [(await tab(page, name).boundingBox())!, (await strip.boundingBox())!, (await home(page).boundingBox())!];
    return box.x >= pinned.x + pinned.width && box.x + box.width <= around.x + around.width;
  };
  expect(await inSight("Infeed")).toBe(true);
  expect(await inSight("Turner")).toBe(false);
  // The window's buttons and the empty part you move the window by keep their room.
  await expect(row(page).getByRole("button", { name: "Close", exact: true })).toBeInViewport();

  // The list shows every tab, and picking one brings it in sight.
  await row(page).getByRole("button", { name: "All tabs" }).click();
  await expect(page.getByRole("menuitem")).toHaveCount(11);
  await page.getByRole("menuitem", { name: /Turner/ }).click();
  await shows(page, "Turner, Line");
  await expect.poll(() => inSight("Turner")).toBe(true);
  // Home stays where it was while the others scrolled under it.
  expect(await inSight("Infeed")).toBe(false);
  expect((await home(page).boundingBox())!.x).toBe(52);

  // The wheel scrolls the tabs back.
  await tab(page, "Turner").hover();
  await page.mouse.wheel(0, -3000);
  await expect.poll(() => inSight("Infeed")).toBe(true);
});

test("on Windows the row has the window's buttons: they ask the app, and the middle one follows the window", { tag: ["@desktop"] }, async ({ page }) => {
  await inDesktopApp(page, "win32");
  await page.goto("/");
  // No system buttons to leave room for: the tabs start where the frame starts.
  expect((await home(page).boundingBox())!.x).toBe(52);

  await row(page).getByRole("button", { name: "Minimise" }).click();
  await row(page).getByRole("button", { name: "Maximise" }).click();
  expect(await asked(page)).toEqual(["minimise", "toggleMaximise"]);
  // The app says the window is maximised now: the button offers to restore it.
  await tell(page, { maximised: true, fullScreen: false });
  await expect(row(page).getByRole("button", { name: "Restore" })).toBeVisible();
  await expect(row(page).getByRole("button", { name: "Maximise" })).toHaveCount(0);
  await row(page).getByRole("button", { name: "Restore" }).click();
  await tell(page, { maximised: false, fullScreen: false });
  await expect(row(page).getByRole("button", { name: "Maximise" })).toBeVisible();

  // A double-click on the row's empty part maximises, as on a title bar. On a tab it does not.
  await row(page).dblclick({ position: { x: 700, y: 20 } });
  await home(page).dblclick();
  expect(await asked(page)).toEqual(["minimise", "toggleMaximise", "toggleMaximise", "toggleMaximise"]);

  // The close button takes clicks up to the window's top right corner, and turns red under the pointer.
  const { width } = page.viewportSize()!;
  await page.mouse.move(width - 1, 0);
  const close = row(page).getByRole("button", { name: "Close", exact: true });
  await expect.poll(() => close.evaluate((button) => getComputedStyle(button).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
  await page.mouse.click(width - 1, 0);
  expect((await asked(page)).at(-1)).toBe("close");
});

test("before the app is set up, Welcome has the bare row: the window's buttons and no tabs", { tag: ["@desktop", "@welcome"] }, async ({ page }) => {
  await inDesktopApp(page, "win32");
  await page.goto("/welcome");
  await expect(row(page).getByRole("button", { name: "Close", exact: true })).toBeVisible();
  await expect(row(page).getByRole("tab")).toHaveCount(0);
});
