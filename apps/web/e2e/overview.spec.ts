import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { PartsFile } from "@kinemate/schema";
import { modulePaths } from "@kinemate/workspace";
import { secondHelper, testMachines } from "../playwright.config";
import { ask, choose, freshLine, openAndBuild, preview, ready, reportGraphics, tile } from "./helpers";

const line = freshLine("overview");
const conveyor = path.join(testMachines, "test-conveyor.step");

test.beforeAll(() => {
  // Built from code with its answer key, so no customer file is needed.
  execFileSync("uv", ["run", "kinemate-make-test-machine", "conveyor", "--out", testMachines], { cwd: path.resolve("..", ".."), stdio: "inherit" });
});

/** What sways and runs the machine on its stage, and stands still where drawing would keep the processor busy. */
const live = (page: Page) => page.locator("[data-live]").filter({ has: preview(page) });

/** A picture of the middle of the preview, where only the model shows: clear of the lines of text over its edges and of the toast in the corner. The fade-in is left out too. */
async function middleOfPreview(page: Page) {
  const whole = (await preview(page).boundingBox())!;
  const middle = { x: whole.x + whole.width / 4, y: whole.y + whole.height / 4, width: whole.width / 2, height: whole.height / 2 };
  return () => page.screenshot({ clip: middle, animations: "disabled" });
}

test("the Overview shows the processed machine, its numbers, and opens it in 3D", { tag: ["@model"] }, async ({ page }) => {
  // Like the CI computers, with no graphics chip: there the model stands still, so drawing never
  // keeps the processor busy. The test below checks it turns where there is a chip.
  await reportGraphics(page, "SwiftShader");
  const truth = JSON.parse(await readFile(path.join(testMachines, "test-conveyor.truth.json"), "utf8"));
  await openAndBuild(page, line.workspace.id);
  await expect(page.getByRole("button", { name: "Import a STEP file" })).toBeEnabled();

  // Dropping the file on the empty place imports it, like the Import STEP button.
  const dropped = await page.evaluateHandle(async (bytes) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([Uint8Array.from(atob(bytes), (letter) => letter.charCodeAt(0))], "test-conveyor.step"));
    return transfer;
  }, (await readFile(conveyor)).toString("base64"));
  await page.getByRole("button", { name: "Import a STEP file" }).dispatchEvent("drop", { dataTransfer: dropped });
  await expect(ready(page)).toBeVisible({ timeout: 60_000 });
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });

  const facts = page.getByLabel("Model facts");
  await expect(facts).toContainText(`Parts${truth.counts.leafInstances.toLocaleString()} · `);
  // The size is the box around every placed part, in whole mm.
  const { parts } = PartsFile.parse(JSON.parse(await readFile(modulePaths(line.workspace.path, "infeed").revisionCache("rev01").parts, "utf8")));
  const size = [0, 1, 2].map((axis) => Math.round(Math.max(...parts.map((part) => part.box[1][axis]!)) - Math.min(...parts.map((part) => part.box[0][axis]!))).toLocaleString());
  await expect(facts.getByText(`${size.join(" × ")} mm`, { exact: true })).toBeVisible();
  // It has no motion yet, and the card says so in the place of its cycle.
  await expect(page.getByLabel("Motion facts")).toContainText("Cycle–");
  await expect(page.getByText("No motion yet")).toBeVisible();

  // Two pictures a second apart are the same.
  await expect(live(page)).toHaveAttribute("data-live", "false");
  const picture = await middleOfPreview(page);
  let before = await picture();
  await expect
    .poll(async () => {
      await page.waitForTimeout(1_000);
      const now = await picture();
      const same = now.equals(before);
      before = now;
      return same;
    }, { timeout: 10_000 })
    .toBe(true);

  await page.getByRole("link", { name: "Open rev01 in 3D" }).click();
  await expect(page).toHaveURL(/\/modules\/infeed\/model\?revision=rev01$/);

  // Its menu on the workspace's page goes straight to the 3D view too.
  await page.goto(`/workspaces/${line.workspace.id}`);
  await tile(page, "Infeed").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Open in 3D" }).click();
  await expect(page).toHaveURL(/\/modules\/infeed\/model$/);
});

test("where the browser has a graphics chip, the Overview's model turns by itself", { tag: ["@model"] }, async ({ browser }) => {
  // CI's computers have no graphics chip, and this test makes them draw the full picture, with its
  // shadow and reflections, on the processor. That is real work: 19 s until the model showed, once.
  test.setTimeout(60_000);
  // The second helper's stand-in worker makes a model of one cube in a moment.
  await ask(secondHelper, "workspaces/open", { path: line.workspace.path });
  const page = await (await browser.newContext({ baseURL: secondHelper })).newPage();
  await reportGraphics(page, "Test graphics chip");
  await openAndBuild(page, line.workspace.id, { helper: secondHelper });
  const cube = path.join(line.parent, "cube.step");
  await writeFile(cube, "ISO-10303-21;\nHEADER;\n/* stand-in: ok */\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n");
  await choose(page, cube);
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });

  // The picture changes while nobody touches it.
  await expect(live(page)).toHaveAttribute("data-live", "true");
  const picture = await middleOfPreview(page);
  const first = await picture();
  await expect.poll(async () => (await picture()).equals(first), { timeout: 10_000 }).toBe(false);
});
