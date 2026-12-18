import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { UsageLine } from "@kinemate/schema";
import { expect, type Page, test } from "@playwright/test";
import { testHome } from "../playwright.config";
import { changeSettings, readSettings } from "./provider";

// Settings › AI, Settings › Usage and the side panel's foot, from a usage file the test writes and the
// stand-in Claude Code, which reads as a Claude Max plan. The file the other tests' runs wrote is put back after.
const usageFile = path.join(testHome, "usage.jsonl");
let before: string | undefined;

test.beforeEach(async () => {
  before = await readFile(usageFile, "utf8").catch(() => undefined);
  await changeSettings({ provider: { kind: "claude-code" } });
});

test.afterEach(async () => {
  if (before === undefined) await rm(usageFile, { force: true });
  else await writeFile(usageFile, before);
  await changeSettings({ provider: null, spendingLimitUsd: 2, spendingLimitOn: true });
});

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

function line(at: string, usd: number, extra: Partial<UsageLine> = {}): UsageLine {
  return {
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
  };
}

/** Two runs today, one on the plan and one with a key that failed, one 40 days ago, and a line a crash cut short. */
async function writeRuns() {
  const lines = [
    JSON.stringify(line(minutesAgo(40 * 24 * 60), 9)),
    JSON.stringify(line(minutesAgo(2), 0.5, { adapter: "api-key", usdExact: true, model: "claude-sonnet-5-5", ended: "failed", module: { id: "outfeed", name: "Outfeed" } })),
    JSON.stringify(line(minutesAgo(1), 0.31, { asked: "Make the belt run forward" })),
    '{"format":1,"at":"2026-',
  ];
  await writeFile(usageFile, `${lines.join("\n")}\n`);
}

const tracker = (page: Page) => page.getByRole("complementary", { name: "Side panel" }).getByRole("region", { name: "AI usage" });
const accountCard = (page: Page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "Account and limits", exact: true }) });
const row = (page: Page, label: string) => accountCard(page).locator("dl > div").filter({ has: page.getByText(label, { exact: true }) });

test("Settings › AI shows your Claude plan, its account and every window of its limit, and no spending limit", { tag: ["@settings"] }, async ({ page }) => {
  await page.goto("/settings/ai");
  await expect(row(page, "Signed in as")).toContainText("Claude Max");
  await expect(row(page, "Signed in as")).toContainText("engineer@example.com");

  const limits = row(page, "Plan limits").getByRole("list", { name: "Plan limits" }).getByRole("listitem");
  await expect(limits).toHaveCount(3);
  await expect(limits.nth(0)).toContainText(/^5-hour · resets .*4%$/);
  await expect(limits.nth(0).getByRole("meter", { name: "5-hour" })).toHaveAttribute("aria-valuenow", "4");
  await expect(limits.nth(1)).toContainText(/^Weekly, all models · resets .*70%$/);
  await expect(limits.nth(2)).toContainText(/^Weekly, Fable · resets .*100%/);
  // The bar and its colour say it is full: no line of words under it.
  await expect(limits.nth(2)).toContainText(/^Weekly, Fable · resets .*100%$/);
  await expect(row(page, "Plan limits")).toContainText("Extra usageOff");

  // A Claude plan has its own limits: the run limit is off and can't be turned on.
  const limit = row(page, "Spending limit per run");
  await expect(limit.getByRole("switch", { name: "Stop a run at a spending limit" })).toBeDisabled();
  await expect(limit).toContainText("Off on a Claude plan");
  await expect(limit.getByRole("radiogroup", { name: "Spending limit" }).getByRole("radio", { name: "$2" })).toBeDisabled();
});

test("with an API key, Settings › AI shows what it paid, and the spending limit is on and saved for the next run", { tag: ["@settings"] }, async ({ page }) => {
  await changeSettings({ provider: { kind: "api-key" } });
  await writeRuns();
  await page.goto("/settings/ai");
  await expect(row(page, "Paid by")).toContainText("API key");
  await expect(row(page, "Plan limits")).toHaveCount(0);
  const today = row(page, "Spent").getByText("Today").locator("..");
  await expect(today).toContainText("$0.81");
  await expect(today).toContainText("2 runs · 21.6k tokens");

  const limit = row(page, "Spending limit per run");
  const switchOn = limit.getByRole("switch", { name: "Stop a run at a spending limit" });
  await expect(switchOn).toBeChecked();
  const choices = limit.getByRole("radiogroup", { name: "Spending limit" });
  await expect(choices.getByRole("radio", { name: "$2" })).toBeChecked();
  const saved = () => page.waitForResponse((response) => response.url().endsWith("/api/settings") && response.request().method() === "POST");
  let saving = saved();
  await choices.getByRole("radio", { name: "$5" }).click();
  await saving;
  saving = saved();
  await switchOn.click();
  await saving;
  expect(await readSettings()).toMatchObject({ spendingLimitUsd: 5, spendingLimitOn: false });
  await expect(choices.getByRole("radio", { name: "$5" })).toBeDisabled();
  await expect(limit).toContainText("No limit");
});

