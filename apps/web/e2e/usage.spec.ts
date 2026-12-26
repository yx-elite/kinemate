import { writeFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { changeSettings, freshUsage, readSettings, usageFile, usageLine } from "./provider";

// Settings › AI, Settings › Usage and the AI row at the foot of the sidebar, from a usage file the test writes and the
// stand-in Claude Code, which reads as a Claude Max plan.
freshUsage();

test.beforeEach(() => changeSettings({ provider: { kind: "claude-code" } }));

test.afterEach(() => changeSettings({ provider: null, spendingLimitUsd: 2, spendingLimitOn: true }));

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

/** Two runs today, one on the plan and one with a key that failed, one 40 days ago, and a line a crash cut short. */
async function writeRuns() {
  const lines = [
    JSON.stringify(usageLine(minutesAgo(40 * 24 * 60), 9)),
    JSON.stringify(usageLine(minutesAgo(2), 0.5, { adapter: "api-key", usdExact: true, model: "claude-sonnet-5-5", ended: "failed", module: { id: "outfeed", name: "Outfeed" } })),
    JSON.stringify(usageLine(minutesAgo(1), 0.31, { asked: "Make the belt run forward" })),
    '{"format":1,"at":"2026-',
  ];
  await writeFile(usageFile, `${lines.join("\n")}\n`);
}

const tracker = (page: Page) => page.getByRole("navigation", { name: "Main" }).getByRole("region", { name: "AI usage" });
const accountCard = (page: Page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "Account and limits", exact: true }) });
const row = (page: Page, label: string) => accountCard(page).locator("dl > div").filter({ has: page.getByText(label, { exact: true }) });
/** The plan limits stand under the AI you use, in the AI provider card. */
const planLimits = (page: Page) => page.getByRole("main").locator("dl > div").filter({ has: page.getByText("Plan limits", { exact: true }) });

test("Settings › AI shows your Claude plan, its account and every window of its limit, and no spending limit", { tag: ["@settings"] }, async ({ page }) => {
  await page.goto("/settings/ai");
  await expect(row(page, "Signed in as")).toContainText("Claude Max");
  await expect(row(page, "Signed in as")).toContainText("engineer@example.com");

  const limits = planLimits(page).getByRole("list", { name: "Plan limits" }).getByRole("listitem");
  await expect(limits).toHaveCount(3);
  await expect(limits.nth(0)).toContainText(/^5-hour · resets .*4%$/);
  await expect(limits.nth(0).getByRole("meter", { name: "5-hour" })).toHaveAttribute("aria-valuenow", "4");
  await expect(limits.nth(1)).toContainText(/^Weekly, all models · resets .*70%$/);
  await expect(limits.nth(2)).toContainText(/^Weekly, Fable · resets .*100%/);
  // The bar and its colour say it is full: no line of words under it.
  await expect(limits.nth(2)).toContainText(/^Weekly, Fable · resets .*100%$/);
  await expect(planLimits(page)).toContainText("Extra usageOff");

  // A Claude plan has its own limits: the run limit is off and can't be turned on.
  const limit = row(page, "Spending limit per run");
  await expect(limit.getByRole("switch", { name: "Stop a run at a spending limit" })).toBeDisabled();
  await expect(limit).toContainText("Off on a plan");
  await expect(limit.getByRole("radiogroup", { name: "Spending limit" }).getByRole("radio", { name: "$2" })).toBeDisabled();
});

test("with an API key, Settings › AI shows what it paid, and the spending limit is on and saved for the next run", { tag: ["@settings"] }, async ({ page }) => {
  await changeSettings({ provider: { kind: "api-key" } });
  await writeRuns();
  await page.goto("/settings/ai");
  await expect(row(page, "Paid by")).toContainText("API key");
  await expect(planLimits(page)).toHaveCount(0);
  // Only what this AI ran: the run on the Claude plan is not paid by the key.
  const today = row(page, "Spent").getByText("Today").locator("..");
  await expect(today).toContainText("$0.50");
  await expect(today).toContainText("1 run · 10.8k tokens");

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
  // The plan run's cost is an estimate, so the sum is too, and says so.
  await expect(totals).toContainText("Costabout $0.81");
  await expect(totals).toContainText("Partly estimated from the tokens");
  await expect(totals).toContainText("Runs2");
  const providers = totals.getByRole("listitem");
  await expect(providers.filter({ hasText: "Claude Code" })).toContainText("1 run · 10.8k tokens · about $0.31");
  await expect(providers.filter({ hasText: "API key" })).toContainText("1 run · 10.8k tokens · $0.50");

  // 30 days as a calendar: today's square holds both runs.
  const days = page.getByRole("grid", { name: "Runs by day" }).getByRole("gridcell");
  await expect(days).toHaveCount(30);
  await expect(days.last()).toHaveAttribute("aria-label", /2 runs · about \$0\.81/);

  const runs = page.getByRole("table").getByRole("row");
  await expect(runs).toHaveCount(3);
  // Newest first. An estimated cost stands after ≈; a key run shows what the key paid.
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
  await expect(totals).toContainText("As reported by each AI");
  await expect(runs).toHaveCount(2);

  await page.getByRole("radio", { name: "12 months" }).click();
  await expect(page.getByRole("list", { name: "Runs by month" }).getByRole("listitem")).toHaveCount(12);
  await page.getByRole("button", { name: "Provider: API key" }).click();
  await page.getByRole("menuitemradio", { name: "All providers" }).click();
  await expect(totals).toContainText("Costabout $9.81");
  await expect(totals).toContainText("Runs3");
});

