import { execFileSync } from "node:child_process";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { testMachines, testWorkspaces } from "../playwright.config";
import { drawnCopies, readModel, worldBox } from "@kinemate/geometry/read-model";
import { MAY_USE, NEEDS_BASE, NEEDS_PER_STEP_BYTE } from "@kinemate/geometry/memory";
import { stopProgram, startProgram, type StartedProgram } from "@kinemate/programs";
import { ModelFile } from "@kinemate/schema";
import { modulePaths } from "@kinemate/workspace";
import { choose, closeWindows, makeLine, openAndBuild, preview, ready, stillModel } from "./helpers";

// A third helper with the real worker, on a pretend computer too small for the test conveyor, so
// it goes piece by piece. Its memory comes from the conveyor's size, so it never needs updating.
const port = 3120;
const smallHelper = `http://127.0.0.1:${port}`;
const smallHome = path.resolve(".cache", "e2e-home-small");
const conveyor = path.join(testMachines, "test-conveyor.step");
const parent = path.join(testWorkspaces, "pieces");
let smallServer: StartedProgram | undefined;

test.beforeAll(async () => {
  test.setTimeout(120_000);
  execFileSync("uv", ["run", "kinemate-make-test-machine", "conveyor", "--out", testMachines], { cwd: path.resolve("..", ".."), stdio: "inherit" });
  // Each piece may hold about 60% of the file, so it needs about two.
  const most = 0.6 * (await stat(conveyor)).size;
  const memoryGb = (NEEDS_PER_STEP_BYTE * most + NEEDS_BASE) / MAY_USE / 1024 ** 3;
  await rm(smallHome, { recursive: true, force: true });
  await mkdir(smallHome, { recursive: true });
  await writeFile(path.join(smallHome, "settings.json"), JSON.stringify({ format: 1, provider: null, defaultFolder: null, theme: "system", recentWorkspaces: [], welcomed: true }));
  // Node runs Next.js straight, because Windows can't start `pnpm` without a shell.
  const next = path.resolve("node_modules", "next", "dist", "bin", "next");
  smallServer = await startProgram(process.execPath, [next, "start", "-H", "127.0.0.1", "--port", String(port)], {
    env: { ...process.env, KINEMATE_HOME: smallHome, KINEMATE_USER: "Engineer C", KINEMATE_COMPUTER: "Computer C", KINEMATE_MEMORY_GB: String(memoryGb) },
    errorLog: path.join(smallHome, "helper.log"),
  });
  await expect.poll(() => fetch(smallHelper).then((answer) => answer.ok, () => false), { timeout: 60_000 }).toBe(true);
});

test.afterEach(({ browser }) => closeWindows(browser));

test.afterAll(async () => {
  await stopProgram(smallServer?.child);
  await rm(parent, { recursive: true, force: true });
});

/** Imports the test conveyor into a new workspace on `helper`, waits until it is ready and returns the revision's cache paths and its drawn box on the Model page. */
async function importConveyor(browser: Browser, helper: string, folder: string, whilePiecing?: (page: Page) => Promise<void>) {
  const workspace = await makeLine(helper, path.join(parent, folder));
  const page = await (await browser.newContext({ baseURL: helper, viewport: { width: 1280, height: 800 } })).newPage();
  await openAndBuild(page, workspace.id, { helper });
  await choose(page, conveyor);
  await expect(page.getByText("Imported as rev01")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Model" }).click();
  await whilePiecing?.(page);
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 120_000 });
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(ready(page)).toBeVisible();
  await page.getByRole("link", { name: "Model" }).click();
  // The Overview has a preview too, and it is ready already: wait for the Model page's own, with
  // the full model on it and the parts card it is framed beside.
  await page.waitForURL(/\/model$/);
  await expect(preview(page)).toHaveAttribute("data-detail", "full", { timeout: 30_000 });
  await expect(page.getByRole("region", { name: "Parts tree" }).getByRole("list")).toBeVisible();
  const drawn = await stillModel(page);
  const cache = modulePaths(workspace.path, "infeed").revisionCache("rev01");
  const glb = await page.request.get(`${helper}/api/workspaces/${workspace.id}/modules/infeed/revisions/rev01/model/model.glb`);
  return { cache, copies: drawnCopies(await readModel(await glb.body())), drawn };
}

test("a file too big for this computer goes piece by piece by itself, and looks the same as a whole read", { tag: ["@model"] }, async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const whole = await importConveyor(browser, baseURL!, "whole");
  const pieces = await importConveyor(browser, smallHelper, "pieces", async (page) => {
    // The card says it goes piece by piece, and why.
    const processing = page.getByRole("region", { name: "Processing" }).filter({ hasText: "Processing rev01" });
    await expect(processing).toContainText("Piece by piece", { timeout: 30_000 });
    await expect(processing).toContainText(/This file needs about \d+ GB of memory and this computer has \d+ GB\./);
  });

  const model = ModelFile.parse(JSON.parse(await readFile(pieces.cache.model, "utf8")));
  expect(model.mode).toBe("pieces");
  // The cut-outs stay in this computer's local cache, one STEP file per piece.
  const steps = path.join(smallHome, "cache", "steps");
  const [sha256] = await readdir(steps);
  const cutOuts = (await readdir(path.join(steps, sha256, "pieces"))).filter((name) => name.endsWith(".step"));
  expect(cutOuts.length).toBeGreaterThan(1);

  // Every part once, each within 0.01 mm of the whole read.
  const byPath = new Map(whole.copies.map((copy) => [copy.path, worldBox(copy).flat()]));
  expect(pieces.copies.map((copy) => copy.path).sort()).toEqual([...byPath.keys()].sort());
  for (const copy of pieces.copies) worldBox(copy).flat().forEach((metres, axis) => expect(Math.abs(metres - byPath.get(copy.path)![axis])).toBeLessThan(0.00001));

  // And the preview draws it in the same place on the screen.
  for (const side of ["left", "top", "right", "bottom"] as const) expect(Math.abs(pieces.drawn[side] - whole.drawn[side]), `${side}: whole ${JSON.stringify(whole.drawn)}, pieces ${JSON.stringify(pieces.drawn)}`).toBeLessThanOrEqual(2);
});
