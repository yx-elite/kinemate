import { expect, type Page, test } from "@playwright/test";
import { ABOUT, type Language, LANGUAGES, pathIn } from "../src/shared/language/language.ts";
import { inEveryLanguage, open } from "./open.ts";

const at = (page: Page) => page.evaluate(() => location.pathname + location.search + location.hash);
const offer = (page: Page) => page.locator(".language-line");
const icon = (page: Page) => page.locator(".language-tap"),
  menu = (page: Page) => page.locator("#menu-languages");
/** Goes from a home page to another, by the menu of the top bar. */
async function change(page: Page, language: Language) {
  await icon(page).click();
  await menu(page).getByRole("link", { name: ABOUT[language].name, exact: true }).click();
  await page.waitForURL((url) => url.pathname === pathIn(language, "/"));
  await page.locator("html[data-started]").waitFor();
}

test.describe("the first visit", () => {
  for (const [locale, lands] of [
    ["zh-CN", "/zh/"],
    ["zh-TW", "/zh/"],
    ["en-GB", "/"],
    ["de-DE", "/"],
  ]) {
    test.describe(locale, () => {
      test.use({ locale });
      test(`lands on ${lands}`, async ({ page }) => {
        await open(page);
        expect(await at(page)).toBe(lands);
        await expect(offer(page)).toBeHidden();
      });
    });
  }
  test.describe("with Chinese after another language", () => {
    test("the first one that the site speaks counts", async ({ page }) => {
      await page.addInitScript(() => Object.defineProperty(navigator, "languages", { value: ["de-DE", "zh-Hans-CN", "en"] }));
      await open(page);
      expect(await at(page)).toBe("/zh/");
    });
  });
});

test.describe("with a Chinese system", () => {
  test.use({ locale: "zh-CN" });
  test("the opening plays there, as on any first visit", async ({ page }) => {
    await page.goto("/");
    await page.waitForURL("/zh/");
    await expect(page.locator("html")).toHaveAttribute("data-opening");
  });
  test("the place and the question of the address come along, and nothing of the English page loads", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (request) => asked.push(new URL(request.url()).pathname));
    await open(page, "/?from=mail#compare");
    expect(await at(page)).toBe("/zh/?from=mail#compare");
    await expect(page.locator("#compare h2")).toBeInViewport();
    const pictures = asked.slice(0, asked.indexOf("/zh/")).filter((name) => /^\/(media|images)\//.test(name));
    expect(pictures).toEqual([]);
  });
  test("the way back never leads to the English page", async ({ page }) => {
    await page.goto("about:blank");
    await open(page);
    expect(await page.evaluate(() => history.length)).toBe(2);
  });
  test("who chose English stays there, also on the next visit", async ({ page, context }) => {
    await open(page);
    await change(page, "en");
    expect(await at(page)).toBe("/");
    const next = await context.newPage();
    await open(next);
    expect(await at(next)).toBe("/");
    await expect(offer(next)).toBeHidden();
  });
  test("a link to another page keeps its language and offers Chinese, until somebody closes that", async ({ page }) => {
    await open(page, "/library/");
    expect(await at(page)).toBe("/library/");
    await expect(offer(page).getByRole("link", { name: "查看中文版" })).toHaveAttribute("href", "/zh/library/");
    await offer(page).getByRole("button", { name: "Close" }).click();
    await expect(offer(page)).toBeHidden();
    await open(page, "/docs/");
    await expect(offer(page)).toBeHidden();
  });
  test("who comes to the English home page from a page of the site isn't moved", async ({ page }) => {
    await open(page, "/library/");
    await page.locator(".top .brand").click();
    await page.waitForURL((url) => url.pathname === "/");
    await page.locator("html[data-started]").waitFor();
    expect(await at(page)).toBe("/");
    await expect(offer(page)).toBeVisible();
  });
  test("a browser that keeps nothing changes the language all the same, with no loop", async ({ page }) => {
    await page.addInitScript(() => {
      for (const name of ["localStorage", "sessionStorage"])
        Object.defineProperty(window, name, {
          get() {
            throw new DOMException("refused", "SecurityError");
          },
        });
    });
    const faults: string[] = [];
    page.on("pageerror", ({ message }) => faults.push(message));
    await open(page);
    expect(await at(page)).toBe("/zh/");
    await change(page, "en");
    expect(await at(page)).toBe("/");
    await offer(page).getByRole("button", { name: "Close" }).click();
    await expect(offer(page)).toBeHidden();
    await change(page, "zh");
    expect(await at(page)).toBe("/zh/");
    expect(faults).toEqual([]);
  });
});

