import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { UsageLine } from "@kinemate/schema";
import { expect, type Page, test } from "@playwright/test";
import { testHome } from "../playwright.config";
import { changeSettings, readSettings } from "./provider";

// Settings › AI › Usage, from a usage file the test writes. The file the other tests' runs wrote is put back after.
const usageFile = path.join(testHome, "usage.jsonl");
let before: string | undefined;

test.beforeEach(async () => {
  before = await readFile(usageFile, "utf8").catch(() => undefined);
});

test.afterEach(async () => {
  if (before === undefined) await rm(usageFile, { force: true });
  else await writeFile(usageFile, before);
  await changeSettings({ spendingLimitUsd: 2 });
});

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const limit = { window: "five_hour", used: 0.42, resetsAt: hoursFromNow(3), status: "allowed_warning" } as const;
const weekly = { window: "seven_day", used: 0.52, resetsAt: hoursFromNow(50), status: "allowed" } as const;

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
    usdExact: true,
    models: {},
    seconds: 62,
    ended: "done",
    ...extra,
  };
}

const tracker = (page: Page) => page.getByRole("complementary", { name: "Side panel" }).getByRole("region", { name: "AI usage" });
const usageCard = (page: Page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "Usage", exact: true }) });
const row = (page: Page, label: string) => usageCard(page).locator("dl > div").filter({ has: page.getByText(label, { exact: true }) });

test("Usage adds up this computer's runs, shows the plan's limit, and words each run by how it was paid", async ({ page }) => {
  const lines = [
    JSON.stringify(line(minutesAgo(40 * 24 * 60), 9)),
    JSON.stringify(line(minutesAgo(2), 0.5, { adapter: "api-key", model: "claude-sonnet-5-5", ended: "failed", module: { id: "outfeed", name: "Outfeed" } })),
    JSON.stringify(line(minutesAgo(1), 0.31, { limit, windows: [limit, weekly] })),
    // A crash cut this one short: it is skipped.
    '{"format":1,"at":"2026-',
  ];
  await writeFile(usageFile, `${lines.join("\n")}\n`);
  await page.goto("/settings/ai");

  const today = row(page, "Totals").getByText("Today").locator("..");
  await expect(today).toContainText("$0.81");
  await expect(today).toContainText("2 runs · 21.6k tokens");

  const limits = row(page, "Plan limit").getByRole("list", { name: "Plan limits" }).getByRole("listitem");
  await expect(limits).toHaveCount(2);
  await expect(limits.nth(0)).toContainText(/5-hour limit · resets .*42%/);
  await expect(limits.nth(0).getByRole("meter", { name: "5-hour limit" })).toHaveAttribute("aria-valuenow", "42");
  await expect(limits.nth(0)).toContainText("Close to the limit");
  await expect(limits.nth(1)).toContainText(/Weekly limit · resets .*52%/);

  const runs = usageCard(page).getByRole("list", { name: "Recent runs" }).getByRole("listitem");
  await expect(runs).toHaveCount(3);
  // Newest first. A plan run is part of the plan, so its cost is at API prices; a key run shows what the key paid.
  await expect(runs.nth(0)).toContainText("Line A › Infeed");
  await expect(runs.nth(0)).toContainText("Opus 5.5");
  await expect(runs.nth(0)).toContainText("about $0.31");
  await expect(runs.nth(0)).toContainText("in your plan");
  await expect(runs.nth(1)).toContainText("Line A › Outfeed");
  await expect(runs.nth(1)).toContainText("Sonnet 5.5");
  await expect(runs.nth(1)).toContainText("Something went wrong");
  await expect(runs.nth(1)).toContainText("$0.50");
  await expect(runs.nth(1)).not.toContainText("in your plan");
  await expect(runs.nth(2)).toContainText("$9.00");
});

test("with no runs yet, Usage says so, and the spending limit is saved for the next run", async ({ page }) => {
  await rm(usageFile, { force: true });
  await page.goto("/settings/ai");
  await expect(row(page, "No runs yet")).toBeVisible();
  await expect(row(page, "Totals")).toHaveCount(0);
  await expect(usageCard(page).getByRole("meter")).toHaveCount(0);

  const limits = usageCard(page).getByRole("radiogroup", { name: "Spending limit" });
  await expect(limits.getByRole("radio", { name: "$2" })).toBeChecked();
  const saved = page.waitForResponse((response) => response.url().endsWith("/api/settings") && response.request().method() === "POST");
  await limits.getByRole("radio", { name: "$5" }).click();
  await saved;
  expect((await readSettings()).spendingLimitUsd).toBe(5);
  await page.reload();
  await expect(usageCard(page).getByRole("radiogroup", { name: "Spending limit" }).getByRole("radio", { name: "$5" })).toBeChecked();
});

test("the side panel's foot shows each window of your plan's limit, and opens Settings", async ({ page }) => {
  // The 5-hour window reset since the last run: nothing used it since.
  const reset = { ...limit, resetsAt: minutesAgo(5) };
  await writeFile(usageFile, `${JSON.stringify(line(minutesAgo(60), 0.31, { limit: reset, windows: [reset, weekly] }))}\n`);
  await page.goto("/settings/appearance");
  const usage = tracker(page);
  await expect(usage).toContainText("Claude plan");
  const windows = usage.getByRole("listitem");
  await expect(windows).toHaveCount(2);
  await expect(windows.nth(0)).toHaveText("5-hour limit0%");
  await expect(windows.nth(1)).toContainText(/Weekly limit · resets .*52%/);

  await usage.click();
  await expect(page).toHaveURL(/\/settings\/ai$/);
});

test("with an API key the side panel's foot shows what today and this month cost, and with no runs it stays away", async ({ page }) => {
  await writeFile(usageFile, `${JSON.stringify(line(minutesAgo(2), 0.5, { adapter: "api-key" }))}\n`);
  await page.goto("/settings/appearance");
  await expect(tracker(page)).toContainText("API key");
  await expect(tracker(page)).toContainText("Today$0.50");
  await expect(tracker(page)).toContainText("This month$0.50");
  await expect(tracker(page).getByRole("meter")).toHaveCount(0);

  await rm(usageFile, { force: true });
  await page.reload();
  await expect(page.getByRole("complementary", { name: "Side panel" }).getByRole("link", { name: "Appearance" })).toBeVisible();
  await expect(tracker(page)).toHaveCount(0);
});
