import { expect, type Page, test } from "@playwright/test";
import { ask } from "./helpers";
import { deleteSecret, readSecret, saveSecret } from "@kinemate/ai";
import { changeSettings, fakeFinishesSignIn, fakeSays, freshAi, readSettings, savedTestKey, ticksPassed } from "./provider";

freshAi();

const KEY = "sk-ant-api03-settings-test-secret-part";

const passedTicks = (page: Page) => page.getByRole("list", { name: "Checks" }).locator('[data-state="passed"]');

/** Saves a working key through the helper, the way the screens do: its ticks, then the way they proved. */
async function saveKey(baseURL: string) {
  for (const step of ["installed", "key-works", "key-saved"]) {
    expect((await ask(baseURL, "provider/check", { mode: "api-key", step, apiKey: KEY })).ok).toBe(true);
  }
  await ask(baseURL, "provider", { kind: "api-key" });
}

/** Test again in Claude Code mode: its three ticks pass, then fold into one line that says how the test question went, which opens them again. */
async function testAgainFolds(page: Page) {
  await changeSettings({ provider: { kind: "claude-code" } });
  await page.goto("/settings/ai");
  await expect(page.getByRole("main").getByText("Claude Code 2.1.337 · ready")).toBeVisible();
  await page.getByRole("button", { name: "Test again" }).click();
  await expect(passedTicks(page)).toHaveCount(3);
  await expect(ticksPassed(page)).toHaveText(/^3 checks passed · Answered in \d+\.\d s · US \$0\.0001$/);
  await expect(page.getByRole("list", { name: "Checks" })).toHaveCount(0);
  await ticksPassed(page).click();
  await expect(passedTicks(page)).toHaveCount(3);
  await expect(ticksPassed(page)).toHaveCount(0);
}

test("Settings shows the AI status, and Test again runs the three ticks, which fold into one line once they pass", { tag: ["@settings"] }, async ({ page }) => {
  await testAgainFolds(page);
});

test("with less motion asked for, the ticks still fold into one line once they pass, and open again", { tag: ["@settings"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await testAgainFolds(page);
});

/** Opens Settings in Claude Code mode, then Test again finds you signed out. */
async function signedOutInSettings(page: Page) {
  await changeSettings({ provider: { kind: "claude-code" } });
  await page.goto("/settings/ai");
  // Test again shows on an AI that is ready, so wait until the page has read it.
  await expect(page.getByRole("main").getByText("Claude Code 2.1.337 · ready")).toBeVisible();
  await fakeSays("signed-out");
  await page.getByRole("button", { name: "Test again" }).click();
}

/** Clicks Sign in, then finishes in the fake browser, and waits until the AI is ready again. */
async function signInFromSettings(page: Page) {
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Sign in" }).click();
  await expect(main.getByRole("status")).toHaveText("Finish signing in in your browser.");
  await fakeFinishesSignIn();
  await expect(ticksPassed(page)).toBeVisible();
  await expect(main.getByText("Claude Code 2.1.337 · ready")).toBeVisible();
}

test("Test again shows a new problem everywhere, with its fix, and its ticks never fold", { tag: ["@settings"] }, async ({ page }) => {
  await signedOutInSettings(page);
  await expect(page.getByRole("main").locator('[data-state="failed"]')).toContainText("claude auth login");
  // Longer than passed ticks wait before they fold: a failed tick stays open with its fix.
  await page.waitForTimeout(1500);
  await expect(page.getByRole("main").locator('[data-state="failed"]')).toBeVisible();
  await expect(ticksPassed(page)).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "AI: Claude Code · needs attention" })).toBeVisible();
});

test("Settings signs you in with one click after Test again finds you signed out", { tag: ["@settings"] }, async ({ page }) => {
  await signedOutInSettings(page);
  await signInFromSettings(page);
});

