import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { testWorkspaces } from "../playwright.config";
import { choose, makeLine, openAndBuild } from "./helpers";

// Real STEP files that only your Mac has. CI never runs these (`pnpm e2e:local`).
const samples = [
  { name: "conveyor sample", file: path.resolve("..", "..", "private", "prototype", "conveyor-sample.stp") },
  { name: "546 MB sample", file: path.resolve("..", "..", "private", "prototype", "samples", "kinemate-sample-10x.stp") },
];
const RUNS = 3;
const middle = (times: number[]) => [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];

for (const sample of samples) {
  test(`@local the parts tree of the ${sample.name} shows within seconds of its import`, async ({ page, baseURL }) => {
    test.skip(!existsSync(sample.file), `${sample.file} is not on this computer`);
    test.setTimeout(RUNS * 180_000);
    const parent = path.join(testWorkspaces, "model-local");
    const fromImport: number[] = [];
    const fromChoose: number[] = [];
    try {
      for (let run = 0; run < RUNS; run++) {
        // A fresh workspace each run, because the same file is never imported twice.
        const workspace = await makeLine(baseURL!, parent);
        await openAndBuild(page, workspace.id);
        const chosen = Date.now();
        await choose(page, sample.file);
        await expect(page.getByText("Imported as rev01")).toBeVisible({ timeout: 150_000 });
        const imported = Date.now();
        await page.getByRole("link", { name: "Model" }).click();
        await expect(page.getByRole("region", { name: "Parts tree" }).getByRole("listitem").first()).toBeVisible({ timeout: 10_000 });
        fromImport.push(Date.now() - imported);
        fromChoose.push(Date.now() - chosen);
      }
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
    console.log(`${sample.name}: tree shown ${middle(fromImport)} ms after the import ended, ${middle(fromChoose)} ms after the file was chosen (middle of ${fromImport.join(", ")} and ${fromChoose.join(", ")} ms).`);
    expect(middle(fromImport)).toBeLessThan(10_000);
  });
}
