import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { testMachines, testWorkspaces } from "../playwright.config";
import { importFresh, middle, shownOnModelPage, sourceCard } from "./helpers";

// Opening a processed module, with the Mac's own graphics. A test browser's software graphics add
// about 1 s to drawing the preview, which no person sees. CI never runs these (`pnpm e2e:local`).
test.use({ launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] } });

const RUNS = 3;
const reopened = [
  { name: "test conveyor", file: path.join(testMachines, "test-conveyor.step"), limit: 1_000 },
  { name: "546 MB sample", file: path.resolve("..", "..", "private", "prototype", "samples", "kinemate-sample-10x.stp"), limit: 2_000 },
];

for (const sample of reopened) {
  test(`@local the ${sample.name}, once processed, opens on the Model page within ${sample.limit / 1000} s`, async ({ browser, page, baseURL }) => {
    if (sample.file.startsWith(testMachines)) execFileSync("uv", ["run", "kinemate-make-test-machine", "conveyor", "--out", testMachines], { cwd: path.resolve("..", ".."), stdio: "inherit" });
    test.skip(!existsSync(sample.file), `${sample.file} is not on this computer`);
    test.setTimeout(600_000);
    const parent = path.join(testWorkspaces, "reopen-local");
    const times: number[] = [];
    try {
      const { workspace } = await importFresh(page, baseURL!, parent, sample.file);
      await expect(sourceCard(page).getByRole("status").filter({ hasText: "Ready" })).toBeVisible({ timeout: 540_000 });
      for (let run = 0; run < RUNS; run++) {
        // A new browser each time, so nothing comes from the browser's own cache.
        const context = await browser.newContext();
        const fresh = await context.newPage();
        await fresh.goto(`${baseURL}/workspaces/${workspace.id}/modules/infeed`);
        const clicked = Date.now();
        await fresh.getByRole("link", { name: "Model" }).click();
        await shownOnModelPage(fresh);
        times.push(Date.now() - clicked);
        await context.close();
      }
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
    console.log(`${sample.name}: tree and preview shown ${middle(times)} ms after clicking Model (middle of ${times.join(", ")} ms).`);
    expect(middle(times)).toBeLessThan(sample.limit);
  });
}
