import { readFile, stat, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { EMPTY_MOTION, MotionFile, PartsFile } from "@kinemate/schema";
import { modulePaths } from "@kinemate/workspace";
import { contents, saveNewer } from "../../../packages/workspace/test/newer-files";
import { secondHelper } from "../playwright.config";
import { ask, choose, freshLine, openAndBuild, post, ready, tileCard } from "./helpers";

// Two people on one shared folder: Engineer A updated Kinemate, and Engineer B, on the second helper, has the older one. No
// newer Kinemate exists yet, so its files are the ones A's helper saves, raised to a higher format.
const line = freshLine("newer");
const paths = () => modulePaths(line.workspace.path, "infeed");
const moduleUrl = () => `/workspaces/${line.workspace.id}/modules/infeed`;
const main = (page: Page) => page.getByRole("main");
const banner = (page: Page) => main(page).getByRole("status").filter({ hasText: "A newer Kinemate saved this module." });
// The page asks for the lock every few seconds.
const soon = { timeout: 10_000 };

/** Imports a machine of one cube, which the second helper's stand-in worker makes in a moment. */
async function importCube(page: Page) {
  const cube = path.join(line.parent, "cube.step");
  await writeFile(cube, "ISO-10303-21;\nHEADER;\n/* stand-in: ok */\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n");
  await ask(secondHelper, "workspaces/open", { path: line.workspace.path });
  await openAndBuild(page, line.workspace.id, { helper: secondHelper });
  await choose(page, cube);
  await expect(ready(page)).toBeVisible({ timeout: 30_000 });
}

test("an older Kinemate shows a module a newer one saved, says what it leaves out, and changes nothing in it", { tag: ["@teamwork", "@home", "@model"] }, async ({ browser }) => {
  const engineerB = await (await browser.newContext({ baseURL: secondHelper })).newPage();
  await importCube(engineerB);
  await main(engineerB).getByRole("button", { name: "Building: you" }).click();
  await engineerB.getByRole("dialog").getByRole("button", { name: "Stop building" }).click();
  await engineerB.getByRole("dialog", { name: "Save a version before you stop?" }).getByRole("button", { name: "Don't save" }).click();
  await expect(main(engineerB).getByRole("button", { name: "Start building" })).toBeVisible();

  // The machine moves on the open page.
  const [{ path: part }] = PartsFile.parse(JSON.parse(await readFile(paths().revisionCache("rev01").parts, "utf8"))).parts;
  await writeFile(paths().motion, JSON.stringify(MotionFile.parse({
    ...EMPTY_MOTION,
    groups: [{ id: "lift", name: "Lift", parts: [part], evidence: "It is a lift.", sure: "high", kind: "slide", axis: [0, 0, 1], travel: 80, modelledAt: 0 }],
    steps: [{ id: "s1", do: "move", group: "lift", to: 80, profile: "smooth", start: { first: true }, time: 1, by: "you" }],
  })));
  await writeFile(paths().placement, JSON.stringify({ format: 1 }));
  await engineerB.goto(`${moduleUrl()}/model?view=motion`);
  const timeline = engineerB.getByRole("region", { name: "Timeline" });
  await expect(timeline).toContainText("Lift", { timeout: 30_000 });

  // What a newer Kinemate leaves: a look this one can read, and a motion it can't. A sync program can give a file an older date than
  // the last change here, and the old motion must go from the page all the same.
  const { atime, mtime } = await stat(paths().motion);
  await writeFile(paths().look, JSON.stringify({ format: 1 }));
  await saveNewer(paths().look, { readableFrom: 1, haze: 0.4 });
  await saveNewer(paths().motion);
  for (const file of [paths().look, paths().motion]) await utimes(file, atime, new Date(mtime.getTime() - 60_000));
  const before = await contents(paths().root);
  await expect(engineerB.getByText("Not shown: motion")).toBeVisible(soon);
  await expect(timeline).toHaveCount(0, soon);

  await engineerB.goto(moduleUrl());
  await expect(banner(engineerB)).toContainText("Not shown: motion");
  await expect(banner(engineerB).getByRole("link", { name: "Get update" })).toHaveAttribute("href", /\/releases\/latest$/);
  await expect(main(engineerB).getByRole("button", { name: "Start building" })).toHaveCount(0);
  await expect(main(engineerB).getByRole("button", { name: "Import STEP" })).toBeDisabled();
  await expect(main(engineerB).getByRole("button", { name: "Save version" })).toBeDisabled();
  // Never as if the machine had none.
  await expect(main(engineerB).getByText("Motion not shown")).toBeVisible();
  await expect(engineerB.getByText("No motion yet")).toHaveCount(0);

  await engineerB.goto(`${moduleUrl()}/model`);
  await expect(engineerB.getByRole("img", { name: /^3D preview of/ })).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  await expect(engineerB.getByText("Not shown: motion")).toBeVisible();
  await expect(engineerB.getByRole("button", { name: "Share" })).toBeDisabled();

  for (const action of ["take", "take-over"]) {
    const refused = await post(secondHelper, `workspaces/${line.workspace.id}/modules/infeed/lock`, { window: crypto.randomUUID(), action });
    expect(refused.status).toBe(409);
    expect((await refused.json()).error.message).toBe("A newer Kinemate saved this module. Update Kinemate to change it.");
  }
  await engineerB.goto(`/workspaces/${line.workspace.id}`);
  await tileCard(engineerB, "Infeed").getByRole("link", { name: "Infeed", exact: true }).click({ button: "right" });
  await expect(engineerB.getByRole("menuitem", { name: /^Delete/ })).toBeDisabled();
  await engineerB.keyboard.press("Escape");
  expect(await contents(paths().root)).toEqual(before);

  // One this Kinemate can't read at all stays on the list, and its page says what to do.
  await saveNewer(paths().file);
  await engineerB.reload();
  await expect(main(engineerB).getByText("Update Kinemate to open")).toBeVisible();
  await engineerB.goto(moduleUrl());
  await expect(engineerB.getByText("A newer Kinemate saved it. Update Kinemate to open it.")).toBeVisible();
  await expect(engineerB.getByRole("link", { name: "Get update" })).toBeVisible();
});

test("a newer file that lands while you build stops you, and says that your change was not saved", { tag: ["@teamwork"] }, async ({ browser }) => {
  const engineerB = await (await browser.newContext({ baseURL: secondHelper })).newPage();
  await importCube(engineerB);
  // The page doesn't know yet: its next look at the lock waits.
  await engineerB.route(/\/lock\?/, (route) => route.abort());
  await saveNewer(paths().placement);

  await main(engineerB).getByRole("button", { name: "Save version" }).click();
  await engineerB.keyboard.press("Enter");
  await expect(engineerB.getByText("Your change was not saved. A newer Kinemate saved this module. Update Kinemate to change it.")).toBeVisible();
  const after = await contents(paths().root);
  expect(after).not.toHaveProperty("lock.json");
  expect(after).not.toHaveProperty("versions/v001");

  await engineerB.unroute(/\/lock\?/);
  await expect(banner(engineerB)).toContainText("Not shown: placement", soon);
  await expect(main(engineerB).getByRole("button", { name: /^Building/ })).toHaveCount(0);
  expect(await contents(paths().root)).toEqual(after);
});
