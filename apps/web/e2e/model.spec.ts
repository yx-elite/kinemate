import { execFileSync } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { secondHelper, standInPids, testMachines } from "../playwright.config";
import { ask, choose, freshLine, openAndBuild, sourceCard } from "./helpers";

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

  // Processing went on in the background, and the part list holds every part of the truth file.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(sourceCard(page).getByRole("status").filter({ hasText: "Ready" })).toHaveText(`Ready · ${truth.counts.leafInstances} parts`, { timeout: 30_000 });
});

test("a module with no STEP file says where to import one", async ({ page }) => {
  await page.goto(`/workspaces/${line.workspace.id}/modules/infeed/model`);
  await expect(page.getByRole("main").getByRole("status")).toContainText("No STEP file yet");
  await page.getByRole("link", { name: "Go to Overview" }).click();
  await expect(page.getByRole("region", { name: "Source files" })).toBeVisible();
});

/** Imports a small STEP file into a fresh module on the second helper, whose stand-in worker does what the file asks: "hang" or "crash". */
async function importOnSecond(browser: Browser, mode: string): Promise<Page> {
  const file = path.join(line.parent, `${mode}.step`);
  await writeFile(file, `ISO-10303-21;\nHEADER;\n/* stand-in: ${mode} */\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n`);
  await ask(secondHelper, "workspaces/open", { path: line.workspace.path });
  const page = await (await browser.newContext({ baseURL: secondHelper })).newPage();
  await openAndBuild(page, line.workspace.id);
  await choose(page, file);
  await expect(page.getByText("Imported as rev01")).toBeVisible();
  return page;
}

test("Cancel stops the worker and every program it started", async ({ browser }) => {
  await rm(standInPids, { force: true });
  const page = await importOnSecond(browser, "hang");

  // Asked for less motion, so the scan's bar of unknown length stands still, checked below.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("link", { name: "Model" }).click();
  const processing = page.getByRole("region", { name: "Processing" });
  await expect(processing).toContainText("Reading the parts tree of rev01");
  await expect.poll(() => readFile(standInPids, "utf8").catch(() => ""), { timeout: 10_000 }).not.toBe("");
  const pids: number[] = JSON.parse(await readFile(standInPids, "utf8"));
  expect(pids.filter(running)).toEqual(pids);

  const bar = processing.getByRole("progressbar");
  const middle = await bar.boundingBox().then((box) => box && box.x + box.width / 3);
  const piece = () => bar.locator("div").boundingBox().then((box) => box?.x);
  await expect.poll(piece).toBeCloseTo(middle ?? NaN, 0);
  await page.waitForTimeout(500);
  expect(await piece()).toBeCloseTo(middle ?? NaN, 0);

  // The scan first, then the processing that waited behind it.
  await processing.getByRole("button", { name: "Cancel" }).click();
  const next = processing.filter({ hasText: "Processing rev01" });
  await expect(next.getByRole("listitem").filter({ hasText: "Reading the file" })).toHaveAttribute("aria-current", "step");
  await next.getByRole("button", { name: "Cancel" }).click();
  // With less motion the new card doesn't slide in, so this click can come while the scan's card
  // still fades out. Both cards are then on the page for a moment.
  await expect(processing).toHaveCount(0);
  await expect.poll(() => pids.filter(running), { timeout: 10_000 }).toEqual([]);
  await expect(page.getByRole("button", { name: "Read the parts tree" })).toBeVisible();
});

test("a crash shows on the revision row, and Details shows the worker's log", async ({ browser }) => {
  const page = await importOnSecond(browser, "crash");
  const row = sourceCard(page).getByRole("status").filter({ hasText: "stopped unexpectedly" });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.getByRole("button", { name: "Details" }).click();
  await expect(page.getByRole("dialog")).toContainText("stand-in: crashing on purpose");
  await page.keyboard.press("Escape");
  await expect(row.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("a teammate sees the processing on the builder's computer, with no Cancel", async ({ browser, page }) => {
  const builder = await importOnSecond(browser, "hang");
  await expect(builder.getByRole("region", { name: "Processing" })).toBeVisible();

  await page.goto(`/workspaces/${line.workspace.id}/modules/infeed`);
  const processing = page.getByRole("region", { name: "Processing" });
  await expect(processing).toContainText("Engineer B's computer is", { timeout: 10_000 });
  await expect(sourceCard(page).getByRole("status").filter({ hasText: "Engineer B's computer is" })).toBeVisible();
  await expect(sourceCard(page).getByRole("button", { name: "Cancel" })).toHaveCount(0);

  // Stopping building stops the job, so the teammate's screen no longer shows it.
  await builder.getByRole("main").getByRole("button", { name: /^Building:/ }).click();
  await builder.getByRole("menuitem", { name: "Stop building" }).click();
  await expect(processing).toBeHidden({ timeout: 10_000 });
});

function running(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
