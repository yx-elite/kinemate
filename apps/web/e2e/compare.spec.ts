import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { MotionFile } from "@kinemate/schema";
import { expect, type Page, test } from "@playwright/test";
import { ask, choose, freshLine, openAndBuild, ready, sourceCard, stillBox, viewReady } from "./helpers";
import { machineFiles, makeMachine } from "./machines";
import { script } from "./motion-page";
import { freshAi } from "./provider";

// The compare page, with the test cell and the same cell after a designer's changes: a longer gantry beam and a
// gripper plate with a new shape, an arm drawn at the other end of its turn, a bracket that is gone and a new sensor.

const line = freshLine("compare");
const NAME = "Test Cell AC-450";
const found = { evidence: "Drawn so.", sure: "high" } as const;

/** What moves on the cell, by the names of its parts in the first file. */
const motion: MotionFile = {
  format: 1,
  belts: [],
  groups: [
    { ...found, id: "lift", name: "Gantry lift", kind: "slide", axis: [0, 0, 1], travel: 100, modelledAt: 100, parts: ["Lift Rod 10:1", "Lift Plate:1", "Gripper Body:1"].map((part) => `${NAME}/Gantry (SUB):1/Z Lift (SUB):1/${part}`) },
    { ...found, id: "clamp", name: "Swing clamp", kind: "turn", axis: [0, 0, 1], origin: [-140, 130, 20], travel: 90, modelledAt: 90, parts: ["Swing Arm 110:1", "Clamp Pad:1"].map((part) => `${NAME}/Swing Clamp (SUB):1/${part}`) },
    { ...found, id: "pusher", name: "Pusher", kind: "slide", axis: [0, -1, 0], travel: 80, modelledAt: 0, parts: ["Pusher Rod 12:1", "Pusher Plate:1"].map((part) => `${NAME}/Pusher Unit (SUB):1/${part}`) },
  ],
  stations: [],
  steps: [],
};

test.beforeAll(() => {
  makeMachine("cell");
  makeMachine("cell-rev02");
});

freshAi();

const view = (page: Page) => page.getByRole("img", { name: "3D view of rev01 and rev02" });

/** Imports the cell, gives it its motion, imports the changed cell, which then waits, and opens the compare page. */
async function openCompare(page: Page) {
  test.setTimeout(120_000);
  await openAndBuild(page, line.workspace.id);
  await choose(page, machineFiles("cell").step);
  await expect(ready(page)).toBeVisible({ timeout: 60_000 });
  await writeFile(path.join(line.workspace.path, "modules", "infeed", "motion.json"), JSON.stringify(motion));
  await choose(page, machineFiles("cell-rev02").step);
  await expect(page.getByText("Imported rev02. The module stays on rev01.")).toBeVisible();
  await sourceCard(page).getByRole("link", { name: "Compare" }).click({ timeout: 60_000 });
  await viewReady(view(page));
}

const list = (page: Page) => page.getByRole("region", { name: "Changes", exact: true });
const row = (page: Page, name: string | RegExp) => list(page).getByRole("listitem").getByRole("button", { name });
const card = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
/** The words of the dimensions on the machine. */
const dimensions = (page: Page) => page.locator("svg text");

/** The share of the pixels of two pictures that you would see change. */
const changed = (page: Page, a: Buffer, b: Buffer) =>
  page.evaluate(
    async (pictures) => {
      const [before, after] = await Promise.all(
        pictures.map(async (png) => {
          const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
          const canvas = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
          canvas.drawImage(image, 0, 0);
          return canvas.getImageData(0, 0, image.width, image.height).data;
        }),
      );
      let count = 0;
      for (let at = 0; at < before.length; at += 4) if (Math.abs(before[at] - after[at]) + Math.abs(before[at + 1] - after[at + 1]) + Math.abs(before[at + 2] - after[at + 2]) > 30) count++;
      return count / (before.length / 4);
    },
    [a.toString("base64"), b.toString("base64")],
  );

