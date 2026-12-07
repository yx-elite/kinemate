import { expect, type Locator, type Page, test } from "@playwright/test";

// Motion writes some animations into the HTML and runs others (such as fades) in the browser's
// own animation engine, so a moving icon shows up in one of the two.
const snapshot = (row: Locator) =>
  row
    .locator("svg")
    .first()
    .evaluate((svg) => ({ html: svg.outerHTML, running: svg.getAnimations({ subtree: true }).length }));

async function movesOnHover(page: Page, row: Locator) {
  const before = await snapshot(row);
  await row.hover();
  await page.waitForTimeout(150);
  const during = await snapshot(row);
  return during.html !== before.html || during.running > 0;
}

test("icons play when the pointer reaches the whole row", async ({ page }) => {
  await page.goto("/settings/appearance");
  expect(await movesOnHover(page, page.getByRole("link", { name: "Home", exact: true }))).toBe(true);
  expect(await movesOnHover(page, page.getByRole("link", { name: "Appearance" }))).toBe(true);
  expect(await movesOnHover(page, page.locator("label", { hasText: "Carbon and lime" }))).toBe(true);
  expect(await movesOnHover(page, page.locator("label", { hasText: "Paper and carbon" }))).toBe(true);
});

test("icons stay still when the computer asks for less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/settings/appearance");
  expect(await movesOnHover(page, page.getByRole("link", { name: "Home", exact: true }))).toBe(false);
  expect(await movesOnHover(page, page.locator("label", { hasText: "Carbon and lime" }))).toBe(false);
});
