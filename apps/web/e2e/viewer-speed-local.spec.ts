import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { testMachines, testWorkspaces } from "../playwright.config";
import { importFresh, longTasks, middle, preview, ready, shownOnModelPage, stillModel, watchLongTasks } from "./helpers";

// How fast the 3D view is with the Mac's own graphics: the numbers in docs/viewer.md come from
// here. CI's computers draw 3D on the processor, where a frame rate says nothing about the view,
// so CI never runs these (`pnpm e2e:local`). With KINEMATE_NO_CHIP=1 they measure this Mac the
// same way, as a computer without a graphics chip.
const chip = process.env.KINEMATE_NO_CHIP ? [] : ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"];
test.use({ launchOptions: { args: chip }, viewport: { width: 1440, height: 900 } });

const samples = [
  { name: "test conveyor", file: path.join(testMachines, "test-conveyor.step") },
  { name: "54 MB real conveyor", file: path.resolve("..", "..", "private", "prototype", "conveyor-sample.stp") },
  { name: "546 MB sample", file: path.resolve("..", "..", "private", "prototype", "samples", "kinemate-sample-10x.stp") },
];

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
    if (rate) cost = `${await page.getByRole("status", { name: "Draws" }).textContent()} · ${await page.getByRole("status", { name: "Triangles" }).textContent()}`;
  }
  return { rates, cost };
}

for (const sample of samples) {
  test(`@local how fast the ${sample.name} opens, turns and zooms`, { tag: ["@model"] }, async ({ browser, page, baseURL }) => {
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
      // The counters are saved on this computer: turn on the ones still off.
      for (const counter of ["Frame rate", "Draws", "Triangles"]) await fresh.getByRole("dialog", { name: "Display" }).getByRole("switch", { name: counter }).check();
      const box = (await preview(fresh).boundingBox())!;
      const [x, y] = [box.x + box.width * 0.6, box.y + box.height * 0.5];
      await fresh.mouse.move(x, y);
      await fresh.mouse.down();
      const turning = await whileMoving(fresh, (step) => fresh.mouse.move(x + 200 * Math.sin(step / 10), y + 60 * Math.cos(step / 10)));
      await fresh.mouse.up();
      const zooming = await whileMoving(fresh, (step) => fresh.mouse.wheel(0, Math.floor(step / 15) % 2 ? 40 : -40));
      const moving = await longTasks(fresh);

      // The first cut draws every part again, clipped and on both sides: how long that holds the page, and turning while cut.
      // From above, the middle beside the parts card is on the machine.
      await fresh.keyboard.press("5");
      await stillModel(fresh);
      const card = (await fresh.getByRole("region", { name: "Parts tree" }).boundingBox())!;
      const onMachine: [number, number] = [(card.x + card.width + box.x + box.width) / 2, box.y + box.height / 2];
      const toTop = await longTasks(fresh);
      await fresh.getByRole("button", { name: "Section", exact: true }).click();
      // Aiming takes a person a second or two: the search trees are built meanwhile, in idle time.
      await fresh.waitForTimeout(1_000);
      await fresh.mouse.move(...onMachine);
      await fresh.waitForTimeout(500);
      const aiming = await longTasks(fresh);
      const picked = Date.now();
      await fresh.mouse.click(...onMachine);
      await expect(preview(fresh)).toHaveAttribute("data-cut", "");
      await fresh.getByRole("group", { name: "Section" }).waitFor();
      const cutShown = Date.now() - picked;
      await fresh.waitForTimeout(1_000);
      const cutting = await longTasks(fresh);
      await fresh.keyboard.press("Enter");
      await fresh.mouse.move(x, y);
      await fresh.mouse.down();
      const turningCut = await whileMoving(fresh, (step) => fresh.mouse.move(x + 200 * Math.sin(step / 10), y + 60 * Math.cos(step / 10)));
      await fresh.mouse.up();
      const movingCut = await longTasks(fresh);
      await context.close();

      const tasks = (list: number[]) => (list.length ? `${list.length} long tasks, longest ${Math.max(...list)} ms, ${list.reduce((sum, task) => sum + task, 0)} ms in all` : "no long task");
      console.log(
        [
          `${sample.name}:`,
          `  shown ${shown} ms after clicking Model; while opening: ${tasks(opening)}`,
          `  turning: ${middle(turning.rates)} fps (readings ${turning.rates.join(", ")}); zooming: ${middle(zooming.rates)} fps (readings ${zooming.rates.join(", ")})`,
          `  one picture: ${turning.cost}; while moving: ${tasks(moving)}`,
          `  looking from above: ${tasks(toTop)}; aiming at a face for the first cut: ${tasks(aiming)}; first cut: shown ${cutShown} ms after the click; ${tasks(cutting)}`,
          `  turning while cut: ${middle(turningCut.rates)} fps (readings ${turningCut.rates.join(", ")}); ${turningCut.cost}; ${tasks(movingCut)}`,
        ].join("\n"),
      );
      expect(turning.rates.length, "the counter never showed a frame rate while turning").toBeGreaterThan(0);
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  });
}
