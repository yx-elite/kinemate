import { expect, test } from "@playwright/test";
import { pathIn } from "../src/shared/language/language.ts";
import { open } from "./open.ts";

test.describe("the looks on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("the old one stays until the next one's picture is here, then everything changes at once", async ({ page }) => {
    let letGo = () => {};
    const held = new Promise<void>((done) => {
      letGo = done;
    });
    await page.route(/phone-real/, async (route) => {
      await held;
      await route.continue();
    });
    await open(page);
    const look = page.locator("#look"),
      /** The look of the name, the line of text and the picture. */
      shows = () =>
        look.evaluate((box) => {
          const at = (what: string, on: string) => [...box.querySelectorAll(what)].findIndex((one) => one.matches(on));
          return [at("[role=tab]", "[aria-selected=true]"), at(".look-tabs-says p", "[data-on]"), at(".look-tabs-picture", "[data-on]")];
        });
    await look.getByRole("tab").nth(1).click();
    await expect.poll(shows).toEqual([1, 1, 1]);
    await look.getByRole("tab").nth(2).click();
    await page.waitForTimeout(600);
    expect(await shows()).toEqual([1, 1, 1]);
    letGo();
    await expect.poll(shows).toEqual([2, 2, 2]);
  });
});

test("another language comes at the same place, with its fonts and with no opening", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    // How the page stands in the moment it shows.
    new MutationObserver((_, watch) => {
      const { dataset } = document.documentElement;
      if (!("started" in dataset) || "switched" in dataset) return;
      watch.disconnect();
      Object.assign(window, {
        cameWith: { place: Math.round(document.querySelector("#compare")!.getBoundingClientRect().top), fonts: document.fonts.status, opening: "opening" in dataset },
      });
    }).observe(document, { attributes: true, subtree: true });
  });
  await open(page);
  await page.locator("#compare").evaluate((el) => scrollTo({ top: el.getBoundingClientRect().top + scrollY - 90, behavior: "instant" }));
  for (const language of ["zh", "en"] as const) {
    await page.locator(".language-tap").click();
    await page.locator(`#menu-languages a[data-language=${language}]`).click();
    await page.waitForURL((url) => url.pathname === pathIn(language, "/"));
    await expect.poll(() => page.evaluate(() => (window as { cameWith?: unknown }).cameWith)).toEqual({ place: 90, fonts: "loaded", opening: false });
  }
});