test("Settings › Usage counts only the workspaces of the runs it shows", { tag: ["@settings"] }, async ({ page }) => {
  const lines = [usageLine(minutesAgo(2), 0.5), usageLine(minutesAgo(1), 0.25, { workspace: { id: "w2", name: "Cell B" } })];
  await writeFile(usageFile, `${lines.map((line) => JSON.stringify(line)).join("\n")}\n`);
  await page.goto("/settings/usage");
  const totals = page.getByRole("region", { name: "Totals" });
  await expect(totals).toContainText("In 2 workspaces");
  await page.getByRole("button", { name: "Workspace: All workspaces" }).click();
  await page.getByRole("menuitemradio", { name: "Cell B" }).click();
  await expect(totals).toContainText("Runs1");
  await expect(totals).toContainText("In 1 workspace");
  await expect(totals).not.toContainText("In 1 workspaces");
});

test("Settings › Usage says so when it can't read the runs you asked for, until it can again", { tag: ["@settings"] }, async ({ page }) => {
  await writeFile(usageFile, `${JSON.stringify(usageLine(minutesAgo(1), 0.25))}\n`);
  await page.goto("/settings/usage");
  const totals = page.getByRole("region", { name: "Totals" });
  await expect(totals).toContainText("Runs1");

  await page.route("**/api/usage/report**", (route) => route.fulfill({ status: 409, json: { error: { code: "TEST", message: "The usage file can't be read." } } }));
  await page.getByRole("radio", { name: "12 months" }).click();
  const problem = page.getByRole("main").getByRole("alert");
  await expect(problem).toContainText("The usage file can't be read.");
  await page.unroute("**/api/usage/report**");
  await page.getByRole("radio", { name: "7 days" }).click();
  await expect(problem).toBeHidden();
  await expect(totals).toContainText("Runs1");
});

test("Settings › Usage shows a cost Kinemate estimated as estimated, and one it has no price for as unknown, for any AI", { tag: ["@settings"] }, async ({ page }) => {
  const tokens = { in: 400, out: 90, cacheRead: 800, cacheWrite: 0 };
  await writeFile(
    usageFile,
    [
      usageLine(minutesAgo(3), 0.12, { adapter: "codex", model: "gpt-6.2-sol", tokens, models: { "gpt-6.2-sol": tokens } }),
      usageLine(minutesAgo(2), 0, { adapter: "opencode", model: "my-provider/my-model", tokens, models: { "my-provider/my-model": tokens }, unpriced: true }),
    ]
      .map((run) => JSON.stringify(run))
      .join("\n") + "\n",
  );
  await page.goto("/settings/usage");
  const totals = page.getByRole("region", { name: "Totals" });
  await expect(totals).toContainText("Costabout $0.12");
  await expect(totals).toContainText("1 run with no price, not counted");
  const providers = totals.getByRole("listitem");
  await expect(providers.filter({ hasText: "Codex" })).toContainText("1 run · 1.3k tokens · about $0.12");
  await expect(providers.filter({ hasText: "OpenCode" })).toContainText("1 run · 1.3k tokens · Cost unknown");

  const runs = page.getByRole("table").getByRole("row");
  await expect(runs).toHaveCount(3);
  await expect(runs.nth(1)).toContainText("OpenCodemy-provider/my-model");
  await expect(runs.nth(1)).toContainText("Unknown");
  await expect(runs.nth(2)).toContainText("Codexgpt-6.2-sol");
  await expect(runs.nth(2)).toContainText("≈ $0.12");
});

test("the foot of the sidebar shows your plan and its nearest limit, and every limit while you point at it", { tag: ["@settings", "@home"] }, async ({ page }) => {
  await page.goto("/settings/appearance");
  const usage = tracker(page);
  // One quiet row: the limit of all models you are nearest to, not the one of a single model.
  await expect(usage).toHaveText("Claude MaxWeekly 70%");
  await usage.hover();
  await expect(usage).toContainText("engineer@example.com");
  const windows = usage.getByRole("listitem");
  await expect(windows).toHaveCount(3);
  await expect(windows.nth(0)).toContainText(/^5-hour · .*4%$/);
  await expect(windows.nth(2)).toContainText(/^Weekly Fable · .*100%/);

  // It goes when you leave, and the keyboard opens it too.
  await page.getByRole("main").hover();
  await expect(windows).toHaveCount(0);
  await usage.getByRole("button").focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(windows).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(windows).toHaveCount(0);

  // Shut, it is the AI's icon alone, and nothing rises from behind it.
  await page.getByRole("button", { name: "Hide side panel" }).click();
  await expect(usage.getByText("Claude Max")).toBeHidden();
  await usage.hover();
  await expect(page.locator('[data-slot="tooltip-content"]')).toContainText("AI: Claude Code");
  await expect(windows).toHaveCount(0);
});

test("with an API key the foot of the sidebar shows what today and this month cost, and before the AI is set up it offers to", { tag: ["@settings", "@home"] }, async ({ page }) => {
  await changeSettings({ provider: { kind: "api-key" } });
  await writeFile(usageFile, `${JSON.stringify(usageLine(minutesAgo(2), 0.5, { adapter: "api-key", usdExact: true }))}\n`);
  await page.goto("/settings/appearance");
  await expect(tracker(page)).toHaveText("API keyToday $0.50");
  await tracker(page).hover();
  await expect(tracker(page)).toContainText("Today$0.50");
  await expect(tracker(page)).toContainText("This month$0.50");
  await expect(tracker(page).getByRole("meter")).toHaveCount(0);

  await changeSettings({ provider: null });
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "AI: Set up AI" })).toHaveText("Set up AI");
  await expect(tracker(page)).toHaveCount(0);
});
