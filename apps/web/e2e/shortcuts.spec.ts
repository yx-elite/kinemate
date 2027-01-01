import { writeFile } from "node:fs/promises";
import { mergeProposal, Proposal } from "@kinemate/schema";
import { modulePaths } from "@kinemate/workspace";
import { expect, type Page, test } from "@playwright/test";
import { freshLine } from "./helpers";
import { makeConveyor } from "./machines";
import { openMotion, proposal } from "./motion-page";

// The shortcuts panel and the keys that work on every page. Every shortcut is in src/lib/shortcuts.ts.

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const panel = (page: Page) => page.getByRole("dialog", { name: "Keyboard shortcuts" });

/** Presses "?" until the panel is up: the first press can come before the page hears keys. A press while it is up does nothing. */
async function openPanel(page: Page) {
  await expect(async () => {
    await page.keyboard.press("?");
    await expect(panel(page)).toBeVisible({ timeout: 1_000 });
  }).toPass();
}

test("? opens the shortcuts panel with Windows' words, never while you type, and Search leads to it", { tag: ["@home", "@settings"] }, async ({ page }) => {
  await page.goto("/");
  await openPanel(page);
  await expect(panel(page)).toContainText("These work on every page.");
  const everywhere = panel(page).getByRole("region", { name: "Everywhere" });
  for (const row of ["Keyboard shortcuts?", "SearchCtrl+K", "SettingsCtrl+,", "Show or hide the side panelCtrl+\\"]) await expect(everywhere).toContainText(row);
  // Home has no shortcuts of its own, and only the desktop app has tabs.
  await expect(panel(page).getByRole("region")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();

  // In a field "?" is only a sign. Search has its own way to the panel.
  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog", { name: "Quick search" });
  await search.getByRole("combobox").press("?");
  await expect(search.getByRole("combobox")).toHaveValue("?");
  await expect(panel(page)).toBeHidden();
  await search.getByRole("button", { name: "Keyboard shortcuts" }).click();
  await expect(panel(page)).toBeVisible();
  await expect(search).toBeHidden();
});

test("on a Mac the keys are signs, in the panel and in your menu", { tag: ["@home", "@settings"] }, async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, userAgent: MAC });
  const page = await context.newPage();
  await page.goto("/");
  await page.getByRole("button", { name: "Your profile and settings" }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Settings" })).toContainText("⌘,");
  await menu.getByRole("menuitem", { name: "Keyboard shortcuts" }).click();
  const everywhere = panel(page).getByRole("region", { name: "Everywhere" });
  await expect(everywhere).toContainText("Search⌘K");
  await expect(everywhere).toContainText("Show or hide the side panel⌘\\");
  // A sign is drawn, never a letter of a font, so every sign is as tall as the letters beside it.
  await expect(everywhere.locator("kbd svg").first()).toBeVisible();
  await context.close();
});

test("Ctrl+\\ hides the side panel and shows it again, and its button says so", { tag: ["@home"] }, async ({ page }) => {
  await page.goto("/");
  const side = page.getByRole("complementary", { name: "Side panel" });
  const hide = page.getByRole("button", { name: "Hide side panel" });
  await expect(side).toBeVisible();
  await hide.hover();
  await expect(page.locator('[data-slot="tooltip-content"]')).toHaveText("Hide side panelCtrl+\\");
  await page.keyboard.press("Control+Backslash");
  await expect(page.getByRole("button", { name: "Show side panel" })).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Control+Backslash");
  await expect(hide).toHaveAttribute("aria-expanded", "true");
  await expect(side).toBeVisible();
});

test.describe("on the Motion page of a narrow window", () => {
  const line = freshLine("narrow-keys");
  test.beforeAll(makeConveyor);

  test("Space plays and ? opens the shortcuts while the chat is shut, and neither does behind an open dialog", { tag: ["@motion", "@chat"] }, async ({ page }) => {
    await openMotion(page, line.workspace.id);
    await writeFile(modulePaths(line.workspace.path, "infeed").motion, JSON.stringify(mergeProposal(null, "p001", Proposal.parse(await proposal()))));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    const play = page.getByRole("button", { name: "Play", exact: true });
    const pause = page.getByRole("button", { name: "Pause", exact: true });
    await expect(play).toBeVisible();

    await openPanel(page);
    // The page behind an open window hears no key of its own.
    await page.keyboard.press(" ");
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
    await expect(play).toBeVisible();

    // The same behind the chat, which is a drawer here. The focus is taken out of its box, where the keys would be typing.
    await page.getByRole("button", { name: "Chat", exact: true }).click();
    const chat = page.getByRole("dialog", { name: "Chat" });
    await expect(chat).toBeVisible();
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press(" ");
    await page.keyboard.press("?");
    await expect(panel(page)).toBeHidden();
    await chat.getByRole("button", { name: "Close chat" }).click();
    await expect(chat).toBeHidden();
    await expect(play).toBeVisible();

    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press(" ");
    await expect(pause).toBeVisible();
    await page.keyboard.press(" ");
    await expect(play).toBeVisible();
  });
});
