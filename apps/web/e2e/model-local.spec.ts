import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { testWorkspaces } from "../playwright.config";
import { ModuleJob } from "@kinemate/schema";
import { choose, makeLine, openAndBuild, sourceCard } from "./helpers";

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

for (const sample of samples) {
  test(`@local processing the ${sample.name} never looks stuck`, async ({ page, baseURL }) => {
    test.skip(!existsSync(sample.file), `${sample.file} is not on this computer`);
    test.setTimeout(RUNS * 600_000);
    const parent = path.join(testWorkspaces, "process-local");
    const totals: number[] = [];
    const stuck: number[] = [];
    try {
      for (let run = 0; run < RUNS; run++) {
        const workspace = await makeLine(baseURL!, parent);
        await openAndBuild(page, workspace.id);
        await choose(page, sample.file);
        await expect(page.getByText("Imported as rev01")).toBeVisible({ timeout: 150_000 });
        const imported = Date.now();
        const processing = page.getByRole("region", { name: "Processing" });
        const ready = sourceCard(page).getByRole("status").filter({ hasText: "Ready" });
        const jobs = `${baseURL}/api/workspaces/${workspace.id}/modules/infeed/jobs`;

        // What the screen shows, and each estimated step: how long it was expected to take at its halfway point, and how long it took.
        let shown = "";
        let changed = Date.now();
        let longest = 0;
        let stillAt = "";
        const steps = new Map<string, { started: number; halfway?: number; ended?: number }>();
        while (!(await ready.isVisible())) {
          const now = Date.now();
          const text = (await processing.isVisible()) ? `${await processing.innerText()}|${await processing.getByRole("progressbar").getAttribute("aria-valuenow").catch(() => "")}` : "";
          if (text !== shown) {
            if (now - changed > longest) stillAt = shown.replaceAll("\n", " ");
            longest = Math.max(longest, now - changed);
            shown = text;
            changed = now;
          }
          const job = ModuleJob.array().parse(await (await fetch(jobs)).json()).find((candidate) => candidate.kind === "process");
          if (job?.step) {
            for (const [name, step] of steps) if (name !== job.step && !step.ended) step.ended = now;
            const step = steps.get(job.step) ?? { started: now };
            steps.set(job.step, step);
            if (job.secondsLeft !== null && step.halfway === undefined && job.progress !== null && job.progress >= 0.5) step.halfway = (now - step.started) / 1000 + job.secondsLeft;
          }
          await page.waitForTimeout(200);
        }
        totals.push(Date.now() - imported);
        stuck.push(longest);
        console.log(`${sample.name}, run ${run + 1}: the longest still screen was ${longest} ms, showing "${stillAt}".`);
        for (const [name, step] of steps) {
          const took = ((step.ended ?? Date.now()) - step.started) / 1000;
          if (step.halfway !== undefined) console.log(`${sample.name}, run ${run + 1}: ${name} took ${took.toFixed(1)} s; at its halfway point the estimate said ${step.halfway.toFixed(1)} s.`);
        }
      }
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
    console.log(`${sample.name}: processed ${middle(totals)} ms after the import ended; the screen stood still at most ${middle(stuck)} ms (middle of ${totals.join(", ")} and ${stuck.join(", ")} ms).`);
    expect(Math.max(...stuck)).toBeLessThanOrEqual(2_000);
  });
}
