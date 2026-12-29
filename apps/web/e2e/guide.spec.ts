import { expect, type Page, test } from "@playwright/test";
import { freshLine } from "./helpers";
import { makeConveyor, openMotion } from "./motion-page";
import { changeSettings, readSettings } from "./provider";

// The getting-started guide on a machine of your own. The sample's download and its recorded run have unit tests
// (packages/library, ai-runs-recorded.test.ts): they need no page.

const line = freshLine("guide");

test.beforeAll(() => makeConveyor());
test.afterEach(() => changeSettings({ guide: null }));

const guideCard = (page: Page) => page.getByRole("region", { name: "Getting started" });
/** Clicks the thing the guide points at, once its card says `words`. */
async function follow(page: Page, words: string) {
  await expect(guideCard(page)).toContainText(words);
  await page.locator("[data-guide-on]").click();
}

test("the guide points at the next button, offers its lessons at the end, and goes once you hide it", { tag: ["@guide"] }, async ({ page }) => {
  await openMotion(page, line.workspace.id);
  await changeSettings({ guide: { workspaceId: line.workspace.id, moduleId: "infeed", done: [], hidden: false } });
  await page.reload();

  // The first step begins wherever you are.
  const { origin } = new URL(page.url());
  await page.goto(`${origin}/workspaces/${line.workspace.id}/modules/infeed/model`);
  await expect(guideCard(page)).toContainText("Drag to turn it");
  await guideCard(page).getByRole("button", { name: "Next" }).click();
  await follow(page, "Open Motion.");
  await expect(guideCard(page)).toContainText("needs an AI to find the motion");
  // With no motion there is nothing to play or approve, and your own machine has no second file.
  await guideCard(page).getByRole("button", { name: "Skip" }).click();
  await follow(page, "Send one file");
  await page.keyboard.press("Escape");

  // Its list opens by itself, with the lessons to pick from.
  const list = page.getByRole("dialog", { name: "Getting started" });
  await expect(list.getByRole("heading", { name: "You are ready" })).toBeVisible();
  await list.getByRole("link", { name: "Save a version" }).click();
  await follow(page, "Open this menu");
  await follow(page, "Select Save version");
  await follow(page, "Add a short note");
  await expect(page.getByText("Saved as v001")).toBeVisible();
  await expect(list).toBeVisible();

  // Hidden, it is gone, also after a reload. Your menu starts it again.
  await list.getByRole("button", { name: "Hide guide" }).click();
  await expect(page.getByRole("button", { name: /^Getting started/ })).toHaveCount(0);
  await expect.poll(async () => (await readSettings()).guide?.hidden).toBe(true);
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Getting started/ })).toHaveCount(0);
});

test("with no internet the sample machine says what it needs", { tag: ["@guide", "@welcome"] }, async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Your profile and settings" }).click();
  await page.getByRole("menuitem", { name: "Getting started" }).click();
  const start = page.getByRole("dialog", { name: "Getting started" });
  await expect(start.getByText("Connect to the internet to download it.")).toBeVisible();
  await expect(start.getByRole("button", { name: "Start guide" })).toBeDisabled();
});
