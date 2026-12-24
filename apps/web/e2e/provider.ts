import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { deleteApiKey, readApiKey } from "@kinemate/ai";
import type { UsageLine } from "@kinemate/schema";
import { type Page, test } from "@playwright/test";
import { fakeBrowserRecord, fakeClaudeCase, fakeSignedIn, testHome, testKeychain } from "../playwright.config";
import { ask } from "./helpers";

// The keychain functions read this name on every call, the same one the helper uses.
process.env.KINEMATE_KEYCHAIN_SERVICE = testKeychain;

export const settingsFile = path.join(testHome, "settings.json");
/** What every run used, one line each. */
export const usageFile = path.join(testHome, "usage.jsonl");

/** The one line the ticks fold into once every one has passed, in Settings. A click opens them again. */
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

/** One line of the usage file: a run of Claude Code on "Line A", ended at `at`. */
export const usageLine = (at: string, usd: number, extra: Partial<UsageLine> = {}): UsageLine => ({
  format: 1,
  at,
  workspace: { id: "w1", name: "Line A" },
  module: { id: "infeed", name: "Infeed" },
  adapter: "claude-code",
  model: "claude-opus-5-5",
  tokens: { in: 1000, out: 2000, cacheRead: 7000, cacheWrite: 800 },
  usd,
  usdExact: false,
  models: {},
  seconds: 62,
  ended: "done",
  ...extra,
});

/** Each test starts with no usage file. The one that the runs of other tests wrote is put back after. */
export function freshUsage() {
  let before: string | undefined;
  test.beforeEach(async () => {
    before = await readFile(usageFile, "utf8").catch(() => undefined);
    await rm(usageFile, { force: true });
  });
  test.afterEach(async () => {
    if (before === undefined) await rm(usageFile, { force: true });
    else await writeFile(usageFile, before);
  });
}
