import { expect, type Page, test } from "@playwright/test";
import { LANGUAGES, pathIn } from "../src/shared/language/language.ts";
import { again, open } from "./open.ts";

/** The sections of one window. */
const SECTIONS = ["ai", "compare", "share", "facts"];
const WINDOWS = [
  [1280, 720],
  [1440, 900],
  [2560, 1300],
];
/** Where the top and the foot of a section stand in the window. Half a point over the top is 0 too, and never -0. */
const standing = (page: Page, id: string) =>
  page.locator(`#${id}`).evaluate((el) => {
    const { top, bottom } = el.getBoundingClientRect();
    return [Math.round(top) + 0, Math.round(bottom)];
  });
/** Puts the top of a section this far over the top of the window. */
const scrollOver = (page: Page, id: string, over: number) =>
  page.locator(`#${id}`).evaluate(async (el, over) => {
    scrollTo({ top: el.getBoundingClientRect().top + scrollY + over, behavior: "instant" });
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
  }, over);

/** So far the page goes each time, in window heights. */
const STEP = 0.05;
/** Which of them are whole in the window, under the top bar, and not fading. */
const inSight = (all: Element[]) => {
  const bar = document.querySelector(".top")!.getBoundingClientRect().bottom;
  return all.flatMap((el, i) => {
    const { top, bottom, height } = el.getBoundingClientRect(),
      clear = (one: Element | null): number => (one ? Number(getComputedStyle(one).opacity) * clear(one.parentElement) : 1);
    return height && top >= bar && bottom <= innerHeight && clear(el) > 0.95
      ? [`${i} ${el.className} ${(el.getAttribute("aria-label") ?? el.textContent)!.slice(0, 20)}`]
      : [];
  });
};

for (const language of LANGUAGES) {
  const path = pathIn(language, "/");
  for (const [width, height] of WINDOWS)
    test(`the sections of ${path} go by with the page at ${width} × ${height}, and can be read on the way`, async ({ page }) => {
      // Without a graphics chip, as on GitHub, each picture of a big window takes long.
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      await open(page, path);
      for (const id of SECTIONS) {
        const whole = new Map<string, number>();
        for (let over = -0.95; over < 0.5; over += STEP) {
          await scrollOver(page, id, over * height);
          expect(Math.abs((await standing(page, id))[0] + over * height), id).toBeLessThan(2);
          for (const one of await page.locator(`#${id} :is(.section-title, .section-text, button)`).evaluateAll(inSight))
            whole.set(one, (whole.get(one) ?? 0) + STEP);
        }
        expect(
          [...whole].filter(([, far]) => far < 0.5).map(([what, far]) => `${what}: ${far.toFixed(2)}`),
          id,
        ).toEqual([]);
      }
    });
  test(`a link on ${path} finds its section whole, and so does an address`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, path);
    // Nothing on the page leads to the facts.
    for (const id of SECTIONS.filter((id) => id !== "facts")) {
      await page
        .locator(`a[href="#${id}"], a[href="${path}#${id}"]`)
        .first()
        .evaluate((link: HTMLElement) => link.click());
      await expect.poll(() => standing(page, id), id).toEqual([0, 900]);
    }
    await page.goto("about:blank");
    await page.goto(`${path}#facts`);
    await expect.poll(() => standing(page, "facts")).toEqual([0, 900]);
  });
}

test("a computer that turned out slow keeps every section where it is, also as the window changes", async ({ page }) => {
  await page.addInitScript(() => {
    const busy = () => {
      for (const until = performance.now() + 45; performance.now() < until;);
      requestAnimationFrame(busy);
    };
    requestAnimationFrame(busy);
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  // Without 3D the plain section is there from the start, and its height goes with the width of the window.
  test.skip(!(await page.locator("html[data-zoom]").count()), "The opening is not the long one here.");
  await scrollOver(page, "ai", 0);
  const down = () => page.locator("#ai").evaluate((el) => Math.round(el.getBoundingClientRect().top + scrollY)),
    before = await down();
  // By then the page knows how slow it is here.
  await page.waitForTimeout(4000);
  await page.setViewportSize({ width: 1420, height: 900 });
  await page.waitForTimeout(500);
  expect(Math.abs((await down()) - before)).toBeLessThan(2);
});

test("a film that loads doesn't stop the way to a section", async ({ page }) => {
  await open(page);
  await page
    .locator('a[href="#share"], a[href="/#share"]')
    .first()
    .evaluate((link: HTMLElement) => link.click());
  await page
    .locator("video")
    .first()
    .evaluate((film) => film.dispatchEvent(new Event("resize")));
  await expect.poll(async () => (await standing(page, "share"))[0]).toBe(0);
});

test("the page ends with its footer", async ({ page }) => {
  await open(page, "/?power=strong");
  const under = () =>
    page.locator(".foot").evaluate((foot) => Math.round(document.documentElement.scrollHeight - scrollY - foot.getBoundingClientRect().bottom));
  await scrollOver(page, "facts", 0);
  await page.waitForTimeout(500);
  expect(Math.abs(await under())).toBe(0);
});

test("a page that loads again stands where it stood", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/#compare");
  for (const id of ["compare", "share"]) {
    const top = () => page.locator(`#${id}`).evaluate((el) => Math.round(el.getBoundingClientRect().top));
    await scrollOver(page, id, -60);
    await again(page);
    await expect.poll(top).toBe(60);
  }
});