test("Sign out asks first, signs Claude Code out, and Sign in brings it back", { tag: ["@settings"] }, async ({ page }) => {
  await changeSettings({ provider: { kind: "claude-code" } });
  await page.goto("/settings/ai");
  const main = page.getByRole("main");
  await expect(main.getByText("Claude Code 2.1.337 · ready")).toBeVisible();

  await main.getByRole("button", { name: "Sign out" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Sign out of Claude Code?" })).toBeVisible();
  await expect(dialog).toContainText("Also signs you out in the terminal and other apps.");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(main.getByText("Claude Code 2.1.337 · ready")).toBeVisible();

  await main.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Sign out" }).click();
  await expect(main.getByText("you are not signed in")).toBeVisible();
  await expect(main.getByRole("button", { name: "Sign out" })).toHaveCount(0);

  await signInFromSettings(page);
  await expect(main.getByRole("button", { name: "Sign out" })).toBeVisible();
});

test("the AI row of the sidebar opens the AI menu", { tag: ["@settings"] }, async ({ page }) => {
  await changeSettings({ provider: { kind: "claude-code" } });
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^AI: Claude Code/ }).click();
  const menu = page.getByRole("dialog");
  await expect(menu).toContainText("Claude Code 2.1.337 · ready");
  // The account shows in the menu, and is never saved.
  await expect(menu).toContainText("fake.person@example.org");
  await expect(menu).not.toContainText("Fake Machines Ltd");
  expect(JSON.stringify(await readSettings())).not.toContain("fake.person");
  await menu.getByRole("button", { name: "Test again" }).click();
  await expect(passedTicks(page)).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^AI:/ }).click();
  await page.getByRole("dialog").getByRole("link", { name: "AI settings" }).click();
  await expect(page).toHaveURL(/\/settings\/ai$/);
});

test("with no AI chosen, the menu and Settings offer to set it up", { tag: ["@settings"] }, async ({ page }) => {
  await page.goto("/settings/ai");
  await expect(page.getByText("Not set up yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Test again" })).toHaveCount(0);
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "AI: Set up AI" }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Set up AI" })).toBeVisible();
});

/** The AI each save on the page makes the one you use, as it sends them. */
function recordSaves(page: Page) {
  const saves: string[] = [];
  page.on("request", (request) => void (request.method() === "POST" && new URL(request.url()).pathname === "/api/provider" && saves.push(request.postData() ?? "")));
  return saves;
}

const ais = (page: Page) => page.getByRole("radiogroup", { name: "AI provider" }).getByRole("radio");
const ai = (page: Page, name: string) => page.getByRole("radiogroup", { name: "AI provider" }).getByRole("radio", { name, exact: true });
/** The AI provider card: the tabs, and under them the AI you look at. */
const card = (page: Page) => page.getByRole("main").locator("section").filter({ has: page.getByRole("heading", { name: "AI provider", exact: true }) });

test("Settings shows every AI as a tab, and one that isn't ready shows its next step", { tag: ["@settings"] }, async ({ page }) => {
  await changeSettings({ provider: { kind: "claude-code" } });
  await page.goto("/settings/ai");
  await expect(ais(page)).toHaveText(["Claude Code", "Codex", "Antigravity", "Gemini CLI", "OpenCode"]);
  await expect(ai(page, "Claude Code")).toBeChecked();
  await expect(card(page)).toContainText("Active");
  await expect(page.getByRole("main")).toContainText("Kinora runs on your own Claude Code");

  // An AI that isn't on this computer says how to get it, and can't be used yet.
  await ai(page, "Codex").click();
  const codex = card(page);
  await expect(codex).toContainText("Kinemate can't find Codex on this computer.");
  await expect(codex.getByText("npm install -g @openai/codex")).toBeVisible();
  await expect(codex.getByRole("button", { name: "Check again" })).toBeVisible();
  await expect(codex.getByRole("button", { name: "Use Codex" })).toHaveCount(0);
  await expect(codex).toContainText("Ask first doesn't cover web search on Codex.");

  await ai(page, "OpenCode").click();
  await expect(card(page).getByText("opencode auth login")).toBeVisible();
  // Looking at an AI that isn't ready changes nothing: the one you use stays.
  expect((await readSettings()).provider).toEqual({ kind: "claude-code" });
});

