import { expect, type Page, test } from "@playwright/test";
import { open } from "./open.ts";

test.use({ viewport: { width: 1710, height: 932 } });

/** Which line of the scale is the longest, and the name beside it. */
const wave = (page: Page) =>
  page.locator(".band").evaluate((band) => {
    const long = [...band.querySelectorAll<HTMLElement>("i.band-mark, .band-mark i")].map((line) => Number(line.style.scale.split(" ")[0]));
    return { at: long.indexOf(Math.max(...long)), name: band.querySelector(".band-name")!.textContent };
  });

test("the open scale follows the mouse, also after it stood still", async ({ page }) => {
  await open(page);
  await page.locator("#motion").evaluate((el) => scrollTo({ top: el.getBoundingClientRect().top + scrollY + 300, behavior: "instant" }));
  await expect(page.locator(".band")).toBeVisible();
  const links = page.locator(".band a"),
    { x, y, height } = (await page.locator(".band").boundingBox())!;
  for (let i = 1; i < (await links.count()); i++) {
    await page.mouse.move(x + 20, y + (height / 6) * i);
    await expect.poll(async () => (await wave(page)).name).toBe(await links.nth(i).getAttribute("aria-label"));
    await expect.poll(async () => Math.abs((await wave(page)).at - i * 5)).toBeLessThan(2);
    // Long enough for the wave to be whole, and to rest.
    await page.waitForTimeout(i === 1 ? 1500 : 200);
  }
});
