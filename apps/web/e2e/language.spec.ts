import { expect, type Locator, type Page, test } from "@playwright/test";
import { ask } from "./helpers";
import { readSettings } from "./provider";

// The helper of the tests offers the languages that aren't finished too (`firstHelperEnv`).
const TEST_LANGUAGE = "[Tëšt låñgüågé]";
/** Each language goes by its own name, in every language. */
const OWN_NAMES = ["English", "简体中文", TEST_LANGUAGE];

test.afterEach(({ baseURL }) => ask(baseURL!, "settings", { language: "auto" }));

const html = (page: Page) => page.locator("html");
const title = (page: Page) => page.getByRole("heading", { level: 1 });
/** The language choice, in a language where its label is `label`. */
const choice = (page: Page, label: string) => page.getByRole("button", { name: `${label}: ` });

async function pick(page: Page, label: string, language: string) {
  await choice(page, label).click();
  await page.getByRole("menuitemradio", { name: language, exact: true }).click();
}

/**
 * What is wrong with the texts inside `box` in the test language. Every text there has accents and
 * stands in brackets, so one that doesn't was never moved into packages/words. One that is cut off has
 * no room for a longer language.
 */
const textProblems = (box: Locator) =>
  box.evaluate((element, ownNames) => {
    const problems: string[] = [];
    const missed = (text: string) => /\p{L}/u.test(text) && !/^\[.*\]$/.test(text) && !ownNames.includes(text);
    for (const labelled of [element, ...element.querySelectorAll("*")]) {
      for (const name of ["aria-label", "title", "placeholder", "alt"]) {
        const text = labelled.getAttribute(name)?.trim();
        if (text && missed(text)) problems.push(`${name} not translated: ${text}`);
      }
    }
    const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const node = texts.currentNode;
      const text = node.textContent!.trim();
      if (!text || !node.parentElement!.checkVisibility()) continue;
      if (missed(text)) problems.push(`not translated: ${text}`);
      const range = document.createRange();
      range.selectNodeContents(node);
      const { right } = range.getBoundingClientRect();
      for (let around: Element | null = node.parentElement; around; around = around === element ? null : around.parentElement) {
        const cuts = ["hidden", "clip"].includes(getComputedStyle(around).overflowX);
        // Words for a screen reader only stand in a box of 1 pixel on purpose.
        if (cuts && around.clientWidth > 1 && right > around.getBoundingClientRect().right + 1) problems.push(`cut off: ${text}`);
      }
    }
    return problems;
  }, OWN_NAMES);

test.describe("on a computer in Chinese", () => {
  test.use({ locale: "zh-CN" });

  test("Kinemate opens in Chinese, switches to English with no reload, and stays so", { tag: ["@settings"] }, async ({ page }) => {
    let loads = 0;
    page.on("load", () => loads++);
    await page.goto("/settings/appearance");
    await expect(html(page)).toHaveAttribute("lang", "zh-CN");
    await expect(title(page)).toHaveText("界面");
    await expect(choice(page, "语言")).toHaveText("跟随这台电脑");

    await pick(page, "语言", "English");
    await expect(title(page)).toHaveText("Appearance");
    await expect(html(page)).toHaveAttribute("lang", "en");
    // The page was drawn anew, and the keyboard is still where it was.
    await expect(choice(page, "Language")).toBeFocused();
    expect(loads).toBe(1);
    expect((await readSettings()).language).toBe("en");

    await page.reload();
    await expect(title(page)).toHaveText("Appearance");
    await expect(choice(page, "Language")).toHaveText("English");

    await pick(page, "Language", "Same as this computer");
    await expect(title(page)).toHaveText("界面");
  });
});

test("a choice that changes nothing on screen, or isn't saved, keeps the keyboard where it was", { tag: ["@settings"] }, async ({ page }) => {
  await page.goto("/settings/appearance");
  await pick(page, "Language", "English");
  await expect(choice(page, "Language")).toHaveText("English");
  await expect(choice(page, "Language")).toBeFocused();

  await page.route("**/api/settings", (route) => route.abort());
  await pick(page, "Language", "简体中文");
  await expect(page.getByText("The language was not saved.")).toBeVisible();
  await expect(choice(page, "Language")).toHaveText("English");
  await expect(choice(page, "Language")).toBeFocused();
});

test("another open window follows the new language at its next page", { tag: ["@settings"] }, async ({ page, context }) => {
  await page.goto("/settings/appearance");
  const other = await context.newPage();
  await other.goto("/settings/about");

  await pick(page, "Language", "简体中文");
  await expect(title(page)).toHaveText("界面");
  await expect(title(other)).toHaveText("About");

  await other.locator('a[href="/settings/appearance"]').first().click();
  await expect(title(other)).toHaveText("界面");
  await expect(html(other)).toHaveAttribute("lang", "zh-CN");
});

test("in the test language, no text of a finished page is missed or cut off", { tag: ["@settings"] }, async ({ page }) => {
  await page.goto("/settings/appearance");
  await pick(page, "Language", TEST_LANGUAGE);
  await expect(html(page)).toHaveAttribute("lang", "en-XA");
  // Only the page's own column and the rows of its panel: the texts of the frame around them have not moved yet.
  expect(await textProblems(page.locator("main > div").filter({ has: title(page) }))).toEqual([]);
  expect(await textProblems(page.getByLabel("Side panel").locator("> *").first())).toEqual([]);

  await page.getByRole("button", { name: TEST_LANGUAGE }).click();
  expect(await textProblems(page.getByRole("menu"))).toEqual([]);
});

test("the helper's messages come in the language of the app, and follow a new one", { tag: ["@settings"] }, async ({ page }) => {
  const refusal = async () => (await (await page.request.get("/api/workspaces/none/modules/none/revisions")).json()).error.message;
  await page.goto("/settings/appearance");
  expect(await refusal()).toBe("This workspace is not on your recent list. Open its folder again to see it.");
  await pick(page, "Language", TEST_LANGUAGE);
  await expect(html(page)).toHaveAttribute("lang", "en-XA");
  expect(await refusal()).toMatch(/^\[Thîš wörkšpåçé .+\]$/);
});