test("a click on a ready AI's tab switches to it only once its ticks pass, and one that follows your own settings says where it runs", { tag: ["@settings", "@chat"] }, async ({ page }) => {
  // No Codex is installed here, so the helper's answers about it are stood in.
  const runsOn = "Runs on llm.example.com (from your Codex settings)";
  await page.route("**/api/provider/status?kind=codex", (route) =>
    route.fulfill({ json: { kind: "codex", status: { state: "ready", kind: "codex", version: "0.178.0", via: "sign-in", runsOn }, takesKey: true, keySaved: false } }),
  );
  await page.route("**/api/ai/models?kind=codex", (route) => route.fulfill({ json: [{ id: "gpt-6.2-sol", name: "GPT-6.2 Sol", about: "", efforts: ["low", "high"] }] }));
  await changeSettings({ provider: { kind: "claude-code" } });
  await page.goto("/settings/ai");
  await ai(page, "Codex").click();
  const codex = card(page);
  await expect(codex).toContainText("Codex 0.178.0 · ready");
  await expect(codex).toContainText(runsOn);
  await expect(codex.getByLabel("Your API key")).toHaveAttribute("placeholder", "Paste your OpenAI API key");
  await expect(codex.getByRole("button", { name: "Model: GPT-6.2 Sol" })).toBeVisible();

  // The click runs its ticks. The real helper finds no Codex, so the choice stays as it was.
  const installed = codex.getByRole("list", { name: "Checks" }).getByRole("listitem").filter({ hasText: "Codex is installed" });
  await expect(installed).toHaveAttribute("data-state", "failed");
  await expect(installed.getByText("npm install -g @openai/codex")).toBeVisible();
  expect((await readSettings()).provider).toEqual({ kind: "claude-code" });
});

test("a ready tab you only looked at never becomes the AI you use, however late its test answers, and the tabs hold still while a save is on its way", { tag: ["@settings"] }, async ({ page }) => {
  // You use Codex, which isn't on this computer. Claude Code is ready, so a click on its tab tests it.
  await changeSettings({ provider: { kind: "codex" } });
  let answer!: () => void;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/provider/check", async (route) => {
    // Its test question waits until you have gone back to Codex.
    if (route.request().postDataJSON().step === "test-question") await held;
    await route.continue();
  });
  const saves = recordSaves(page);
  // Later, a save that waits until the test lets it go on to the helper.
  let saveHeld!: () => void;
  const saving = new Promise<void>((resolve) => (saveHeld = resolve));
  let answerSave!: () => void;
  const saveAnswer = new Promise<void>((resolve) => (answerSave = resolve));
  await page.route("**/api/provider", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    saveHeld();
    await saveAnswer;
    await route.continue();
  });
  // A tab tests its AI only once the helper said it is ready.
  const claudeKnown = page.waitForResponse((response) => response.url().endsWith("/api/provider/status?kind=claude-code"));
  await page.goto("/settings/ai");
  await expect(card(page)).toContainText("Kinemate can't find Codex on this computer.");
  await claudeKnown;

  await ai(page, "Claude Code").click();
  const asking = card(page).getByRole("list", { name: "Checks" }).getByRole("listitem").filter({ hasText: "Asking a test question" });
  await expect(asking).toHaveAttribute("data-state", "running");
  await ai(page, "Codex").click();
  await expect(card(page)).toContainText("Kinemate can't find Codex on this computer.");
  const answered = page.waitForResponse((response) => response.url().endsWith("/api/provider/check") && response.request().postDataJSON().step === "test-question");
  answer();
  await answered;

  await expect(page.getByRole("main")).toContainText("Kinora runs on your own Codex");
  expect(saves).toEqual([]);
  expect((await readSettings()).provider).toEqual({ kind: "codex" });

  // Its test passes at once now. While its save is on its way the tabs hold still, so the save never lands on a tab you left.
  await ai(page, "Claude Code").click();
  await saving;
  await expect(ai(page, "Codex")).toBeDisabled();
  // The card's own actions wait too, so nothing signs the AI out under the save.
  await expect(card(page).getByRole("button", { name: "Sign out" })).toBeDisabled();
  answerSave();
  await expect(page.getByRole("main")).toContainText("Kinora runs on your own Claude Code");
  await expect(ai(page, "Codex")).toBeEnabled();
  await expect(card(page).getByRole("button", { name: "Sign out" })).toBeEnabled();
  expect((await readSettings()).provider).toEqual({ kind: "claude-code" });
});

test("Check again on a tab that wasn't ready asks the test question once, though the tab turns ready after it", { tag: ["@settings"] }, async ({ page }) => {
  // No Codex is installed here. Once it is "installed", the helper's answers about it are stood in.
  let installed = false;
  await page.route("**/api/provider/status?kind=codex", (route) =>
    installed ? route.fulfill({ json: { kind: "codex", status: { state: "ready", kind: "codex", version: "0.178.0", via: "sign-in" }, takesKey: true, keySaved: false } }) : route.continue(),
  );
  let questions = 0;
  await page.route("**/api/provider/check", (route) => {
    const { mode, step } = route.request().postDataJSON();
    if (mode !== "codex") return route.continue();
    if (step === "test-question") questions++;
    return route.fulfill({ json: { step, ok: true, detail: "Stood in" } });
  });
  const saves = recordSaves(page);
  await changeSettings({ provider: { kind: "claude-code" } });
  await page.goto("/settings/ai");
  await ai(page, "Codex").click();
  await expect(card(page)).toContainText("Kinemate can't find Codex on this computer.");

  // You install it, then Check again: its ticks pass, it becomes the AI you use, and its tab turns ready.
  installed = true;
  await card(page).getByRole("button", { name: "Check again" }).click();
  await expect(card(page)).toContainText("Codex 0.178.0 · ready");
  await expect(page.getByRole("main")).toContainText("Kinora runs on your own Codex");
  // A second run would open the ticks again, so once they fold every run is done.
  await expect(ticksPassed(page)).toBeVisible();
  expect(questions).toBe(1);
  expect(saves).toEqual([JSON.stringify({ kind: "codex" })]);
});

