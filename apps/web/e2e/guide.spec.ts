import { expect, type Page, test } from "@playwright/test";
import { freshLine, modelUrl, stillBox } from "./helpers";
import { makeConveyor } from "./machines";
import { openMotion } from "./motion-page";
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
  await page.goto(`${origin}${modelUrl(line.workspace.id)}`);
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

test("in a narrow window the guide's list opens by itself at its end too", { tag: ["@guide"] }, async ({ page }) => {
  await openMotion(page, line.workspace.id);
  await changeSettings({ guide: { workspaceId: line.workspace.id, moduleId: "infeed", done: ["look", "motion", "play", "time"], hidden: false } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await follow(page, "Send one file");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Getting started" }).getByRole("heading", { name: "You are ready" })).toBeVisible();
});

test("the guide's card is away while a dialog is open that its place is not in, and stands under an open menu", { tag: ["@guide", "@sharing"] }, async ({ page }) => {
  await openMotion(page, line.workspace.id);
  // It opens the 3D view twice more.
  test.setTimeout(120_000);
  const guide = { workspaceId: line.workspace.id, moduleId: "infeed", done: [], hidden: false };
  const { origin } = new URL(page.url());
  /** Opens the Model page with the guide at another step. */
  const openAt = async (step: object) => {
    await changeSettings({ guide: { ...guide, ...step } });
    await page.goto(`${origin}${modelUrl(line.workspace.id)}`);
  };
  // By its class: an open dialog takes the rest of the page away from screen readers, and so from roles, also a card that lies over it.
  const card = page.locator(".guide-card");
  const ring = page.locator("[data-guide-on]");
  const share = page.getByRole("dialog", { name: "Share", exact: true });

  // The card and its ring go, and come back in the same place.
  await openAt({ done: ["look"] });
  await expect(card).toContainText("Open Motion.");
  const place = await stillBox(card);
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(share).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(ring).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(share).toHaveCount(0);
  await expect(ring).toHaveText("Motion");
  expect(await stillBox(card)).toEqual(place);

  // The builder's card opens over a corner of the guide's.
  await page.getByRole("button", { name: "Building: you", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "You are building" });
  await expect(menu).toBeVisible();
  await expect(card).toBeVisible();
  const [over, under] = [(await menu.boundingBox())!, (await card.boundingBox())!];
  const corner = { x: over.x + 12, y: Math.max(over.y, under.y) + 24 };
  expect(corner.x).toBeLessThan(under.x + under.width);
  await expect.poll(() => menu.evaluate((found, { x, y }) => found.contains(document.elementFromPoint(x, y)), corner)).toBe(true);

  // A step with its place in the dialog shows its card there.
  await openAt({ now: "video" });
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(card).toContainText("Select Video.");
  await expect(share.locator("[data-guide-on]")).toHaveText("Video");
  // A menu of the dialog has the place to itself.
  await share.getByRole("button", { name: /Shaded/ }).press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(card).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(card).toBeVisible();
});

test("with no internet the sample machine says what it needs", { tag: ["@guide", "@welcome"] }, async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Your profile and settings" }).click();
  await page.getByRole("menuitem", { name: "Getting started" }).click();
  const start = page.getByRole("dialog", { name: "Getting started" });
  await expect(start.getByText("Connect to the internet to download it.")).toBeVisible();
  await expect(start.getByRole("button", { name: "Start guide" })).toBeDisabled();
});
