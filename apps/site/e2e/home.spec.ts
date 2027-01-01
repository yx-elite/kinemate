import { expect, type Page, test } from "@playwright/test";
import { needs3d, needsMedia, open } from "./open.ts";

const ground = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);

test.describe("light and dark", () => {
  for (const [colorScheme, other] of [
    ["light", "dark"],
    ["dark", "light"],
  ] as const) {
    test.describe(colorScheme, () => {
      test.use({ colorScheme });
      test(`starts as the system is, and the button changes to ${other}`, async ({ page }) => {
        await open(page);
        const html = page.locator("html"),
          before = await ground(page);
        await expect(html).toHaveAttribute("data-theme", colorScheme);
        await page.getByRole("button", { name: "Switch between light and dark" }).click();
        await expect(html).toHaveAttribute("data-theme", other);
        await expect(html).not.toHaveAttribute("data-switching");
        expect(await ground(page)).not.toBe(before);
      });
      test("the choice stays, on every page and before anything is drawn", async ({ page }) => {
        await open(page, "/library/");
        const html = page.locator("html"),
          kept = () => page.evaluate(() => localStorage.length);
        expect(await kept()).toBe(0);
        await page.locator("[data-theme-switch]").click();
        await expect(html).toHaveAttribute("data-theme", other);
        expect(await kept()).toBe(1);
        // Only the script in the page's head is left.
        await page.route("**/*.js", (route) => route.abort());
        await page.goto("/zh/library/");
        await expect(html).toHaveAttribute("data-theme", other);
      });
    });
  }
  test("the system decides until somebody chose", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await open(page, "/library/");
    const html = page.locator("html");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(html).toHaveAttribute("data-theme", "dark");
    await page.locator("[data-theme-switch]").click();
    await expect(html).toHaveAttribute("data-theme", "light");
    await expect(html).not.toHaveAttribute("data-switching");
    for (const colorScheme of ["light", "dark"] as const) await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(500);
    await expect(html).toHaveAttribute("data-theme", "light");
  });
});