test("after a switch to another AI on a plan, Account and limits shows its plan by itself, though it reads slowly", { tag: ["@settings"] }, async ({ page }) => {
  // No Codex is installed here, so the helper's answers about it are stood in: ready, ticks that pass,
  // and a plan its program reads slowly, as the real one does.
  await page.route("**/api/provider/status?kind=codex", (route) => route.fulfill({ json: { kind: "codex", status: { state: "ready", kind: "codex", version: "0.178.0", via: "sign-in" }, takesKey: true, keySaved: false } }));
  await page.route("**/api/provider/check", (route) => {
    const { mode, step } = route.request().postDataJSON();
    return mode === "codex" ? route.fulfill({ json: { step, ok: true, detail: "Stood in" } }) : route.continue();
  });
  await page.route("**/api/usage/account", async (route) => {
    const account = await (await route.fetch()).json();
    if (account.provider !== "codex") return route.fulfill({ json: account });
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill({ json: { ...account, planLimit: true, plan: { plan: "ChatGPT Pro", email: "codex.person@example.org", limits: [], extraUsage: null }, withKey: false } });
  });
  await changeSettings({ provider: { kind: "claude-code" } });
  await page.goto("/settings/ai");
  const account = page.getByRole("main").locator("section").filter({ has: page.getByRole("heading", { name: "Account and limits", exact: true }) });
  await expect(account).toContainText("Claude Max");

  await ai(page, "Codex").click();
  await expect(page.getByRole("main")).toContainText("Kinora runs on your own Codex");
  // No click on Read: the new AI's plan comes by itself.
  const signedIn = account.locator("dl > div").filter({ has: page.getByText("Signed in as", { exact: true }) });
  await expect(signedIn).toContainText("ChatGPT Pro");
  await expect(signedIn).toContainText("codex.person@example.org");
  expect((await readSettings()).provider).toEqual({ kind: "codex" });
});

/** Opens Claude Code's tab while it runs with your sign-in and a key is saved for it too. Returns the card. */
async function claudeWithSavedKey(page: Page) {
  await saveSecret("anthropic-api-key", KEY);
  await changeSettings({ provider: { kind: "claude-code" } });
  await page.goto("/settings/ai");
  const claude = card(page);
  await expect(claude.locator("dd").getByText("Saved in your keychain", { exact: true })).toBeVisible();
  return claude;
}

test("a key saved for Claude Code shows on its tab while you use its sign-in, and Remove key keeps the sign-in", { tag: ["@settings"] }, async ({ page }) => {
  const claude = await claudeWithSavedKey(page);
  await expect(claude.getByLabel("Your API key")).toHaveCount(0);
  await claude.getByRole("button", { name: "Remove key" }).click();
  await expect(page.getByRole("dialog")).toContainText("Claude Code keeps its own sign-in.");
  await page.getByRole("dialog").getByRole("button", { name: "Remove key" }).click();
  await expect(claude.getByLabel("Your API key")).toBeVisible();
  expect(await savedTestKey()).toBeNull();
  expect((await readSettings()).provider).toEqual({ kind: "claude-code" });
});

test("Use key on Claude Code's tab runs it with the key saved there, after its ticks pass", { tag: ["@settings"] }, async ({ page }) => {
  const claude = await claudeWithSavedKey(page);
  await claude.getByRole("button", { name: "Use key" }).click();
  await expect(ticksPassed(page)).toBeVisible();
  await expect(claude).toContainText("Runs with your API key");
  expect((await readSettings()).provider).toEqual({ kind: "api-key" });
  // Now it runs with the key, so Use sign-in takes it back to your sign-in, after its ticks pass, and the key stays.
  await expect(claude.getByRole("button", { name: "Use key" })).toHaveCount(0);
  await expect(claude.getByRole("button", { name: "Remove key" })).toBeVisible();
  await claude.getByRole("button", { name: "Use sign-in" }).click();
  await expect(claude.getByRole("button", { name: "Use key" })).toBeVisible();
  expect((await readSettings()).provider).toEqual({ kind: "claude-code" });
  expect(await savedTestKey()).toBe(KEY);
});

