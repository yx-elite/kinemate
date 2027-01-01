// What makes a page stutter, and can be told without a clock: how fast this computer is changes nothing here. `pnpm --filter site smooth` measures the time.
import { expect, type JSHandle, type Page, test } from "@playwright/test";
import { apart, drawn } from "./drawn.ts";
import { needsMedia, open } from "./open.ts";

test.use({ viewport: { width: 1440, height: 900 } });

/** For the way through the whole page. Without a graphics chip, as on GitHub, Safari's engine draws only a few pictures a second. */
const LONG = 180_000;
/** Scrolls through the whole page, and gives back what was counted more often than `most` on the way. */
async function oftenIn(page: Page, counted: JSHandle<Map<string, number>>, most: number) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 60) {
      scrollTo({ top: y, behavior: "instant" });
      await new Promise(requestAnimationFrame);
    }
  });
  return counted.evaluate((all, most) => [...all].filter(([, times]) => times > most), most);
}

test("the page writes only what changes while it scrolls", async ({ page }) => {
  test.setTimeout(LONG);
  await open(page);
  const same = await page.evaluateHandle(() => {
    const same = new Map<string, number>(),
      watch = new MutationObserver((all) => {
        for (const { target, attributeName, oldValue } of all) {
          const el = target as Element;
          if (attributeName && el.getAttribute(attributeName) === oldValue) {
            const key = `${attributeName} of .${[...el.classList].join(".")}`;
            same.set(key, (same.get(key) ?? 0) + 1);
          }
        }
      });
    watch.observe(document.body, { subtree: true, attributes: true, attributeOldValue: true });
    return same;
  });
  // Now and then a value stays the same for a picture or two. One that is written each time is a fault.
  expect(await oftenIn(page, same, 30)).toEqual([]);
});

test("while the page moves, a big part of it is only moved or faded", async ({ page }) => {
  test.setTimeout(LONG);
  await open(page);
  const others = await page.evaluateHandle(() => {
    /** So many things in it make it big: each of them would work out its style anew. */
    const BIG = 60,
      FREE = ["transform", "translate", "scale", "opacity", "visibility"],
      sayings = (style: string | null) => new Map((style ?? "").split(";").map((one) => one.split(/:(.*)/s).map((part) => part.trim()) as [string, string])),
      found = new Map<string, number>(),
      watch = new MutationObserver((all) => {
        for (const { target, oldValue } of all) {
          const el = target as Element,
            [before, now] = [sayings(oldValue), sayings(el.getAttribute("style"))];
          if (el.querySelectorAll("*").length < BIG) continue;
          for (const name of new Set([...before.keys(), ...now.keys()]))
            if (!FREE.includes(name) && before.get(name) !== now.get(name))
              found.set(`${name} of .${el.className}`, (found.get(`${name} of .${el.className}`) ?? 0) + 1);
        }
      });
    watch.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ["style"], attributeOldValue: true });
    return found;
  });
  // Once, as a section comes near, is no fault.
  expect(await oftenIn(page, others, 3)).toEqual([]);
});

test("a section that stops or starts to move keeps its layer, so nothing is laid out again", async ({ page }) => {
  await open(page);
  const moved = ".calm-words, .scene-stage, .scene-head, .number";
  for (const top of [0, 3200, 7400, 9200, 15300]) {
    await page.evaluate((top) => scrollTo({ top, behavior: "instant" }), top);
    await expect.poll(() => page.locator(moved).evaluateAll((all) => all.filter((el) => getComputedStyle(el).transform === "none").length)).toBe(0);
  }
});

// A picture that stands while the wheel turns feels like a page that hangs. Cut in parts, so they run side by side.
const PARTS = 4;
for (let part = 0; part < PARTS; part++)
  test(`the picture goes on with the scroll, part ${part + 1} of ${PARTS} of the page`, async ({ page }) => {
    needsMedia();
    test.setTimeout(90_000);
    await open(page);
    const long = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight),
      STEP = 120,
      steps = Math.floor(long / STEP / PARTS),
      still: number[] = [];
    let before: number[] | undefined;
    for (let i = part * steps; i <= (part + 1) * steps; i++) {
      await page.evaluate((top) => scrollTo({ top, behavior: "instant" }), i * STEP);
      await page.waitForTimeout(before ? 120 : 1500);
      const now = await drawn(page, { x: 0, y: 0, width: 1440, height: 900 }, 48);
      if (before && apart(before, now) < 6) still.push(i * STEP);
      before = now;
    }
    expect(still).toEqual([]);
  });

test("light and dark change in one picture", async ({ page }) => {
  await open(page);
  const colours = await page.evaluate(async () => {
    const root = document.documentElement,
      seen = new Set<string>(),
      picture = () => new Promise(requestAnimationFrame);
    document.querySelector<HTMLElement>("[data-theme-switch]")!.click();
    for (const from = root.dataset.theme; root.dataset.theme === from;) await picture();
    for (let i = 0; i < 20; i++) {
      seen.add(["h1", ".menu-words button", ".first-pin"].map((what) => getComputedStyle(document.querySelector(what)!).color).join());
      await picture();
    }
    return seen.size;
  });
  expect(colours).toBe(1);
});
