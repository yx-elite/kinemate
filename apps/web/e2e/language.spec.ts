import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { testText } from "../../../packages/words/src/test-language";
import { testWorkspaces } from "../playwright.config";
import { fakeApp, inDesktopApp } from "./desktop-app";
import { ask, choose, freshLine, modelUrl, openAndBuild, ready } from "./helpers";
import { conveyor, conveyorTruth, makeConveyor } from "./machines";
import { openMotion, proposal, script, type Step, stopLeftRun } from "./motion-page";
import { changeSettings, fakeSays, freshUsage, readSettings, usageFile, usageLine } from "./provider";

// The helper of the tests offers the languages that aren't finished too (`firstHelperEnv`).
const TEST_LANGUAGE = "[Tëšt låñgüågé]";

test.afterEach(({ baseURL }) => ask(baseURL!, "settings", { language: "auto" }));

const html = (page: Page) => page.locator("html");
const title = (page: Page) => page.getByRole("heading", { level: 1 });
/** The language choice, in a language where its label is `label`. */
const choice = (page: Page, label: string) => page.getByRole("button", { name: new RegExp(`^${label}[:：]`) });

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

  test("Enter ends a Chinese word that is still being typed, and does nothing else", { tag: ["@settings"] }, async ({ page }) => {
    await page.goto("/settings/about");
    await page.keyboard.press("ControlOrMeta+k");
    const field = page.getByRole("combobox");
    await expect(field).toBeFocused();
    const keyboard = await page.context().newCDPSession(page);
    // Letters of a word the input method is still putting together. They find a page already, and Enter must not open it.
    await keyboard.send("Input.imeSetComposition", { text: "ai", selectionStart: 2, selectionEnd: 2 });
    await expect(field).toHaveValue("ai");
    await expect(page.getByRole("option").first()).toHaveText(/AI/);
    await page.keyboard.press("Enter");
    // Another page would open only a moment later, so a check at once would pass either way.
    await page.waitForTimeout(500);
    await expect(field).toBeVisible();
    await expect(page).toHaveURL(/\/settings\/about$/);

    await keyboard.send("Input.imeSetComposition", { text: "", selectionStart: 0, selectionEnd: 0 });
    await keyboard.send("Input.insertText", { text: "语言" });
    await expect(page.getByRole("option")).toHaveText(/界面/);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/settings\/appearance$/);
  });

  test("Chinese is written in the computer's own font for it", { tag: ["@settings"] }, async ({ page }) => {
    await page.goto("/settings/appearance");
    const devTools = await page.context().newCDPSession(page);
    await devTools.send("DOM.enable");
    await devTools.send("CSS.enable");
    const { root } = await devTools.send("DOM.getDocument");
    const { nodeId } = await devTools.send("DOM.querySelector", { nodeId: root.nodeId, selector: "h1" });
    const { fonts } = await devTools.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts.map(({ familyName }) => familyName).join()).toMatch(/^(\.?PingFang|苹方|蘋方|Microsoft YaHei|微软雅黑)[^,]*$/);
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

test("the desktop app hears which language its page shows, so its menu is in it too", { tag: ["@settings", "@desktop"] }, async ({ page }) => {
  await inDesktopApp(page);
  await page.goto("/settings/appearance");
  const app = await fakeApp(page);
  await expect.poll(() => app.evaluate(({ languages }) => languages.at(-1))).toBe("en-US");
  await pick(page, "Language", "简体中文");
  await expect.poll(() => app.evaluate(({ languages }) => languages.at(-1))).toBe("zh-CN");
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
  // A folder for each test: the helper knows a module's chats by its folder.
  test.beforeEach(({}, testInfo) => void (line.parent = path.join(testWorkspaces, `language-${testInfo.testId.slice(-8)}`)));
  const line = freshLine("language");
  freshUsage();
  test.beforeEach(async () => {
    // Only this workspace is on Home and in the sidebar, so no names of other tests' workspaces are.
    const { recentWorkspaces } = await readSettings();
    await changeSettings({ language: "en-XA", recentWorkspaces: recentWorkspaces.filter(({ id }: { id: string }) => id === line.workspace.id), recentModules: [], pinned: [] });
  });

  /** An English text as it shows in the test language. Of its blanks it may have only `{{agent}}`. */
  const inTest = (english: string) => testText(english).replaceAll("{{agent}}", "Kinora");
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
      const same = /\b(?:Kinemate|Kinora|STEP|Ctrl|Alt|Shift|Esc|Enter|[kM]B|mm|[AP]M|Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g;
      const missed = (text: string) => {
        if (/[^\p{ASCII}·×…–—‘’“”⌘⌃⌥⇧]|[[\]]/u.test(text)) return false;
        const words = names.reduce((left, name) => left.replaceAll(name, " "), text);
        return /[a-z]{2}/i.test(words.replace(/\S*(?:[\d/\\]|\.\w)\S*/g, " ").replace(same, " "));
      };
      for (const labelled of [element, ...element.querySelectorAll("*")]) {
        for (const name of ["aria-label", "title", "data-says", "data-tip", "placeholder", "alt"]) {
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
        // A path that is drawn in pieces, to be cut in its middle, is still a folder: the whole stands in its `data-says`.
        const says = parent.closest("[data-says]")?.getAttribute("data-says") ?? "";
        if (missed(text) && !(/[/\\]/.test(says) && says.includes(text))) missing.add(text);
        // A name, a folder or a date may be cut off, and so may all whose whole text shows when you point at it.
        if (!/^\[[^/\\]*\]$/.test(text) || ["data-says", "data-tip"].map((name) => parent.closest(`[${name}]`)?.getAttribute(name)).some((whole) => whole?.includes(text))) continue;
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
  const eachPlace = expect.configure({ soft: true, timeout: 2_000 });
  /** Checks all that shows, or only `box`, and says where a problem is. */
  const check = async (page: Page, where: string, names?: string[], box = page.locator("body")) => {
    await expect(html(page)).toHaveAttribute("lang", "en-XA");
    // What a page asks the helper for after it loads has its texts too. A page with a 3D view never stops asking.
    if ((await page.locator("html[data-stage]").count()) === 0) await page.waitForLoadState("networkidle");
    // All places are looked at, also after one with a problem. What still opens or glides has a moment to get its room.
    await eachPlace.poll(() => textProblems(box, names), where).toEqual({ missing: [], cut: [] });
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
    await check(page, "The workspaces", SIDEBAR);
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

  /** A module with the test conveyor in it, processed by the real worker. In English: the tests' own steps find the buttons by their English names. */
  async function importConveyor(page: Page, helper: string) {
    test.setTimeout(120_000);
    makeConveyor();
    await ask(helper, "settings", { language: "en" });
    await openAndBuild(page, line.workspace.id);
    await choose(page, conveyor);
    await expect(ready(page)).toBeVisible({ timeout: 60_000 });
  }

  test("on the pages of a workspace and a module, and in the Share window", { tag: ["@home", "@model", "@versions", "@sharing"] }, async ({ page, baseURL }) => {
    await importConveyor(page, baseURL!);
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

    // The three kinds of file in the Share window stand side by side in a narrow place: they fit in Chinese, but not
    // in words 40% longer than English. So there a text may be cut off, but not missed.
    await page.goto(`${infeed}/model`);
    await expect(async () => {
      await button(page, "Share").click({ timeout: 5_000 });
      await expect(page.getByRole("dialog")).toBeVisible({ timeout: 2_000 });
    }).toPass();
    expect((await textProblems(page.getByRole("dialog"), names)).missing).toEqual([]);
    // The customer's page in it is in the language of the app, too.
    const shared = page.getByRole("dialog").frameLocator("iframe");
    await expect(shared.getByRole("toolbar")).toBeVisible({ timeout: 30_000 });
    expect(await textProblems(shared.locator("html"), names)).toEqual({ missing: [], cut: [] });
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

  /** What the test conveyor's parts are called. */
  const PARTS = ["Test Conveyor", "Frame (SUB)", "Belt Module (SUB)", "Stopper Unit (SUB)", "Pop-up Unit (SUB)", "Proximity Sensor", "Pallet (SUB)", "Cable Tray", "Connector Block; 44-pin", "Side Rail", "Leg", "Levelling Foot", "Pulley Shaft", "Infeed"];
  const radio = (place: Page | Locator, english: string) => place.getByRole("radio", { name: inTest(english), exact: true });
  /** The 3D view, which has no name in English here. */
  const view = (page: Page) => page.locator('[role="img"][data-state="ready"]').first();

  test("on the Model and Look pages, and in what opens on them", { tag: ["@model", "@look"] }, async ({ page, baseURL }) => {
    await importConveyor(page, baseURL!);
    await ask(baseURL!, "settings", { language: "en-XA" });

    const names = [...SIDEBAR, ...PARTS];
    const model = modelUrl(line.workspace.id);
    await page.goto(model);
    await expect(view(page)).toBeVisible();
    await check(page, "Model", names);
    const tree = page.getByRole("region", { name: inTest("Parts tree"), exact: true });
    const row = tree.getByRole("listitem").nth(2);
    await row.getByRole("button").first().click();
    await check(page, "Model, with a part chosen", names);
    await checkOpened(page, "A part's menu", "menu", () => row.click({ button: "right" }), names);
    await button(tree, "Search parts").click();
    await check(page, "Model, with the parts' search", names);
    for (const card of ["Display", "Views", "Placement"]) await checkOpened(page, `The card ${card}`, "dialog", () => button(page, card).click(), names);
    await button(page, "Section").click();
    await check(page, "Model, while you pick a face to cut along", names);

    await page.goto(`${model}?view=look`);
    await expect(view(page)).toBeVisible();
    for (const tab of ["Scene", "Materials", "Quality"]) {
      await radio(page, tab).click();
      await check(page, `Look › ${tab}`, names);
    }
    await button(page, "Advanced").click();
    await check(page, "Look › Quality, with its advanced settings", names);
    await radio(page, "Scene").click();
    await radio(page, "Factory").click();
    await button(page, "Factory settings").click();
    await check(page, "Look › Factory settings", names);
  });

  /** What the names on the Motion page are here, and what Kinora says in English. */
  const MOVES = ["Top belt", "Stopper 1", "Pop-up", "Pallet 1", "Station 3", "Way out", "It sets the pallet down", "The pallet goes on", "It stops the pallet", "The pallet leaves", "Its pulleys turn", "A rod in a cylinder", "It lifts the pallet", "It rides the belt", "Claude Max", "Opus"];

  /** A motion with one of each: a belt, a stopper, a pop-up that lifts, a pallet that is carried, and a step for each of them. */
  async function wholeMotion() {
    makeConveyor();
    const [found, truth] = await Promise.all([proposal(), readFile(conveyorTruth, "utf8").then((text) => JSON.parse(text))]);
    const inMachine = (parts: string[]) => parts.map((part) => `${truth.name}/${part}`);
    const lift = truth.motions.find((motion: { group: string }) => motion.group === "popup");
    const pallet = truth.groups.pallet.filter((part: string) => part.startsWith(`${truth.pallets[0].path}/`));
    return {
      ...found,
      groups: [
        ...found.groups,
        { id: "popup", name: "Pop-up", parts: inMachine(truth.groups.popup), evidence: "It lifts the pallet.", sure: "high", kind: "slide", axis: [0, 1, 0], travel: lift.stroke, modelledAt: lift.modelledAt, carries: { from: lift.freeTravel } },
        { id: "pallet-1", name: "Pallet 1", parts: inMachine(pallet), evidence: "It rides the belt.", sure: "low", kind: "carried", on: "top" },
      ],
      stations: [{ name: "Station 3", at: [0, 900, 0] }, { name: "Way out", at: [-1200, 900, 0] }],
      cycle: [
        { id: "lower", do: "move", group: "popup", to: 0, start: { first: true }, time: 6, why: "It sets the pallet down." },
        { id: "run", do: "run", belt: "top", to: "Way out", start: { after: "lower" }, time: 10, why: "The pallet goes on." },
        { id: "stop", do: "move", group: "stop1", to: 25, start: { with: "run", wait: 0.5 }, time: 4, why: "It stops the pallet." },
        { id: "gone", do: "pass", thing: "pallet-1", to: "away", start: { after: "run" }, time: 1, why: "The pallet leaves." },
      ],
    };
  }

  test.afterEach(async ({ page, baseURL }) => {
    // A run a failed test left going would go on beside the next test.
    await stopLeftRun(page, baseURL!, line.workspace.id).catch(() => undefined);
    await changeSettings({ provider: null, askBeforeChange: undefined });
  });

  const dockOf = (page: Page) => page.getByRole("region", { name: inTest("Timeline"), exact: true });
  const chatOf = (page: Page) => page.getByRole("region", { name: inTest("Chat"), exact: true });
  /** Opens the Motion page in the test language, with a stand-in Kinora that plays `steps` in its next run. */
  async function motionPage(page: Page, helper: string, steps: Step[]) {
    await fakeSays("ok");
    await changeSettings({ provider: { kind: "claude-code" }, language: "en", askBeforeChange: true });
    await script(steps);
    await openMotion(page, line.workspace.id);
    test.setTimeout(180_000);
    await ask(helper, "settings", { language: "en-XA" });
    // The timeline's bar is full at 1280 px in English already.
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.reload();
    await expect(view(page)).toBeVisible();
  }
  /** Sends `words` to Kinora from the bar that shows. */
  async function send(page: Page, words: string) {
    await page.getByRole("textbox", { name: inTest("Message {{agent}}") }).fill(words);
    await button(page, "Send").click();
  }

  test("on the Motion page, with its timeline, its cards and the tour", { tag: ["@motion"] }, async ({ page, baseURL }) => {
    await motionPage(page, baseURL!, [{ call: "submit_proposal", args: { proposal: await wholeMotion() } }]);
    const names = [...SIDEBAR, ...PARTS, ...MOVES];
    await check(page, "Motion, before anything moves", names);
    await send(page, "/find");
    const dock = dockOf(page);
    await expect(button(dock, "Accept all")).toBeVisible({ timeout: 30_000 });
    await check(page, "Motion, with a draft", names);
    await button(dock, "Accept all").click();
    await expect(button(dock, "Accept all")).toBeHidden();

    const bars = dock.getByRole("group", { name: inTest("Steps on the timeline") }).locator(".bar");
    for (let at = 0; at < 4; at++) {
      await bars.nth(at).click();
      await check(page, `Motion, with step ${at + 1} open`, names);
    }
    await checkOpened(page, "A step's menu", "menu", () => bars.first().click({ button: "right" }), names);
    await checkOpened(page, "A row's menu", "menu", () => dock.getByRole("list", { name: inTest("Rows") }).getByText("Stopper 1").click({ button: "right" }), names);
    await page.getByRole("region", { name: inTest("Parts tree"), exact: true }).getByText("Cable Tray").click({ button: "right" });
    await check(page, "A part's menu on Motion", names, page.getByRole("menu"));
    await page.getByRole("menuitem", { name: inTest("Add motion") }).click();
    await check(page, "Motion, while you make a move", names);
    await button(page, "Cancel").last().click();
    await checkOpened(page, "The cycle's target", "dialog", () => dock.getByRole("button", { name: inTest("Cycle time") }).click(), names);
    await checkOpened(page, "The tours' menu", "menu", () => dock.getByRole("button", { name: inTest("Tours") }).click(), names);
    await radio(dock, "Steps").click();
    await check(page, "Motion, as a list of steps", names);
    await radio(dock, "Timeline").click();

    await dock.getByRole("group", { name: inTest("Shots on the timeline") }).getByRole("button").nth(1).click();
    await check(page, "Motion, with a shot open", names);
    await page.getByRole("button", { name: inTest("More") }).click();
    await check(page, "Motion, with all of a shot's settings", names);
    await radio(dock, "Camera view").click();
    await check(page, "Motion, in the camera's view", names);
    await button(page, "Walk").click();
    await check(page, "Motion, with a shot that walks", names);
    await checkOpened(page, "A new shot", "dialog", () => button(dock, "Add shot here").click(), names);
    await page.keyboard.press("s");
    await check(page, "The tour as it plays", names);
    await page.keyboard.press("Escape");
  });

  test("in the chat with Kinora", { tag: ["@chat"] }, async ({ page, baseURL }) => {
    const QUESTIONS = ["How fast do the belts run?", "Which stations stop a pallet?", "Bash", "First the stopper.", "Station"];
    await motionPage(page, baseURL!, [
      { say: "First the stopper." },
      { permission: "Bash" },
      { call: "ask_engineer", args: { question: "How fast do the belts run?", options: ["200 mm/s", "100 mm/s"], recommended: ["200 mm/s"], more: [{ question: "Which stations stop a pallet?", options: ["Station 1", "Station 2"], several: true }] } },
      { call: "submit_proposal", args: { proposal: await wholeMotion() } },
    ]);
    const names = [...SIDEBAR, ...PARTS, ...MOVES, ...QUESTIONS];
    const box = page.getByRole("textbox", { name: inTest("Message {{agent}}") });
    for (const typed of ["/", "@"]) {
      await box.fill(typed);
      await check(page, `The list after ${typed}`, names);
    }
    await box.fill("");
    await button(page, "Open chat").first().click();
    const chat = chatOf(page);
    await check(page, "The chat, before the first message", names);
    await button(chat, "Detect motion").click();
    await expect(button(chat, "Allow")).toBeVisible({ timeout: 30_000 });
    await check(page, "The chat, while Kinora asks to use a tool", names);
    await button(chat, "Allow").click();
    await chat.getByRole("button", { name: "200 mm/s" }).click();
    // The second question may come a moment after the first.
    await expect(chat.getByText("Which stations stop a pallet?")).toBeVisible();
    await check(page, "The chat, with a set of questions", names);
    await button(chat, "Skip").click();
    await button(chat, "Send answers").click();
    await expect(button(dockOf(page), "Accept all")).toBeVisible({ timeout: 30_000 });
    await check(page, "The chat, once Kinora is done", names);
    await button(dockOf(page), "Accept all").click();

    // An approved step is asked about first, then its change waits for you.
    await dockOf(page).getByRole("checkbox", { name: /Stopper 1/ }).click();
    const faster = { step: "stop", time: 2, why: "The pallet is light." };
    await script([
      { call: "ask_to_change_approved", args: { step: "stop", change: { time: 2 }, why: "The pallet is light." } },
      { call: "change_steps", args: { changes: [{ ...faster, step: "lower" }] } },
    ]);
    await send(page, "Make it faster.");
    // What Claude Code itself says of its models.
    const MODELS = ["Fable", "Sonnet", "Haiku", "For complex work and everyday tasks", "For your toughest challenges", "Most efficient for simpler tasks", "Fastest for quick answers"];
    const said = [...names, "Make it faster", "The pallet is light", "the pallet is light"];
    await expect(button(chat, "Allow")).toBeVisible({ timeout: 30_000 });
    await check(page, "The chat, while Kinora asks about an approved step", said);
    await button(chat, "Deny").click();
    await expect(button(chat, "Accept")).toBeVisible({ timeout: 30_000 });
    await check(page, "The chat, while a change waits", said);
    await button(chat, "Accept").click();
    await checkOpened(page, "The model's menu", "dialog", () => chat.getByRole("button", { name: /Opus/ }).click(), [...said, ...MODELS]);
    await checkOpened(page, "The menu of the tool use", "menu", () => chat.getByRole("button", { name: /Tööl üšé/ }).click(), said);
    await button(chat, "Past chats").click();
    await check(page, "The past chats", said);
    await checkOpened(page, "Clear history", "dialog", () => button(chat, "Clear history").click(), said);
  });
});
