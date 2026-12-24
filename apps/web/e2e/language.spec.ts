import { writeFile } from "node:fs/promises";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { testText } from "../../../packages/words/src/test-language";
import { ask, choose, freshLine, openAndBuild, ready } from "./helpers";
import { conveyor, makeConveyor } from "./motion-page";
import { changeSettings, freshUsage, readSettings, usageFile, usageLine } from "./provider";

// The helper of the tests offers the languages that aren't finished too (`firstHelperEnv`).
const TEST_LANGUAGE = "[Tëšt låñgüågé]";

test.afterEach(({ baseURL }) => ask(baseURL!, "settings", { language: "auto" }));

const html = (page: Page) => page.locator("html");
const title = (page: Page) => page.getByRole("heading", { level: 1 });
/** The language choice, in a language where its label is `label`. */
const choice = (page: Page, label: string) => page.getByRole("button", { name: `${label}: ` });

async function pick(page: Page, label: string, language: string) {
  await choice(page, label).click();
  await page.getByRole("menuitemradio", { name: language, exact: true }).click();
}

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

test.describe("on a computer in a language Kinemate doesn't speak", () => {
  test.use({ locale: "de-DE" });

  test("Kinemate opens in English", { tag: ["@settings"] }, async ({ page }) => {
    await page.goto("/settings/appearance");
    await expect(html(page)).toHaveAttribute("lang", "en");
    await expect(title(page)).toHaveText("Appearance");
    await expect(choice(page, "Language")).toHaveText("Same as this computer");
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

test("the helper's messages come in the language of the app, and follow a new one", { tag: ["@settings"] }, async ({ page }) => {
  const refusal = async () => (await (await page.request.get("/api/workspaces/none/modules/none/revisions")).json()).error.message;
  await page.goto("/settings/appearance");
  expect(await refusal()).toBe("This workspace is not on your recent list. Open its folder again to see it.");
  await pick(page, "Language", TEST_LANGUAGE);
  await expect(html(page)).toHaveAttribute("lang", "en-XA");
  expect(await refusal()).toMatch(/^\[Thîš wörkšpåçé .+\]$/);
});

test.describe("in the test language, no text is missed or cut off", () => {
  const line = freshLine("language");
  freshUsage();
  test.beforeEach(async () => {
    // Only this workspace is on Home and in the sidebar, so no names of other tests' workspaces are.
    const { recentWorkspaces } = await readSettings();
    await changeSettings({ language: "en-XA", recentWorkspaces: recentWorkspaces.filter(({ id }: { id: string }) => id === line.workspace.id), recentModules: [], pinned: [] });
  });

  /** An English text as it shows in the test language. Its blanks are filled in already. */
  const inTest = (english: string) => testText(english);
  const button = (place: Page | Locator, english: string) => place.getByRole("button", { name: inTest(english), exact: true });

  /**
   * What is wrong with the texts inside `box`. A text from packages/words has accents or a bracket there,
   * so a word with neither was never moved into it, unless it is the same in every language: a name, a key, a
   * unit, a date, a file or a folder. A text with no room for its end has none for a longer language.
   * `names` are the names that stand in this box.
   */
  const textProblems = (box: Locator, names: string[] = []) =>
    box.evaluate((element, names) => {
      const [missing, cut] = [new Set<string>(), new Set<string>()];
      const same = /\b(?:Kinemate|STEP|Ctrl|Esc|Enter|[kM]B|mm|[AP]M|Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g;
      const missed = (text: string) => {
        if (/[^\p{ASCII}·×…–—‘’“”⌘⌃⌥⇧]|[[\]]/u.test(text)) return false;
        const words = names.reduce((left, name) => left.replaceAll(name, " "), text);
        return /[a-z]{2}/i.test(words.replace(/\S*(?:[\d/\\]|\.\w)\S*/g, " ").replace(same, " "));
      };
      for (const labelled of [element, ...element.querySelectorAll("*")]) {
        for (const name of ["aria-label", "title", "placeholder", "alt"]) {
          const text = labelled.getAttribute(name)?.trim();
          if (text && missed(text)) missing.add(`${name}: ${text}`);
        }
      }
      const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const node = texts.currentNode;
        const parent = node.parentElement!;
        const text = node.textContent!.trim();
        if (!text || parent.closest("script, style, noscript") || !parent.checkVisibility()) continue;
        if (missed(text)) missing.add(text);
        // A name, a folder or a date may be cut off: its whole text shows when you point at it.
        if (!/^\[[^/\\]*\]$/.test(text)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const { right } = range.getBoundingClientRect();
        for (let around: Element | null = parent; around; around = around === element ? null : around.parentElement) {
          if (!["hidden", "clip"].includes(getComputedStyle(around).overflowX)) continue;
          // Words for a screen reader only stand in a box of 1 pixel on purpose.
          if (around.clientWidth <= 1) break;
          if (right > around.getBoundingClientRect().right + 1) cut.add(text);
        }
      }
      return { missing: [...missing], cut: [...cut] };
    }, names);
  /** Checks all that shows, or only `box`, and says where a problem is. */
  const check = async (page: Page, where: string, names?: string[], box = page.locator("body")) => {
    await expect(html(page)).toHaveAttribute("lang", "en-XA");
    // What a page asks the helper for after it loads has its texts too.
    await page.waitForLoadState("networkidle");
    // All places are looked at, also after one with a problem.
    expect.soft(await textProblems(box, names), where).toEqual({ missing: [], cut: [] });
  };
  /** Opens a dialog or a menu with `open`, checks it, and closes it again. */
  const checkOpened = async (page: Page, where: string, role: "dialog" | "menu", open: () => Promise<void>, names?: string[]) => {
    await open();
    const box = page.getByRole(role);
    await expect(box).toBeVisible();
    await check(page, where, names, box);
    await page.keyboard.press("Escape");
    await expect(box).toHaveCount(0);
  };

  /** What stands in the sidebar, on every page. */
  const SIDEBAR = ["Line", "Engineer A"];

  test("on Home, in its windows and in the settings", { tag: ["@home", "@settings"] }, async ({ page }) => {
    await page.goto("/");
    await check(page, "Home", SIDEBAR);
    await checkOpened(page, "New workspace", "dialog", () => button(page, "New workspace").first().click());
    await checkOpened(page, "Your menu", "menu", () => button(page, "Your profile and settings").click(), SIDEBAR);
    await checkOpened(page, "The shortcuts", "dialog", () => page.keyboard.press("?"));

    await writeFile(usageFile, `${JSON.stringify(usageLine(new Date().toISOString(), 0.31))}\n`);
    const pages: Record<string, string[]> = {
      profile: [],
      ai: ["Claude Code", "Codex", "Antigravity", "Gemini CLI", "OpenCode", "sk-ant-", "Opus"],
      voice: ["Parakeet", "TDT", "Unified EN", "Whisper", "Tiny", "Large", "Turbo", "SenseVoice", "Nemotron"],
      usage: ["Infeed", "Claude Code", "Opus"],
      workspaces: [],
      appearance: ["English"],
      about: ["Apache"],
    };
    for (const [name, names] of Object.entries(pages)) {
      await page.goto(`/settings/${name}`);
      await expect(title(page)).toBeVisible();
      await check(page, `Settings › ${name}`, [...SIDEBAR, ...names]);
    }
  });

  test("on the pages of a workspace and a module, and in the Share window", { tag: ["@home", "@model", "@versions", "@sharing"] }, async ({ page, baseURL }) => {
    // The real worker processes the conveyor first.
    test.setTimeout(120_000);
    makeConveyor();
    // The tests' own steps find the buttons by their English names.
    await ask(baseURL!, "settings", { language: "en" });
    await openAndBuild(page, line.workspace.id);
    await choose(page, conveyor);
    await expect(ready(page)).toBeVisible({ timeout: 60_000 });
    await page.getByRole("region", { name: "Versions" }).getByRole("button", { name: "Save version" }).click();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Saved as v001")).toBeVisible();
    await ask(baseURL!, "settings", { language: "en-XA" });

    const names = [...SIDEBAR, "Infeed", "test-conveyor", "Kinemate test machines, Y up like Autodesk Inventor"];
    const infeed = `/workspaces/${line.workspace.id}/modules/infeed`;
    await page.goto(`/workspaces/${line.workspace.id}`);
    await check(page, "The workspace", names);
    await checkOpened(page, "Add module", "dialog", () => button(page, "Add module").first().click(), names);
    await page.getByRole("radio", { name: inTest("List"), exact: true }).click();
    await check(page, "The workspace as a list", names);

    await page.goto(infeed);
    await expect(button(page, "Save version")).toBeVisible();
    await check(page, "The Overview", names);
    await page.goto(`${infeed}/versions`);
    await expect(page.getByText("v001").first()).toBeVisible();
    await check(page, "Versions", names);

    // The page under the Share window has not moved yet, so only the window counts. Its three kinds of file stand
    // side by side in a narrow place: they fit in Chinese, but not in words 40% longer than English.
    await page.goto(`${infeed}/model`);
    await expect(async () => {
      await button(page, "Share").click({ timeout: 5_000 });
      await expect(page.getByRole("dialog")).toBeVisible({ timeout: 2_000 });
    }).toPass();
    expect((await textProblems(page.getByRole("dialog"), names)).missing).toEqual([]);
  });

  test("on the first start", { tag: ["@welcome"] }, async ({ page }) => {
    await changeSettings({ welcomed: false, provider: null });
    try {
      await page.goto("/welcome");
      await expect(button(page, "Skip")).toBeVisible();
      await check(page, "The first step", ["Engineer A"]);
      await button(page, "Skip").click();
      // The first step's title goes while the second one's comes.
      await expect(title(page)).toHaveCount(1);
      await check(page, "The second step", ["Claude Code", "Codex", "Antigravity", "Gemini CLI", "OpenCode"]);
    } finally {
      await changeSettings({ welcomed: true });
    }
  });
});
