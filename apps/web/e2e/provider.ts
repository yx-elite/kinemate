import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { deleteApiKey, readApiKey } from "@kinemate/ai";
import { type Page, test } from "@playwright/test";
import { fakeBrowserRecord, fakeClaudeCase, fakeSignedIn, testHome, testKeychain } from "../playwright.config";
import { ask } from "./helpers";

// The keychain functions read this name on every call, the same one the helper uses.
process.env.KINEMATE_KEYCHAIN_SERVICE = testKeychain;

export const settingsFile = path.join(testHome, "settings.json");

/** The one line the ticks fold into once every one has passed, in Settings and on the welcome page. A click opens them again. */
export const ticksPassed = (page: Page) => page.getByRole("button", { name: /^3 checks passed/ });

/** What the fake Claude Code says from now on: ok, signed-out, key-rejected, and so on. Signs it out too. */
export async function fakeSays(answer: string) {
  await rm(fakeSignedIn, { force: true });
  await writeFile(fakeClaudeCase, answer);
}

/** Acts as the person who finished signing in in the browser. The fake's `auth login` then ends. */
export const fakeFinishesSignIn = () => writeFile(fakeSignedIn, "in");

/** The pages the fake browser was asked to open. */
export const browserOpened = async () => (await readFile(fakeBrowserRecord, "utf8").catch(() => "")).split("\n").filter(Boolean);

/** The key the helper saved in the test keychain, or null. */
export const savedTestKey = () => readApiKey();

export const forgetTestKey = () => deleteApiKey();

/** Reads settings.json as the helper saved it. */
export const readSettings = async () => JSON.parse(await readFile(settingsFile, "utf8"));

/** Changes settings.json directly, as if Kinemate had been closed and opened. */
export async function changeSettings(change: object) {
  await writeFile(settingsFile, JSON.stringify({ ...(await readSettings()), ...change }));
}

/**
 * Each test starts with the fake signed in and the AI not chosen. `firstStart` also brings back the
 * welcome page. Afterwards the key is gone and the welcome page is done, so other files never see it.
 */
export function freshAi({ firstStart = false } = {}) {
  test.beforeEach(async ({ baseURL }) => {
    await fakeSays("ok");
    await changeSettings({ provider: null, welcomed: !firstStart });
    // Any tick makes the helper forget the quiet status it remembers, so no test sees an old one.
    await ask(baseURL!, "provider/check", { mode: "claude-code", step: "installed" });
  });
  test.afterEach(async ({ baseURL }) => {
    // A sign-in a test left waiting would otherwise wait 5 minutes.
    await fetch(`${baseURL}/api/provider/sign-in`, { method: "DELETE", headers: { origin: baseURL! } });
    await fakeSays("ok");
    await forgetTestKey();
    await changeSettings({ provider: null, welcomed: true, models: undefined });
  });
}