test.describe("the menu", () => {
  test("opens from its word, and Escape gives the keyboard back", async ({ page }) => {
    await open(page);
    const word = page.getByRole("button", { name: "Library" });
    await word.focus();
    await page.keyboard.press("Enter");
    await expect(word).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("group", { name: "Library" }).getByRole("link", { name: /^Machines/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(word).toHaveAttribute("aria-expanded", "false");
    await expect(word).toBeFocused();
  });
  test.describe("on a phone", () => {
    test.use({ viewport: { width: 390, height: 844 } });
    test("is one list, and a place on the page closes it", async ({ page }) => {
      await open(page);
      await page.getByRole("button", { name: "Menu" }).click();
      const list = page.getByRole("dialog", { name: "Menu" });
      await list.getByRole("link", { name: "Compare" }).click();
      await expect(list).toBeHidden();
      await expect(page.locator("#compare h2")).toBeInViewport();
    });
  });
});

test("the first Tab leads past the bar", async ({ page, browserName }) => {
  // Safari goes to links only when somebody asks for it in its settings.
  test.skip(browserName === "webkit");
  await open(page);
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to the text" });
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
});

test.describe("the key", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  const down = (page: Page) => page.locator(".desk-cap").evaluate((cap) => new DOMMatrix(getComputedStyle(cap).transform).f > 2);
  test("goes down under the mouse, and up again", async ({ page }) => {
    await open(page);
    await page.locator(".desk-hit").hover();
    await page.mouse.down();
    await expect.poll(() => down(page)).toBe(true);
    await page.mouse.up();
    await expect.poll(() => down(page)).toBe(false);
  });
  test("goes down with the space bar", async ({ page }) => {
    await open(page);
    await page.locator(".desk-hit").focus();
    await page.keyboard.down("Space");
    await expect.poll(() => down(page)).toBe(true);
    await page.keyboard.up("Space");
    await expect.poll(() => down(page)).toBe(false);
  });
});

test.describe("a press on the key as soon as it is there", () => {
  test.use({ viewport: { width: 1710, height: 932 } });
  /** Holds back the files that `what` names. Gives back how to let them come. */
  async function holds(page: Page, what: RegExp) {
    let come = () => {};
    const may = new Promise<void>((done) => (come = done));
    await page.route(what, async (route) => {
      await may;
      await route.continue().catch(() => undefined);
    });
    return come;
  }
  /** Presses as soon as the desk shows through the opening. */
  async function pressesEarly(page: Page) {
    await page.goto("/", { waitUntil: "commit" });
    await page.locator('html[data-opening="out"]').waitFor();
    const { x, y, width } = (await page.locator(".desk-hit").boundingBox())!;
    await page.mouse.move(x + width / 2, y + 6);
    await page.mouse.down();
    await expect.poll(() => page.locator(".desk-key").evaluate((key) => getComputedStyle(key).opacity)).toBe("1");
    await expect.poll(() => page.locator(".desk-cap").evaluate((cap) => new DOMMatrix(getComputedStyle(cap).transform).f > 2)).toBe(true);
    await page.mouse.up();
  }
  const runs = (page: Page) =>
    expect
      .poll(() =>
        page.locator(".screen video").evaluateAll((all) => all.some((one) => (one as HTMLVideoElement).currentTime > 0 && !(one as HTMLVideoElement).paused)),
      )
      .toBe(true);
  for (const [what, files] of [
    ["the page's own code", /\.js(\?|$)/],
    ["its clip", /\.mp4$/],
    ["every large picture", /\/media\/.*\.avif$/],
  ] as const)
    test(`runs the machine, also before ${what} is there`, async ({ page }) => {
      needsMedia();
      const come = await holds(page, files);
      await pressesEarly(page);
      if (String(files).includes("mp4")) await expect(page.locator(".desk-hit")).toHaveAttribute("aria-pressed", "true");
      await page.waitForTimeout(600);
      come();
      await expect(page.locator(".desk-hit")).toHaveAttribute("aria-pressed", "true");
      await runs(page);
    });
});

for (const path of ["/", "/zh/"])
  for (const [width, height] of [
    [1710, 932],
    [1440, 820],
    [2200, 1200],
    [1180, 800],
  ])
    test(`the top of the key runs the machine on ${path} at ${width} × ${height}`, async ({ page }) => {
      needsMedia();
      await page.setViewportSize({ width, height });
      await open(page, path);
      const key = page.locator(".desk-hit"),
        { x, y, width: wide } = (await key.boundingBox())!;
      for (const on of ["true", "false"]) {
        await page.mouse.click(x + wide / 2, y + 4);
        await expect(key).toHaveAttribute("aria-pressed", on);
      }
    });

test.describe("the real shared file", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  for (const path of ["/", "/zh/"])
    test(`of ${path} has nothing over it, also when it opens before its section is in place`, async ({ page }) => {
      await open(page, path);
      await needs3d(page);
      await page.locator("#share").evaluate((el) => scrollTo({ top: el.getBoundingClientRect().top + scrollY - 0.28 * innerHeight, behavior: "instant" }));
      const card = page.locator(".share-file"),
        shown = () => card.evaluate((el) => getComputedStyle(el).visibility === "visible" && Number(getComputedStyle(el).opacity) > 0);
      await expect.poll(shown).toBe(true);
      // By itself: a press of the mouse would first scroll to the button.
      await page.locator(".share-open").evaluate((button: HTMLElement) => button.click());
      // The file hears how much of its top lies under the bar.
      await expect(page.locator(".share-window iframe")).toHaveAttribute("src", /\.html#top=[1-9]\d$/);
      expect(await shown()).toBe(false);
      await page.locator(".share-close").click();
      await expect.poll(shown).toBe(true);
    });
});
test("on a phone the real shared file fills the screen, with nothing of the page over it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await needs3d(page);
  await page.locator(".share-open").click();
  await expect(page.locator(".share-window iframe[data-on]")).toBeInViewport();
  const over = () =>
    page.evaluate(() => {
      const pane = document.querySelector(".share-window")!,
        places = [0.1, 0.3, 0.5, 0.7, 0.9].flatMap((x) => [0.03, 0.1, 0.2, 0.4, 0.6, 0.8, 0.97].map((y) => [x * innerWidth, y * innerHeight]));
      return places.filter(([x, y]) => !pane.contains(document.elementFromPoint(x, y))).length;
    });
  await expect.poll(over).toBe(0);
  await page.locator(".share-close").click();
  await expect(page.locator(".share-window iframe")).toHaveCount(0);
});

test.describe("with less motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });
  test("nothing opens, flies or is pinned", async ({ page }) => {
    await page.goto("/");
    await page.locator("html[data-started]").waitFor();
    await expect(page.locator("html")).not.toHaveAttribute("data-opening");
    await expect(page.locator("html")).not.toHaveAttribute("data-pins");
    await expect(page.locator("#look article")).toHaveCount(4);
    for (const title of await page.locator("#look article h3").all()) await expect(title).toBeVisible();
  });
});
