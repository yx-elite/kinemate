import { expect, type Page, test } from "@playwright/test";
import { apart, drawn } from "./drawn.ts";
import { again, needsMedia, open } from "./open.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const LAST = 3;
/** To the last look, by its name. */
async function toLast(page: Page) {
  await page.locator("#look").evaluate((el) => scrollTo({ top: el.getBoundingClientRect().top + scrollY + 40, behavior: "instant" }));
  await page.waitForTimeout(600);
  const name = page.locator("#look .scene-words button").nth(LAST);
  await name.click();
  await expect(name).toHaveAttribute("aria-current", "step");
  await page.waitForTimeout(1200);
}

test("without the flight the pictures of the looks follow the scroll", async ({ page }) => {
  await page.route("**/look/flight-*", (route) => route.abort());
  await open(page);
  await toLast(page);
  await expect(page.locator(".look-still").nth(LAST)).toHaveAttribute("data-on", "");
});

test("the last look has one light, on a normal visit and after a reload", async ({ page }) => {
  needsMedia();
  test.setTimeout(60_000);
  const colours = () => drawn(page, { x: 300, y: 350, width: 840, height: 450 }, 3);
  await open(page);
  await toLast(page);
  const clip = page.locator(".look-frame > .clip[data-on]");
  await expect.poll(() => clip.evaluate((film: HTMLVideoElement) => !film.seeking && film.currentTime)).toBeGreaterThan(4.5);
  const visit = await colours();
  await again(page);
  await expect.poll(async () => apart(visit, await colours()), { timeout: 15_000 }).toBeLessThan(8);
});