test("the compare page shows each change in the list, in its card and on the machine, updates the module with your answers, and later shows the two files again, only to look at", { tag: ["@model", "@versions"] }, async ({ page }) => {
  await openCompare(page);
  await expect(page.getByText("No change selected")).toBeHidden();

  // One change: what became of it, and its old and new length on the machine.
  await row(page, "Gantry Beam 900").click();
  await expect(card(page, "Gantry Beam 900")).toContainText("50 mm longer");
  await expect(card(page, "Gantry Beam 900")).toContainText("3 of 5");
  await expect(dimensions(page)).toHaveText(["900 mm", "was 850 mm"]);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(card(page, "Infeed Nest and 1 more")).toContainText("Moved 30 mm left");
  await expect(dimensions(page)).toHaveText(["30 mm"]);

  // The slider's line stands where you left it, also for the keyboard, after you looked at the files another way.
  const divider = page.getByRole("slider", { name: "Line between rev01 and rev02" });
  await page.getByRole("radio", { name: "Slider" }).click();
  await divider.press("End");
  await expect(divider).toHaveAttribute("aria-valuenow", "100");
  await page.getByRole("radio", { name: "Overlay" }).click();
  await expect(divider).toHaveCount(0);
  await page.getByRole("radio", { name: "Slider" }).click();
  await expect(divider).toHaveAttribute("aria-valuenow", "100");
  await divider.press("ArrowLeft");
  await expect(divider).toHaveAttribute("aria-valuenow", "98");

  // A sum leaves only its own kind, and every question.
  const added = list(page).getByRole("group", { name: "Show only" }).getByRole("button", { name: "Added" });
  await added.click();
  await expect(list(page).getByRole("listitem")).toHaveCount(5);
  await expect(row(page, "Part Sensor M12")).toBeVisible();
  await expect(page.getByText("No change selected")).toBeVisible();
  await expect(dimensions(page)).toHaveCount(0);
  await added.click();
  await expect(list(page).getByRole("listitem")).toHaveCount(9);

  // As after a driver starts again, the browser takes the graphics chip away and gives it back empty: the same picture comes back, with its light and shadows.
  const shown = () => view(page).screenshot({ animations: "disabled" });
  let before = await shown();
  await expect
    .poll(async () => {
      const last = before;
      return (before = await shown()).equals(last);
    })
    .toBe(true);
  await page.evaluate(async () => {
    const chips = [...document.querySelectorAll("canvas")].flatMap((canvas) => canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context") ?? []);
    for (const chip of chips) chip.loseContext();
    // The browser takes a moment to say so, and gives back only what it said was lost.
    await new Promise((resolve) => setTimeout(resolve, 200));
    for (const chip of chips) chip.restoreContext();
  });
  // The edges of the machine may come out a little different on a fresh chip. With nothing drawn, a third of the picture changes.
  await expect.poll(async () => changed(page, before, await shown()), { timeout: 15_000 }).toBeLessThan(0.002);

  // An answer in the card is the same in the table under Side by side.
  await row(page, "Swing clamp").click();
  await expect(card(page, "Swing clamp").getByRole("radio", { name: "Same motion" })).toBeChecked();
  await card(page, "Swing clamp").getByRole("radio", { name: "Move with the drawing" }).click();
  await expect(row(page, "Swing clamp")).toContainText("Move with the drawing");
  await page.getByRole("radio", { name: "Side by side" }).click();
  await expect(list(page).getByRole("button", { name: "Swing clamp: Move with the drawing" })).toBeVisible();

  await page.getByRole("button", { name: "Update to rev02" }).click();
  const dialog = page.getByRole("dialog", { name: "Update to rev02" });
  await expect(dialog).toContainText("Move with the drawing");
  await dialog.getByRole("button", { name: "Update to rev02" }).click();
  await page.waitForURL(/view=motion$/);
  await expect(page.getByText("Updated to rev02. Your work from before is v001.")).toBeVisible();
  const saved = JSON.parse(await readFile(path.join(line.workspace.path, "modules", "infeed", "current.json"), "utf8"));
  expect(saved.revision).toBe("rev02");

  // The older version leads to its file beside the one in use. What was a question is a change now, and there is nothing to update.
  await page.goto(`/workspaces/${line.workspace.id}/modules/infeed/versions`);
  await page.getByRole("link", { name: "Compare v001" }).click();
  await viewReady(view(page));
  await expect(row(page, "Swing Arm 110 and 1 more")).toBeVisible();
  await expect(list(page)).not.toContainText("To check");
  await expect(page.getByRole("button", { name: "Update to rev02" })).toHaveCount(0);
  // Choosing the file of the other place swaps the two.
  await page.getByRole("button", { name: "Before: rev01" }).click();
  await page.getByRole("menuitem", { name: /^rev02/ }).click();
  await viewReady(page.getByRole("img", { name: "3D view of rev02 and rev01" }));
});

test("Kinora answers one question of the compare page: her answer waits for your Accept, a stop leaves yours, and without an AI there is only the way to one", { tag: ["@model", "@versions", "@chat"] }, async ({ page }) => {
  await openCompare(page);
  const swing = card(page, "Swing clamp");
  const note = swing.getByRole("region", { name: "Kinora's answer" });
  const ask = swing.getByRole("button", { name: "Ask Kinora", exact: true });
  const chosen = (name: string) => expect(swing.getByRole("radio", { name })).toBeChecked();

  // No AI yet: only the way to one, which opens over the machine.
  await row(page, "Swing clamp").click();
  await expect(ask).toHaveCount(0);
  await swing.getByRole("button", { name: "Connect an AI to ask Kinora" }).click();
  await page.getByRole("dialog", { name: "Which AI runs Kinora?" }).getByRole("button", { name: "Use Claude Code" }).click();
  await expect(ask).toBeEnabled();
  await script([{ hang: true }]);
  await ask.click();
  await expect(note).toContainText("Kinora is checking the change");
  await note.getByRole("button", { name: "Stop" }).click();
  await expect(ask).toBeEnabled();

  const why = "The clamp's bracket is mounted the other way round.";
  await script([{ call: "answer_question", args: { answer: "moved", why } }]);
  await ask.click();
  // A whole run of Kinora's, as in `runDone`.
  await expect(note).toContainText("Kinora suggests", { timeout: 20_000 });
  await expect(note).toContainText(why);
  await chosen("Same motion");
  // A reload keeps what she said.
  await page.reload();
  await viewReady(view(page));
  await row(page, "Swing clamp").click();
  await note.getByRole("button", { name: "Accept" }).click();
  await expect(note).toContainText("Accepted");
  await chosen("Move with the drawing");
  await expect(row(page, "Swing clamp")).toContainText("Move with the drawing");
});

test("the compare page's panels stand where the layout says, and on a phone the list is a drawer", { tag: ["@model"] }, async ({ page, baseURL }) => {
  await openCompare(page);
  /** How far the list stands from the left edge of the 3D view, and the card from its right edge. */
  const margins = async () => {
    const [stage, left, right] = [(await view(page).boundingBox())!, await stillBox(list(page)), await stillBox(card(page, "Gantry Beam 900"))];
    return [left.x - stage.x, stage.x + stage.width - right.x - right.width].map(Math.round);
  };
  await row(page, "Gantry Beam 900").click();
  expect(await margins()).toEqual([0, 0]);

  // Floating: two cards, away from the edges.
  await ask(baseURL!, "settings", { panels: { left: [], right: [], float: ["parts", "details", "chat"] } });
  await page.reload();
  await viewReady(view(page));
  await row(page, "Gantry Beam 900").click();
  expect(await margins()).toEqual([12, 12]);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(list(page)).toBeHidden();
  await page.getByRole("button", { name: "Changes" }).click();
  const drawer = page.getByRole("dialog", { name: "Changes" });
  await drawer.getByRole("button", { name: "Infeed Nest and 1 more" }).click();
  await expect(drawer).toBeHidden();
  await expect(card(page, "Infeed Nest and 1 more")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Update to rev02" })).toBeInViewport({ ratio: 1 });
});