test("an English browser on a Chinese page is offered English", async ({ page }) => {
  await open(page, "/zh/library/");
  await offer(page).getByRole("link", { name: "View in English" }).click();
  await page.waitForURL("/library/");
  await open(page, "/zh/");
  expect(await at(page)).toBe("/zh/");
});

test.describe("the menu of the languages", () => {
  test("has each language by its own name, and the page's own only closes it", async ({ page }) => {
    await open(page, "/library/");
    await page.getByRole("button", { name: "Language" }).click();
    await expect(menu(page).getByRole("link")).toHaveText(LANGUAGES.map((one) => ABOUT[one].name));
    const own = menu(page).getByRole("link", { name: "English" });
    await expect(own).toHaveAttribute("aria-current", "true");
    await expect(menu(page).locator("svg")).toHaveCount(1);
    const [button, box] = [(await icon(page).boundingBox())!, (await menu(page).boundingBox())!];
    expect(Math.abs(button.x + button.width - box.x - box.width)).toBeLessThan(1);
    await own.click();
    await expect(menu(page)).toBeHidden();
    expect(await at(page)).toBe("/library/");
  });
  test("goes by the keyboard, and gives it back to the icon", async ({ page, browserName }) => {
    await open(page, "/library/");
    const links = menu(page).getByRole("link");
    await icon(page).focus();
    await page.keyboard.press("Enter");
    await expect(links.first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(links.nth(1)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expect(icon(page)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(links.first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu(page)).toBeHidden();
    await expect(icon(page)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Tab");
    await expect(menu(page)).toBeHidden();
    // Safari's Tab goes to buttons only when somebody asks for it in its settings.
    if (browserName !== "webkit") await expect(page.locator("[data-theme-switch]")).toBeFocused();
  });
  test("closes on a click beside it, and as another menu opens", async ({ page }) => {
    await open(page, "/library/");
    const closes = async (go: () => Promise<void>) => {
      await icon(page).click();
      await expect(menu(page)).toBeVisible();
      await go();
      await expect(menu(page)).toBeHidden();
    };
    await closes(() => page.locator("h1").click());
    await closes(() => icon(page).click());
    await closes(() => page.getByRole("button", { name: "Product" }).hover());
    await expect(page.locator(".menu-glass")).toBeVisible();
  });
});

test("the menu keeps the place on the page", async ({ page }) => {
  await open(page, "/#download");
  await page.locator("#compare").evaluate((el) => scrollTo({ top: el.getBoundingClientRect().top + scrollY + 120, behavior: "instant" }));
  await change(page, "zh");
  await expect(page.locator("html")).not.toHaveAttribute("data-opening");
  await expect.poll(() => page.locator("#compare").evaluate((el) => Math.abs(el.getBoundingClientRect().top + 120))).toBeLessThan(8);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("the languages are in the menu, and no page stands out at the side in Chinese", async ({ page }) => {
    for (const path of ["/zh/", "/zh/library/", "/zh/docs/"]) {
      await open(page, path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      // The page cuts what stands out, so each text is asked too.
      const out = await page.locator("main :is(h1, h2, h3, p, a, button):visible").evaluateAll((all) => all.filter((one) => !one.closest(".screen, .menu-list") && one.getBoundingClientRect().right > innerWidth + 1).map((one) => one.textContent));
      expect(out).toEqual([]);
    }
    await page.getByRole("button", { name: "菜单" }).click();
    await page.getByRole("dialog", { name: "菜单" }).getByRole("link", { name: "English" }).click();
    await page.waitForURL("/docs/");
  });
});

/** Names and units that are the same in Chinese. */
const SAME = /Kinemate|Kinora|\bAI\b|STEP|GitHub|YouTube|Beta|Mac|Windows|Apple|Claude Code|Codex|Antigravity|Gemini CLI|OpenCode|CC BY 4\.0|AMR|[PRT]A?Z?-\d+|\b(\d|4K|3D|MB|mm|s|X|J\d|cell\.step|table\.step|amr\.step|DWG|PDF)\b|\.html$/g;
test.describe("the words", () => {
  inEveryLanguage((path, language) => {
    test(`of ${path} are all in its language, and it leads to the others`, async ({ page }) => {
      await page.goto(path);
      const words = await page.evaluate((language) => {
        const own = (el: Element | null) => !!el && !el.closest("script, style, noscript") && el.closest("[lang]")!.getAttribute("lang")!.startsWith(language),
          texts: string[] = [document.title, document.querySelector<HTMLMetaElement>("meta[name=description]")!.content],
          all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (all.nextNode()) if (own(all.currentNode.parentElement)) texts.push(all.currentNode.textContent!);
        for (const el of document.querySelectorAll("[aria-label], [alt], [title], [aria-valuetext], [data-how], [data-close]"))
          if (own(el)) for (const name of ["aria-label", "alt", "title", "aria-valuetext", "data-how", "data-close"]) texts.push(el.getAttribute(name) ?? "");
        return texts;
      }, language);
      const isOther = (text: string) => (language === "zh" ? /[a-z]{2}/i.test(text.replaceAll(SAME, "")) && !/\p{Script=Han}/u.test(text) : /\p{Script=Han}/u.test(text));
      expect(words.filter(isOther)).toEqual([]);
      expect(words.filter((text) => /\{\w+\}|undefined/.test(text))).toEqual([]);

      const english = path.slice(pathIn(language, "").length),
        link = (rel: string) => page.locator(`link[rel=${rel}]`).evaluateAll((all) => Object.fromEntries(all.map((one) => [one.getAttribute("hreflang") ?? "own", new URL((one as HTMLLinkElement).href).pathname])));
      expect(await link("canonical")).toEqual({ own: path });
      expect(await link("alternate")).toEqual({ ...Object.fromEntries(LANGUAGES.map((one) => [ABOUT[one].tag, pathIn(one, english)])), "x-default": english });
      const ways = LANGUAGES.map((one) => ({ href: pathIn(one, english), hreflang: ABOUT[one].tag, lang: ABOUT[one].tag, own: one === language }));
      for (const place of ["#menu-languages", ".menu-list"])
        expect(await page.locator(`${place} .languages a`).evaluateAll((all) => all.map((one) => ({ href: one.getAttribute("href"), hreflang: one.getAttribute("hreflang"), lang: one.getAttribute("lang"), own: one.hasAttribute("aria-current") })))).toEqual(ways);
    });
  });
});

test.describe("the fonts of the titles", () => {
  const titles = (page: Page) => page.evaluate(() => performance.getEntriesByType("resource").filter(({ name }) => name.includes("titles")).length);
  test("load on a Chinese page, and on no other", async ({ page }) => {
    for (const path of ["/", "/library/", "/nowhere/"]) {
      await open(page, path);
      await page.evaluate(() => document.fonts.ready);
      expect(await titles(page)).toBe(0);
    }
    await open(page, "/zh/");
    await expect.poll(() => titles(page)).toBe(2);
  });
  for (const width of [390, 1024, 1440])
    test(`move nothing up or down as they arrive, at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
      const heights = () => page.locator("main :is(h1, h2, h3, .section-title)").evaluateAll((all) => all.map((one) => `${one.textContent}: ${Math.round(one.getBoundingClientRect().height)}`));
      await page.route("**/*titles*.woff2", (route) => route.abort());
      await open(page, "/zh/");
      const before = await heights();
      await page.unroute("**/*titles*.woff2");
      await page.reload();
      await page.locator("html[data-started]").waitFor();
      await expect.poll(() => page.evaluate(() => [...document.fonts].filter(({ family, status }) => /Titles/.test(family) && status === "loaded").length)).toBe(2);
      expect(await heights()).toEqual(before);
    });
});
