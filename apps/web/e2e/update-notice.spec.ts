import { expect, type Page, test } from "@playwright/test";
import { fakeApp, inDesktopApp } from "./desktop-app";

// The "update ready" notice of the desktop app: a dot on your face in the sidebar, the first row of
// your menu and a card at the foot of the open sidebar. The tests stand in for the app's bridge.

const face = (page: Page) => page.getByRole("button", { name: "Your profile and settings" });
const dot = (page: Page) => face(page).locator("[data-update-dot]");
const card = (page: Page) => page.getByRole("navigation", { name: "Main" }).getByRole("region", { name: "Update ready" });
/** Closes your menu and waits until it is gone, so the next click on your face opens a new one. */
async function closeMenu(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
}
const menuRow = (page: Page) => page.getByRole("menu").getByRole("menuitem", { name: "Restart to update" });

async function showsNothing(page: Page) {
  await expect(face(page)).toHaveAccessibleName("Your profile and settings");
  await expect(dot(page)).toHaveCount(0);
  await expect(card(page)).toHaveCount(0);
  await face(page).click();
  await expect(page.getByRole("menu").getByRole("menuitem", { name: "Edit profile" })).toBeVisible();
  await expect(menuRow(page)).toHaveCount(0);
  await closeMenu(page);
}

async function showsVersion(page: Page, version: string) {
  await expect(dot(page)).toBeVisible();
  await expect(face(page)).toHaveAccessibleName("Your profile and settings: update ready");
  await expect(card(page)).toContainText(`Kinemate ${version}`);
  await face(page).click();
  await expect(menuRow(page)).toContainText(version);
  await closeMenu(page);
}

test("in a browser, with no desktop app around it, no update notice shows", { tag: ["@home"] }, async ({ page }) => {
  await page.goto("/");
  await showsNothing(page);
});

test("a downloaded update shows on your face, in your menu and in the open sidebar, and Restart asks the app once", { tag: ["@home"] }, async ({ page }) => {
  await inDesktopApp(page, { ready: "0.2.0" });
  await page.goto("/");
  await showsVersion(page, "0.2.0");

  // It leads to what is new in the version that waits, not in the one that runs.
  await expect(card(page).getByRole("link", { name: "What’s new" })).toHaveAttribute("href", /\/releases\/tag\/v0\.2\.0$/);
  const restart = card(page).getByRole("button", { name: "Restart" });
  await restart.click();
  await expect(restart).toBeDisabled();
  // While the app quits, the menu's row asks for nothing more.
  await face(page).click();
  await menuRow(page).click();
  expect(await (await fakeApp(page)).evaluate((app) => app.restarts)).toBe(1);

  // The dot and the row are on every page, such as Settings.
  await page.goto("/settings/about");
  await showsVersion(page, "0.2.0");
});

test("an update that finishes downloading while you work shows without a reload", { tag: ["@home"] }, async ({ page }) => {
  await inDesktopApp(page);
  await page.goto("/");
  await showsNothing(page);

  await (await fakeApp(page)).evaluate((app) => app.announce("0.3.1"));
  await showsVersion(page, "0.3.1");
  await face(page).click();
  await menuRow(page).click();
  await expect(card(page).getByRole("button", { name: "Restart" })).toBeDisabled();
  expect(await (await fakeApp(page)).evaluate((app) => app.restarts)).toBe(1);
});

test("in the narrowest sidebar Restart goes under the words, and nothing leaves the card", { tag: ["@home"] }, async ({ page, context }) => {
  await inDesktopApp(page, { ready: "0.2.0" });
  const places = async () => {
    await page.goto("/");
    const link = await card(page).getByRole("link").boundingBox();
    const restart = await card(page).getByRole("button").boundingBox();
    const whole = await card(page).boundingBox();
    return { link: link!, restart: restart!, whole: whole! };
  };
  const wide = await places();
  expect(wide.restart.y + wide.restart.height).toBeLessThanOrEqual(wide.link.y);

  await context.addCookies([{ name: "km-side-width", value: "200", domain: "127.0.0.1", path: "/" }]);
  const narrow = await places();
  expect(narrow.restart.y).toBeGreaterThanOrEqual(narrow.link.y + narrow.link.height);
  for (const { x, width } of [narrow.link, narrow.restart]) expect(x + width).toBeLessThan(narrow.whole.x + narrow.whole.width);
});
