import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { testMachines, testWorkspaces } from "../playwright.config";
import { importFresh, middle, preview, ready, shownOnModelPage } from "./helpers";

// How fast the 3D view is with the Mac's own graphics: the numbers in docs/viewer.md come from
// here. CI's computers draw 3D on the processor, where a frame rate says nothing about the view,
// so CI never runs these (`pnpm e2e:local`).
test.use({ launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] }, viewport: { width: 1440, height: 900 } });

const samples = [
  { name: "test conveyor", file: path.join(testMachines, "test-conveyor.step") },
  { name: "54 MB real conveyor", file: path.resolve("..", "..", "private", "prototype", "conveyor-sample.stp") },
  { name: "546 MB sample", file: path.resolve("..", "..", "private", "prototype", "samples", "kinemate-sample-10x.stp") },
];

/** Counts every task that holds the page for more than 50 ms, from the page's first moment. */
const watchLongTasks = (page: Page) =>
  page.addInitScript(() => {
    const tasks: number[] = [];
    Object.assign(window, { longTasks: tasks });
    new PerformanceObserver((list) => tasks.push(...list.getEntries().map((entry) => Math.round(entry.duration)))).observe({ type: "longtask", buffered: true });
  });
const longTasks = (page: Page) => page.evaluate(() => (window as unknown as { longTasks: number[] }).longTasks.splice(0));

/** The counter's readings while `move` keeps the model moving for 3 seconds: frames a second, and what a picture takes. */
async function whileMoving(page: Page, move: (step: number) => Promise<void>) {
  const counter = page.getByRole("status", { name: "Frame rate" });
  const rates: number[] = [];
  let cost = "";
  const until = Date.now() + 3_000;
  for (let step = 0; Date.now() < until; step++) {
    await move(step);
    const text = (await counter.textContent()) ?? "";
    const rate = /^(\d+) fps/.exec(text);
    if (rate && rates.at(-1) !== Number(rate[1])) rates.push(Number(rate[1]));
    if (rate) cost = text.replace(/^\d+ fps · /, "");
  }
  return { rates, cost };
}

for (const sample of samples) {
  test(`@local how fast the ${sample.name} opens, turns and zooms`, async ({ browser, page, baseURL }) => {
    if (sample.file.startsWith(testMachines)) execFileSync("uv", ["run", "kinemate-make-test-machine", "conveyor", "--out", testMachines], { cwd: path.resolve("..", ".."), stdio: "inherit" });
    test.skip(!existsSync(sample.file), `${sample.file} is not on this computer`);
    test.setTimeout(900_000);
    const parent = path.join(testWorkspaces, "viewer-speed-local");
    try {
      const { workspace } = await importFresh(page, baseURL!, parent, sample.file);
      await expect(ready(page)).toBeVisible({ timeout: 840_000 });

      // A new browser, so nothing comes from the browser's own cache.
      const context = await browser.newContext();
      const fresh = await context.newPage();
      await watchLongTasks(fresh);
      await fresh.goto(`${baseURL}/workspaces/${workspace.id}/modules/infeed`);
      await longTasks(fresh);
      const clicked = Date.now();
      await fresh.getByRole("link", { name: "Model" }).click();
      await shownOnModelPage(fresh);
      const shown = Date.now() - clicked;
      const opening = await longTasks(fresh);

      await fresh.getByRole("button", { name: "Display" }).click();
      await fresh.getByRole("menuitem", { name: "Show frame rate" }).click();
      const box = (await preview(fresh).boundingBox())!;
      const [x, y] = [box.x + box.width * 0.6, box.y + box.height * 0.5];
      await fresh.mouse.move(x, y);
      await fresh.mouse.down();
      const turning = await whileMoving(fresh, (step) => fresh.mouse.move(x + 200 * Math.sin(step / 10), y + 60 * Math.cos(step / 10)));
      await fresh.mouse.up();
      const zooming = await whileMoving(fresh, (step) => fresh.mouse.wheel(0, Math.floor(step / 15) % 2 ? 40 : -40));
      const moving = await longTasks(fresh);
      await context.close();

      const tasks = (list: number[]) => (list.length ? `${list.length} long tasks, longest ${Math.max(...list)} ms, ${list.reduce((sum, task) => sum + task, 0)} ms in all` : "no long task");
      console.log(
        [
          `${sample.name}:`,
          `  shown ${shown} ms after clicking Model; while opening: ${tasks(opening)}`,
          `  turning: ${middle(turning.rates)} fps (readings ${turning.rates.join(", ")}); zooming: ${middle(zooming.rates)} fps (readings ${zooming.rates.join(", ")})`,
          `  one picture: ${turning.cost}; while moving: ${tasks(moving)}`,
        ].join("\n"),
      );
      expect(turning.rates.length, "the counter never showed a frame rate while turning").toBeGreaterThan(0);
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  });
}
