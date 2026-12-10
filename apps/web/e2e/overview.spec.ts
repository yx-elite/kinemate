import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { PartsFile } from "@kinemate/schema";
import { modulePaths } from "@kinemate/workspace";
import { testMachines } from "../playwright.config";
import { freshLine, openAndBuild, preview, ready } from "./helpers";

const line = freshLine("overview");
const conveyor = path.join(testMachines, "test-conveyor.step");

test.beforeAll(() => {
  // Built from code with its answer key, so no customer file is needed.
  execFileSync("uv", ["run", "kinemate-make-test-machine", "conveyor", "--out", testMachines], { cwd: path.resolve("..", ".."), stdio: "inherit" });
});

test("the Overview shows the processed machine turning, its numbers, and opens it in 3D", async ({ page }) => {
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
  await expect(facts.getByText(truth.counts.leafInstances.toLocaleString(), { exact: true })).toBeVisible();
  // The size is the box around every placed part, in whole mm.
  const { parts } = PartsFile.parse(JSON.parse(await readFile(modulePaths(line.workspace.path, "infeed").revisionCache("rev01").parts, "utf8")));
  const size = [0, 1, 2].map((axis) => Math.round(Math.max(...parts.map((part) => part.box[1][axis]!)) - Math.min(...parts.map((part) => part.box[0][axis]!))).toLocaleString());
  await expect(facts.getByText(size.join(" × "), { exact: true })).toBeVisible();

  // It turns by itself: the picture changes while nobody touches it. Where the browser draws 3D
  // without a graphics chip, as on the CI machines, it stays still, so drawing never keeps the
  // processor busy.
  // A picture of the middle of the preview, where only the model shows: clear of the lines of text
  // over its edges and of the toast in the corner. The fade-in is left out too.
  const whole = (await preview(page).boundingBox())!;
  const middle = { x: whole.x + whole.width / 4, y: whole.y + whole.height / 4, width: whole.width / 2, height: whole.height / 2 };
  const picture = () => page.screenshot({ clip: middle, animations: "disabled" });
  if ((await preview(page).getAttribute("data-turning")) === "true") {
    const first = await picture();
    await expect.poll(async () => (await picture()).equals(first), { timeout: 10_000 }).toBe(false);
  } else {
    // Two pictures a second apart are the same.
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
  }

  await page.getByRole("link", { name: "Open rev01 in 3D" }).click();
  await expect(page).toHaveURL(/\/modules\/infeed\/model\?revision=rev01$/);
});
