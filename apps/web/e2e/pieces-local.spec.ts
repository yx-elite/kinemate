import { existsSync } from "node:fs";
import { mkdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { testWorkspaces } from "../playwright.config";
import { ModelFile, TreeFile } from "@kinemate/schema";
import { modulePaths } from "@kinemate/workspace";
import { importFresh, preview } from "./helpers";

// A real STEP file too big for a 16 GB Mac. CI never runs this (`pnpm e2e:local`).
const sample = path.resolve("..", "..", "private", "prototype", "samples", "kinemate-sample-40x.stp");
// Screenshots go here when it is set, to look at by hand.
const shots = process.env.KINEMATE_SHOTS;

/** Takes the page in light and dark, at the desk and on a phone. */
async function shoot(page: Page, name: string) {
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  for (const [size, viewport] of Object.entries({ desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } })) {
    await page.setViewportSize(viewport);
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      // A page busy drawing a big model can take a moment to change its colours.
      await page.waitForTimeout(1_500);
      await page.screenshot({ path: path.join(shots, `${name}-${size}-${colorScheme}.png`) });
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ colorScheme: "light" });
}

test("@local a file too big for this Mac goes piece by piece, with every part", { tag: ["@model"] }, async ({ page, baseURL }) => {
  test.skip(!existsSync(sample), `${sample} is not on this computer`);
  test.setTimeout(3_600_000);
  const parent = path.join(testWorkspaces, "pieces-local");
  try {
    const { workspace, imported } = await importFresh(page, baseURL!, parent, sample);
    await page.getByRole("link", { name: "Model" }).click();

    // The card says piece by piece and why, then counts the pieces.
    const processing = page.getByRole("region", { name: "Processing" }).filter({ hasText: "Processing rev01" });
    await expect(processing).toContainText(/This file needs about \d+ GB of memory and this computer has \d+ GB\./, { timeout: 600_000 });
    await expect(processing).toContainText(/Piece by piece · 1 of \d+/, { timeout: 600_000 });
    await shoot(page, "card");

    await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 3_000_000 });
    const took = Date.now() - imported;
    await page.waitForTimeout(1_000);
    await shoot(page, "model");

    const cache = modulePaths(workspace.path, "infeed").revisionCache("rev01");
    const model = ModelFile.parse(JSON.parse(await readFile(cache.model, "utf8")));
    const tree = TreeFile.parse(JSON.parse(await readFile(cache.tree, "utf8")));
    const steps = Object.entries(model.seconds).map(([step, seconds]) => `${step} ${seconds.toFixed(1)} s`);
    console.log(`40x sample: done ${took} ms after the import ended; ${model.counts.parts} parts, ${model.counts.triangles} triangles; peak ${(model.peakMemory / 1e9).toFixed(2)} GB; ${steps.join(", ")}.`);
    expect(model.mode).toBe("pieces");
    expect(model.counts.parts).toBe(tree.nodes.filter((node) => node.kind === "part").length);
    expect(model.peakMemory).toBeLessThanOrEqual(0.8 * os.totalmem());
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
