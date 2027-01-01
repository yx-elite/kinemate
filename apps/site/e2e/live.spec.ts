// The live 3D view, when it can't come: the page says so, lets go of what it took, and tries again.
import { expect, type Page, test } from "@playwright/test";
import { needs3d, needsMedia, open } from "./open.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const MODEL = "**/*.glb",
  OPENS = "Opening 3D…";
/** What needs 3D: the machine on the laptop once somebody turns it, and the one that follows a length of their own. */
const PLACES = {
  laptop: { hint: ".hand-hint", fails: "3D doesn’t work here, so the picture stays", asks: (page: Page) => page.locator(".screen-stage").press("ArrowRight") },
  motion: {
    hint: ".motion-hint",
    fails: "3D doesn’t work here. The times are right.",
    async asks(page: Page) {
      const bar = page.locator("#motion .motion-bar").first();
      // The bar is free at the last step of the section.
      await page.locator("#motion").evaluate((el) => scrollTo({ top: el.getBoundingClientRect().bottom + scrollY - 1.3 * innerHeight, behavior: "instant" }));
      await page.waitForTimeout(500);
      await bar.press("ArrowRight");
    },
  },
};

for (const [name, { hint, fails, asks }] of Object.entries(PLACES)) {
  test(`without its model the 3D view of the ${name} says so, and tries again with the same view`, async ({ page }) => {
    let asked = 0;
    await page.route(MODEL, (route) => (asked++, route.abort()));
    await open(page, "/?power=strong");
    await needs3d(page);
    for (const time of [1, 2]) {
      await asks(page);
      await expect.poll(() => asked).toBe(time);
      await expect(page.locator(hint)).toHaveText(fails);
    }
    await expect(page.locator(".live canvas")).toHaveCount(1);
  });
  test(`without its code the 3D view of the ${name} says so`, async ({ page }) => {
    await open(page, "/?power=strong");
    await page.route("**/*.js", (route) => route.abort());
    await asks(page);
    await expect(page.locator(hint)).toHaveText(fails);
  });
}

test("a browser that gives no 3D view keeps no empty box", async ({ page }) => {
  await open(page, "/?power=strong");
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await PLACES.laptop.asks(page);
  await expect(page.locator(PLACES.laptop.hint)).toHaveText(PLACES.laptop.fails);
  await expect(page.locator(".live")).toHaveCount(0);
});

test("when two places ask for 3D, only the newest one gets it, and the other says nothing", async ({ page }) => {
  needsMedia();
  test.setTimeout(60_000);
  let come = () => {};
  const may = new Promise<void>((done) => (come = done));
  await page.route(MODEL, async (route) => {
    await may;
    await route.continue();
  });
  await open(page, "/?power=strong");
  await needs3d(page);
  const { laptop, motion } = PLACES;
  await laptop.asks(page);
  await expect(page.locator(laptop.hint)).toHaveText(OPENS);
  await motion.asks(page);
  await expect(page.locator(motion.hint)).toHaveText(OPENS);
  come();
  await expect(page.locator(laptop.hint)).toHaveText("");
  // Without a graphics chip its first picture takes long.
  await expect(page.locator("#motion .live[data-on]")).toHaveCount(1, { timeout: 30_000 });
});
