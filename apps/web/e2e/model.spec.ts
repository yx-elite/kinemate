import { execFileSync } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { secondHelper, standInPids, testMachines } from "../playwright.config";
import { ask, choose, freshLine, openAndBuild } from "./helpers";

const line = freshLine("model");
const conveyor = path.join(testMachines, "test-conveyor.step");
const parts = (page: Page) => page.getByRole("region", { name: "Parts tree" });

test.beforeAll(() => {
  // Built from code with its answer key, so no customer file is needed.
  execFileSync("uv", ["run", "kinemate-make-test-machine", "conveyor", "--out", testMachines], { cwd: path.resolve("..", ".."), stdio: "inherit" });
});

test("shows the parts tree of an imported STEP file within 10 s, with every part of the truth file", async ({ page }) => {
  const truth = JSON.parse(await readFile(path.join(testMachines, "test-conveyor.truth.json"), "utf8"));
  await openAndBuild(page, line.workspace.id);
  await choose(page, conveyor);
  await expect(page.getByText("Imported as rev01")).toBeVisible({ timeout: 30_000 });
  const imported = Date.now();

  await page.getByRole("link", { name: "Model" }).click();
  // Python starting up on a slow test computer is part of the 10 s.
  await expect(parts(page)).toBeVisible({ timeout: 10_000 });
  console.log(`Parts tree shown ${Date.now() - imported} ms after the import ended.`);
  await expect(parts(page).getByText(String(truth.counts.leafInstances), { exact: true })).toBeVisible();

  const tree = parts(page).getByRole("list");
  await expect(tree.getByRole("listitem").first()).toHaveText(truth.name);
  await tree.getByRole("button", { name: /^Pallet \(SUB\)/ }).click();
  await expect(tree.getByRole("listitem", { name: /^Pallet \(SUB\):6/ })).toBeVisible();
  // The arrow label sits inside each belt module. Close the pallets so its row has room.
  await tree.getByRole("button", { name: /^Pallet \(SUB\)/ }).first().click();
  await tree.getByRole("button", { name: /^Belt Module \(SUB\) ×2/ }).click();
  await tree.getByRole("button", { name: "Belt Module (SUB):1" }).click();
  for (const name of truth.specialNames as string[]) await expect(tree.getByText(`${name}:1`, { exact: true })).toBeVisible();
  await expect(page.getByRole("main").getByRole("status")).toContainText("3D model on its way");

  // On a phone the tree is a drawer, which Escape closes.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(parts(page)).toBeHidden();
  const drawer = page.getByRole("dialog", { name: "Parts tree" });
  await page.getByRole("button", { name: /^Parts/ }).click();
  await expect(drawer.getByRole("listitem").first()).toHaveText(truth.name);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
});

test("a module with no STEP file says where to import one", async ({ page }) => {
  await page.goto(`/workspaces/${line.workspace.id}/modules/infeed/model`);
  await expect(page.getByRole("main").getByRole("status")).toContainText("No STEP file yet");
  await page.getByRole("link", { name: "Go to Overview" }).click();
  await expect(page.getByRole("region", { name: "Source files" })).toBeVisible();
});

test("Cancel during the scan stops the worker and every program it started", async ({ browser }) => {
  await rm(standInPids, { force: true });
  // The stand-in worker of the second helper hangs on a file that asks it to.
  const file = path.join(line.parent, "hangs.step");
  await writeFile(file, "ISO-10303-21;\nHEADER;\n/* stand-in: hang */\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n");
  await ask(secondHelper, "workspaces/open", { path: line.workspace.path });
  const page = await (await browser.newContext({ baseURL: secondHelper })).newPage();
  await openAndBuild(page, line.workspace.id);
  await choose(page, file);
  await expect(page.getByText("Imported as rev01")).toBeVisible();

  // Asked for less motion, so the scan's bar of unknown length stands still, checked below.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("link", { name: "Model" }).click();
  const processing = page.getByRole("region", { name: "Processing" });
  await expect(processing).toContainText("Reading the parts tree");
  await expect.poll(() => readFile(standInPids, "utf8").catch(() => ""), { timeout: 10_000 }).not.toBe("");
  const pids: number[] = JSON.parse(await readFile(standInPids, "utf8"));
  expect(pids.filter(running)).toEqual(pids);

  const bar = processing.getByRole("progressbar");
  const middle = await bar.boundingBox().then((box) => box && box.x + box.width / 3);
  const piece = () => bar.locator("div").boundingBox().then((box) => box?.x);
  await expect.poll(piece).toBeCloseTo(middle ?? NaN, 0);
  await page.waitForTimeout(500);
  expect(await piece()).toBeCloseTo(middle ?? NaN, 0);

  await processing.getByRole("button", { name: "Cancel" }).click();
  await expect(processing).toBeHidden();
  await expect.poll(() => pids.filter(running), { timeout: 10_000 }).toEqual([]);
  await expect(page.getByRole("button", { name: "Read the parts tree" })).toBeVisible();
});

function running(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