test("Settings › Usage adds up the runs, splits them by provider, and keeps what the filters choose", { tag: ["@settings"] }, async ({ page }) => {
  await writeRuns();
  await page.goto("/settings/usage");
  const totals = page.getByRole("region", { name: "Totals" });
  await expect(totals).toContainText("Cost$0.81");
  await expect(totals).toContainText("Runs2");
  const providers = totals.getByRole("listitem");
  await expect(providers.filter({ hasText: "Claude Code" })).toContainText("1 run · 10.8k tokens · $0.31");
  await expect(providers.filter({ hasText: "API key" })).toContainText("1 run · 10.8k tokens · $0.50");

  // 30 days as a calendar: today's square holds both runs.
  const days = page.getByRole("grid", { name: "Runs by day" }).getByRole("gridcell");
  await expect(days).toHaveCount(30);
  await expect(days.last()).toHaveAttribute("aria-label", /2 runs · \$0\.81/);

  const runs = page.getByRole("table").getByRole("row");
  await expect(runs).toHaveCount(3);
  // Newest first. A plan run costs its value at API prices, after ≈; a key run what the key paid.
  await expect(runs.nth(1)).toContainText("Line A › Infeed");
  await expect(runs.nth(1)).toContainText("Make the belt run forward");
  await expect(runs.nth(1)).toContainText("Claude CodeOpus 5.5");
  await expect(runs.nth(1)).toContainText("≈ $0.31");
  await expect(runs.nth(2)).toContainText("Line A › Outfeed");
  await expect(runs.nth(2)).toContainText("API keySonnet 5.5");
  await expect(runs.nth(2)).toContainText("Failed");

  await page.getByRole("button", { name: "Provider: All providers" }).click();
  await page.getByRole("menuitemradio", { name: "API key" }).click();
  await expect(totals).toContainText("Cost$0.50");
  await expect(runs).toHaveCount(2);

  await page.getByRole("radio", { name: "12 months" }).click();
  await expect(page.getByRole("list", { name: "Runs by month" }).getByRole("listitem")).toHaveCount(12);
  await page.getByRole("button", { name: "Provider: API key" }).click();
  await page.getByRole("menuitemradio", { name: "All providers" }).click();
  await expect(totals).toContainText("Cost$9.81");
  await expect(totals).toContainText("Runs3");
});

test("the side panel's foot shows your plan, its account and each window, and opens Settings", { tag: ["@settings", "@home"] }, async ({ page }) => {
  await page.goto("/settings/appearance");
  const usage = tracker(page);
  await expect(usage).toContainText("Claude Max");
  await expect(usage).toContainText("engineer@example.com");
  const windows = usage.getByRole("listitem");
  await expect(windows).toHaveCount(3);
  await expect(windows.nth(0)).toContainText(/^5-hour · .*4%$/);
  await expect(windows.nth(2)).toContainText(/^Weekly Fable · .*100%/);

  await usage.click();
  await expect(page).toHaveURL(/\/settings\/ai$/);
});

test("with an API key the side panel's foot shows what today and this month cost, and before the AI is set up it stays away", { tag: ["@settings", "@home"] }, async ({ page }) => {
  await changeSettings({ provider: { kind: "api-key" } });
  await writeFile(usageFile, `${JSON.stringify(line(minutesAgo(2), 0.5, { adapter: "api-key", usdExact: true }))}\n`);
  await page.goto("/settings/appearance");
  await expect(tracker(page)).toContainText("API key");
  await expect(tracker(page)).toContainText("Today$0.50");
  await expect(tracker(page)).toContainText("This month$0.50");
  await expect(tracker(page).getByRole("meter")).toHaveCount(0);

  await changeSettings({ provider: null });
  await page.reload();
  await expect(page.getByRole("complementary", { name: "Side panel" }).getByRole("link", { name: "Appearance" })).toBeVisible();
  await expect(tracker(page)).toHaveCount(0);
});
