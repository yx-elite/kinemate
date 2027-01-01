import { expect, type Page, test } from "@playwright/test";
import { open } from "./open.ts";

test.use({ viewport: { width: 1440, height: 900 } });

/** What makes the thing behind a pane soft, or bends it. */
const behind = (page: Page, pane: string) =>
  page.locator(pane).evaluate((el) => {
    const style = getComputedStyle(el);
    return style.backdropFilter || style.getPropertyValue("-webkit-backdrop-filter");
  });
const show = (page: Page, id: string) =>
  page.locator(`#${id}`).evaluate((el) => scrollTo({ top: el.getBoundingClientRect().top + scrollY + 40, behavior: "instant" }));

test("glass bends at its edge in a browser that can do that, on a strong computer", async ({ page, browserName }) => {
  await open(page, "/?power=strong");
  await show(page, "facts");
  await expect.poll(() => behind(page, "[data-fact=team]")).toMatch(browserName === "chromium" ? /^url\(/ : /^blur\(/);
});
test("glass is only soft on a weak computer", async ({ page }) => {
  await open(page, "/?power=weak");
  await show(page, "facts");
  await page.waitForTimeout(500);
  expect(await behind(page, "[data-fact=team]")).toMatch(/^blur\(/);
});
test("the mark glides to what somebody chose", async ({ page }) => {
  await open(page);
  await show(page, "facts");
  const team = page.locator(".fact-team"),
    left = (part: string) => team.locator(part).evaluate((el) => Math.round(el.getBoundingClientRect().left));
  await team.getByRole("button").nth(2).click();
  await expect.poll(async () => (await left(".mark")) - (await left("button:nth-of-type(3) img"))).toBe(0);
});
