import { expect, type Page, test } from "@playwright/test";
import { ask } from "./helpers";
import { changeSettings, fakeFinishesSignIn, fakeSays, freshAi, readSettings, savedTestKey } from "./provider";

freshAi();

const KEY = "sk-ant-api03-settings-test-secret-part";

const passedTicks = (page: Page) => page.getByRole("list", { name: "Checks" }).locator('[data-state="passed"]');

/** Saves a working key through the helper, the way the welcome page does. */
async function saveKey(baseURL: string) {
  for (const step of ["installed", "key-works", "key-saved"]) {
    expect((await ask(baseURL, "provider/check", { mode: "api-key", step, apiKey: KEY })).ok).toBe(true);
  }
}

test("Settings shows the AI status, and Test again runs the three ticks", { tag: ["@settings"] }, async ({ page }) => {
  await changeSettings({ provider: { kind: "claude-code" } });
  await page.goto("/settings/ai");
  await expect(page.getByRole("main").getByText("Claude Code 2.1.337 · ready")).toBeVisible();
  await page.getByRole("button", { name: "Test again" }).click();
  await expect(passedTicks(page)).toHaveCount(3);
});

/** Opens Settings in Claude Code mode, then Test again finds you signed out. */
async function signedOutInSettings(page: Page) {
  await changeSettings({ provider: { kind: "claude-code" } });
  await page.goto("/settings/ai");
  await fakeSays("signed-out");
  await page.getByRole("button", { name: "Test again" }).click();
}

/** Clicks Sign in, then finishes in the fake browser, and waits until the AI is ready again. */
async function signInFromSettings(page: Page) {
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Sign in" }).click();
  await expect(main.getByRole("status")).toHaveText("Finish signing in in your browser.");
  await fakeFinishesSignIn();
  await expect(passedTicks(page)).toHaveCount(3);
  await expect(main.getByText("Claude Code 2.1.337 · ready")).toBeVisible();
}

test("Test again shows a new problem everywhere, with its fix", { tag: ["@settings"] }, async ({ page }) => {
  await signedOutInSettings(page);
  await expect(page.getByRole("main").locator('[data-state="failed"]')).toContainText("claude auth login");
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "AI: Claude Code · needs a fix" })).toBeVisible();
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
  await expect(dialog).toContainText("including in your terminal and other apps");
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

test("the rail button opens the AI menu", { tag: ["@settings"] }, async ({ page }) => {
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

test("Change opens the same choice, and saves the new way once its ticks pass", { tag: ["@settings"] }, async ({ page }) => {
  await changeSettings({ provider: { kind: "claude-code" } });
  await page.goto("/settings/ai");
  await page.getByRole("button", { name: "Change…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Use an API key" }).click();
  await dialog.getByLabel("Your API key").fill(KEY);
  await dialog.getByRole("button", { name: "Check key" }).click();
  await expect(passedTicks(page)).toHaveCount(3);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("main").getByText("Saved in your keychain", { exact: true })).toBeVisible();
  expect((await readSettings()).provider).toEqual({ kind: "api-key" });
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

test("Test again in API key mode uses the saved key, and never shows it", { tag: ["@settings"] }, async ({ page, baseURL }) => {
  await saveKey(baseURL!);
  const bodies: string[] = [];
  page.on("response", (response) => void response.text().then((text) => bodies.push(text), () => undefined));
  await page.goto("/settings/ai");
  await page.getByRole("button", { name: "Test again" }).click();
  await expect(passedTicks(page)).toHaveCount(3);
  expect(bodies.join("\n")).not.toContain("secret-part");
  expect(await page.content()).not.toContain("secret-part");
});