test("removing the key through Claude Code's sign-in way still ends the API key way", { tag: ["@settings"] }, async ({ baseURL }) => {
  await saveKey(baseURL!);
  const removed = await fetch(`${baseURL}/api/provider/key`, { method: "DELETE", headers: { origin: baseURL!, "content-type": "application/json" }, body: JSON.stringify({ kind: "claude-code" }) });
  expect(removed.ok).toBe(true);
  expect(await savedTestKey()).toBeNull();
  expect((await readSettings()).provider).toBeNull();
});

test("Use makes an AI the one you use once its ticks pass", { tag: ["@settings"] }, async ({ page }) => {
  await page.goto("/settings/ai");
  await expect(page.getByText("Not set up yet")).toBeVisible();
  const claude = card(page);
  await claude.getByRole("button", { name: "Use Claude Code" }).click();
  await expect(ticksPassed(page)).toBeVisible();
  await expect(card(page)).toContainText("Active");
  await expect(claude.getByRole("button", { name: "Test again" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "AI: Claude Code 2.1.337 · ready" })).toBeVisible();
  expect((await readSettings()).provider).toEqual({ kind: "claude-code" });
});

test("a key pasted in Settings is checked first, then Claude Code runs with it", { tag: ["@settings"] }, async ({ page }) => {
  await changeSettings({ provider: { kind: "claude-code" } });
  await page.goto("/settings/ai");
  const claude = card(page);
  // Before: the account and limits of your Claude plan.
  const account = page.getByRole("main").locator("section").filter({ has: page.getByRole("heading", { name: "Account and limits", exact: true }) });
  await expect(account).toContainText("Signed in as");
  await expect(account).toContainText("Claude Max");
  await expect(claude.getByRole("list", { name: "Plan limits" })).toBeVisible();
  await claude.getByLabel("Your API key").fill("not-a-key");
  await claude.getByRole("button", { name: "Check key" }).click();
  await expect(claude.getByRole("alert").filter({ hasText: "It starts with sk-ant-." })).toBeVisible();
  expect(await savedTestKey()).toBeNull();

  await claude.getByLabel("Your API key").fill(KEY);
  await claude.getByRole("button", { name: "Check key" }).click();
  await expect(ticksPassed(page)).toBeVisible();
  // The key row now says so too.
  await expect(claude.locator("dd").getByText("Saved in your keychain", { exact: true })).toBeVisible();
  await expect(claude).toContainText("Runs with your API key");
  expect((await readSettings()).provider).toEqual({ kind: "api-key" });
  expect(await savedTestKey()).toBe(KEY);
  // The switch reaches the account and the limits at once, without a reload: the key pays as it goes.
  await expect(account).toContainText("Paid by");
  await expect(account).toContainText("Pay as you go");
  await expect(account).not.toContainText("Claude Max");
  await expect(claude.getByRole("list", { name: "Plan limits" })).toHaveCount(0);
});

test("the model you pick in Settings is saved in settings.json for that AI", { tag: ["@settings", "@chat"] }, async ({ page }) => {
  await changeSettings({ provider: { kind: "claude-code" } });
  await page.goto("/settings/ai");
  const model = card(page).getByRole("button", { name: /^Model:/ });
  await expect(model).toHaveAccessibleName("Model: Opus 5.5");
  await model.click();
  await page.getByRole("menuitemradio", { name: "Haiku 5.5" }).click();
  await expect(model).toHaveAccessibleName("Model: Haiku 5.5");
  await expect.poll(async () => (await readSettings()).models).toEqual({ "claude-code": "claude-haiku-5-5" });
  await page.reload();
  await expect(model).toHaveAccessibleName("Model: Haiku 5.5");
});

