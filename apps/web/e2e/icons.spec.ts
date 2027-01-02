import { expect, type Locator, type Page, test } from "@playwright/test";

// Motion writes some animations into the HTML and runs others (such as fades) in the browser's
// own animation engine, so a moving icon shows up in one of the two.
const snapshot = (row: Locator) =>
  row
    .locator("svg")
    .first()
    .evaluate((svg) => ({ html: svg.outerHTML, running: svg.getAnimations({ subtree: true }).length }));

/** Points at `row`, and gives a check that says whether its icon has moved since. */
async function hover(row: Locator) {
  const before = await snapshot(row);
  await row.hover();
  return async () => {
    const now = await snapshot(row);
    return now.html !== before.html || now.running > 0;
  };
}

/** Lets the page draw a few frames: Motion starts a hover animation on the next one. */
const nextFrames = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done())))));

test("icons play when the pointer reaches the whole row", { tag: ["@home", "@library", "@settings"] }, async ({ page }) => {
  await page.goto("/settings/appearance");
  for (const row of [page.getByRole("link", { name: "Workspace", exact: true }), page.getByRole("link", { name: "Library", exact: true }), page.getByRole("link", { name: "Appearance" }), page.getByRole("radio", { name: "Dark" }), page.getByRole("radio", { name: "Light" })]) {
    await expect.poll(await hover(row)).toBe(true);
  }
});

test("icons stay still when the computer asks for less motion", { tag: ["@home", "@library", "@settings"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/settings/appearance");
  for (const row of [page.getByRole("link", { name: "Workspace", exact: true }), page.getByRole("link", { name: "Library", exact: true }), page.getByRole("radio", { name: "Dark" })]) {
    const moved = await hover(row);
    await nextFrames(page);
    expect(await moved()).toBe(false);
  }
});