test("Remove key on an AI you don't use removes only its key", { tag: ["@settings"] }, async ({ page }) => {
  await saveSecret("codex-api-key", "sk-codex-test-secret-part");
  try {
    await changeSettings({ provider: { kind: "claude-code" } });
    await page.goto("/settings/ai");
    await ai(page, "Codex").click();
    const codex = card(page);
    await expect(codex.getByText("Saved in your keychain", { exact: true })).toBeVisible();
    expect(await page.content()).not.toContain("secret-part");
    await codex.getByRole("button", { name: "Remove key" }).click();
    await expect(page.getByRole("dialog")).toContainText("Codex goes back to its own sign-in.");
    await page.getByRole("dialog").getByRole("button", { name: "Remove key" }).click();
    await expect(codex.getByLabel("Your API key")).toBeVisible();
    expect(await readSecret("codex-api-key")).toBeNull();
    expect((await readSettings()).provider).toEqual({ kind: "claude-code" });
  } finally {
    await deleteSecret("codex-api-key");
  }
});

test("Remove key asks first, then removes the key and the choice", { tag: ["@settings"] }, async ({ page, baseURL }) => {
  await saveKey(baseURL!);
  await page.goto("/settings/ai");
  await page.getByRole("button", { name: "Remove key" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Remove your API key?" })).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  expect(await savedTestKey()).toBe(KEY);

  await page.getByRole("main").getByRole("button", { name: "Remove key" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove key" }).click();
  await expect(page.getByText("Not set up yet")).toBeVisible();
  expect(await savedTestKey()).toBeNull();
  expect(await readSettings()).toMatchObject({ provider: null, welcomed: true });
});

test("Remove key right after its test takes the ticks away, so the next step shows", { tag: ["@settings"] }, async ({ page }) => {
  await signedOutInSettings(page);
  const claude = card(page);
  await expect(claude.getByRole("button", { name: "Sign in" })).toBeVisible();
  await fakeSays("ok");
  await claude.getByLabel("Your API key").fill(KEY);
  await claude.getByRole("button", { name: "Check key" }).click();
  await expect(ticksPassed(page)).toBeVisible();

  await fakeSays("signed-out");
  await claude.getByRole("button", { name: "Remove key" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove key" }).click();
  await expect(claude.getByLabel("Your API key")).toBeVisible();
  await expect(claude.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(claude.getByRole("button", { name: "Check again" })).toBeVisible();
  await expect(ticksPassed(page)).toHaveCount(0);
});

test("an older answer about the AI never takes the place of a newer one", { tag: ["@settings", "@home"] }, async ({ page }) => {
  await changeSettings({ provider: { kind: "claude-code" } });
  const answered = Promise.withResolvers<void>();
  let asked = 0;
  await page.route("**/api/provider", async (route) => {
    if (route.request().method() !== "GET" || ++asked > 1) return route.fallback();
    // The page's first question: its answer comes last, and is from before.
    await answered.promise;
    await route.fulfill({ json: { state: "not-chosen" } });
  });
  await page.goto("/settings/ai");
  await card(page).getByRole("button", { name: "Test again" }).click();
  const row = page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^AI:/ });
  await expect(row).toHaveAccessibleName("AI: Claude Code 2.1.337 · ready");
  const late = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/provider");
  answered.resolve();
  await (await late).finished();
  await page.evaluate(() => new Promise((done) => setTimeout(done, 100)));
  await expect(row).toHaveAccessibleName("AI: Claude Code 2.1.337 · ready");
});

test("Settings asks an AI for its models again after a test, as you may have signed in with another account", { tag: ["@settings", "@chat"] }, async ({ page }) => {
  await changeSettings({ provider: { kind: "claude-code" } });
  let name = "Before";
  await page.route("**/api/ai/models?kind=claude-code", (route) => route.fulfill({ json: [{ id: name.toLowerCase(), name, about: "", efforts: [] }] }));
  await page.goto("/settings/ai");
  const model = card(page).getByRole("button", { name: /^Model:/ });
  await expect(model).toHaveAccessibleName("Model: Before");
  name = "After";
  await page.getByRole("button", { name: "Test again" }).click();
  await expect(ticksPassed(page)).toBeVisible();
  await expect(model).toHaveAccessibleName("Model: After");
});

test("Test again in API key mode uses the saved key, and never shows it", { tag: ["@settings"] }, async ({ page, baseURL }) => {
  await saveKey(baseURL!);
  const bodies: string[] = [];
  page.on("response", (response) => void response.text().then((text) => bodies.push(text), () => undefined));
  await page.goto("/settings/ai");
  await page.getByRole("button", { name: "Test again" }).click();
  await expect(ticksPassed(page)).toBeVisible();
  expect(bodies.join("\n")).not.toContain("secret-part");
  expect(await page.content()).not.toContain("secret-part");
});
