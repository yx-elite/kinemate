import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";
import { secondHelper, secondHome, standInPids, testMachines } from "../playwright.config";
import { drawnCopies, editGlb, readModel, worldBox } from "@kinemate/geometry/read-model";
import { LEVELS, ModelFile, PartsFile } from "@kinemate/schema";
import { modulePaths } from "@kinemate/workspace";
import { ask, choose, type Drawn, drawnModel, drift, freshLine, longTasks, movedModel, openAndBuild, openModelPage, post, preview, ready, reportGraphics, shownOnModelPage, sourceCard, stillBox, stillModel, stopWithoutSaving, watchLongTasks } from "./helpers";
import { readSettings } from "./provider";

const line = freshLine("model");
const conveyor = path.join(testMachines, "test-conveyor.step");
const longLine = path.join(testMachines, "test-line.step");
const parts = (page: Page) => page.getByRole("region", { name: "Parts tree" });
/** The strip of upright names on the edge of a side whose panels are folded or share a place. */
const sideOf = (page: Page, side: "Left" | "Right") => page.getByRole("navigation", { name: `${side} panels` });

test.beforeAll(() => {
  // Built from code with its answer key, so no customer file is needed.
  for (const machine of ["conveyor", "line"]) execFileSync("uv", ["run", "kinemate-make-test-machine", machine, "--out", testMachines], { cwd: path.resolve("..", ".."), stdio: "inherit" });
});

/** The conveyor's answer key: its name, its part counts and where its pallets stand. */
const conveyorTruth = async () => JSON.parse(await readFile(path.join(testMachines, "test-conveyor.truth.json"), "utf8"));

/**
 * Imports the STEP file `machine` into the fresh module and waits until the real worker has
 * processed it. The worker starts Python and builds every shape, which takes a few seconds on a
 * fast computer and many on a slow one, so these tests get twice the usual time.
 */
async function processed(page: Page, machine: string) {
  test.setTimeout(60_000);
  await openAndBuild(page, line.workspace.id);
  await choose(page, machine);
  await expect(ready(page)).toBeVisible({ timeout: 60_000 });
}

test("shows the parts tree of an imported STEP file within 10 s, with every part of the truth file", { tag: ["@model"] }, async ({ page }) => {
  const truth = await conveyorTruth();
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
  // Only the rows of a branch you just opened fade in. The top row never does.
  expect(await tree.getByRole("listitem").first().evaluate((row) => row.getAnimations().some((motion) => motion instanceof CSSAnimation))).toBe(false);
  await tree.getByRole("button", { name: /^Pallet \(SUB\)/ }).click();
  await expect(tree.getByRole("listitem", { name: /^Pallet \(SUB\):6/ })).toBeVisible();
  // The rows below glide down past the new ones, and would take the click.
  await stillBox(tree.getByRole("listitem").last());
  // A part's menu copies its part number: its name without the number of its copy.
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await tree.getByRole("button", { name: "More for Pallet (SUB):6" }).click();
  await page.getByRole("menuitem", { name: "Copy part number" }).click();
  await expect(page.getByText("Copied Pallet (SUB)", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Pallet (SUB)");
  // The arrow label sits inside each belt module. Close the pallets so its row has room.
  await tree.getByRole("button", { name: /^Pallet \(SUB\)/ }).first().click();
  await tree.getByRole("button", { name: /^Belt Module \(SUB\) ×2/ }).click();
  await tree.getByRole("button", { name: "Expand Belt Module (SUB):1" }).click();
  for (const name of truth.specialNames as string[]) await expect(tree.getByText(`${name}:1`, { exact: true })).toBeVisible();

  // On a phone the tree is a drawer, which Escape closes.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(parts(page)).toBeHidden();
  const drawer = page.getByRole("dialog", { name: "Parts tree" });
  await page.getByRole("button", { name: /^Parts/ }).click();
  await expect(drawer.getByRole("listitem").first()).toHaveText(truth.name);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
});

test("processing counts every part of the truth file, and the model is framed at a desk and on a phone", { tag: ["@model"] }, async ({ page }) => {
  const truth = await conveyorTruth();
  await processed(page, conveyor);
  await expect(page.getByLabel("Model facts")).toContainText(`Parts${truth.counts.leafInstances.toLocaleString()} · `);

  // The preview frames the whole model in the space the parts tree leaves free, at the desk and
  // on a phone, where the tree is a drawer.
  await openFramed(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(parts(page)).toBeHidden();
  await expectFramed(page, [page.getByRole("button", { name: /^Parts/ }), builderChip(page)]);
});

test("the machine stands upright by the program its STEP file names, and the builder's other choice is saved", { tag: ["@model"] }, async ({ page }) => {
  await processed(page, conveyor);
  // The Overview's preview is ready too, so measuring before the Model page shows would take it as upright.
  await openModel(page);
  // The test machines are drawn with Y up, and their header says so.
  await expect(preview(page)).toHaveAttribute("data-up", "y");
  // The page still settles for a moment after the preview is ready, so measure until it works.
  let upright: Awaited<ReturnType<typeof drawnModel>> = null;
  await expect(async () => expect((upright = await drawnModel(page))).not.toBeNull()).toPass();

  const card = await openPlacement(page);
  await expect(card).toContainText("From the file");
  await card.getByRole("radiogroup", { name: "Up axis" }).getByRole("radio", { name: "Z points up" }).click();
  await expect(preview(page)).toHaveAttribute("data-up", "z");
  await page.keyboard.press("Escape");
  // While the card closes, the stage behind it is still hidden from roles.
  await expect(card).toBeHidden();
  // Taken as Z up, the same machine lies on its back: the picture changes.
  await expect(async () => expect(Math.abs(height(await drawnModel(page)) - height(upright))).toBeGreaterThan(8)).toPass();
  await expect.poll(savedPlacement).toEqual({ format: 1, up: "z" });

  await page.reload();
  await expect(preview(page)).toHaveAttribute("data-up", "z");
  await openPlacement(page);
  await card.getByRole("radiogroup", { name: "Up axis" }).getByRole("radio", { name: "Y points up" }).click();
  await expect(preview(page)).toHaveAttribute("data-up", "y");
  await expect(card).not.toContainText("From the file");

  // With its +X side as the front, the long machine turns a quarter turn: the picture changes again.
  await expect(card.getByRole("radio", { name: "+Z" })).toBeChecked();
  await card.getByRole("radiogroup", { name: "Front side" }).getByRole("radio", { name: "+X" }).click();
  await expect(preview(page)).toHaveAttribute("data-front", "+x");
  await expect.poll(savedPlacement).toEqual({ format: 1, up: "y", front: "+x" });
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect(async () => expect(drift((await drawnModel(page))!, upright!)).toBeGreaterThan(8)).toPass();

  // Each counter shows in the note under the view cube, and only while its switch is on.
  await page.getByRole("button", { name: "Display" }).click();
  await displayCard(page).getByRole("switch", { name: "Frame rate" }).click();
  await expect(page.getByRole("status", { name: "Frame rate" })).toHaveText(/^(\d+ fps|idle)$/);
  await expect(page.getByRole("status", { name: "Draws" })).toHaveCount(0);
  await displayCard(page).getByRole("switch", { name: "Draws" }).click();
  await displayCard(page).getByRole("switch", { name: "Triangles" }).click();
  await expect(page.getByRole("status", { name: "Draws" })).toHaveText(/^[\d,]+ draws$/);
  await expect(page.getByRole("status", { name: "Triangles" })).toHaveText(/^[\d.]+( [KM])? triangles$/);
  // One line: a dot between each two parts, none at the ends, however many show.
  const spare = () =>
    page.evaluate(() => {
      const note = document.querySelector('[role="group"][aria-label="Measures"]');
      return note ? (note.textContent ?? "").split("·").length - 1 - (note.querySelectorAll("output").length - 1) : 0;
    });
  await expect.poll(spare).toBe(0);
  await displayCard(page).getByRole("switch", { name: "Frame rate" }).click();
  await expect(page.getByRole("status", { name: "Frame rate" })).toHaveCount(0);
  await expect(page.getByRole("status", { name: "Draws" })).toBeVisible();
  await expect.poll(spare).toBe(0);
  // The switches are saved on this computer: after a reload the same counters show.
  await expect.poll(async () => (await readSettings()).counters).toEqual({ fps: false, draws: true, triangles: true });
  await page.reload();
  await expect(page.getByRole("status", { name: "Draws" })).toHaveText(/^[\d,]+ draws$/, { timeout: 30_000 });
  await expect(page.getByRole("status", { name: "Frame rate" })).toHaveCount(0);
  await page.getByRole("button", { name: "Display" }).click();
  await displayCard(page).getByRole("switch", { name: "Draws" }).click();
  await expect(page.getByRole("status", { name: "Draws" })).toHaveCount(0);
  await expect.poll(spare).toBe(0);
  await displayCard(page).getByRole("switch", { name: "Triangles" }).click();
  await expect(page.getByRole("status", { name: "Triangles" })).toHaveCount(0);
  await expect.poll(spare).toBe(0);
});

test("a new front turns the machine inside the same factory, and a view only moves the camera", { tag: ["@model"] }, async ({ page }) => {
  await processed(page, conveyor);
  // The factory's sides are named from the machine's front: a dock behind it, racks in front.
  const background = { backdrop: "factory", factory: { zones: { back: "dock", front: "racks" } } };
  await writeFile(modulePaths(line.workspace.path, "infeed").look, JSON.stringify({ format: 1, background }));
  // Views jump instead of gliding, so the camera stands still when Use this view reads it.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openModel(page);
  await expect(preview(page)).toHaveAttribute("data-front", "+z");
  await expect(preview(page)).toHaveAttribute("data-footprint", /^\d+×\d+$/);
  const footprint = async () => (await preview(page).getAttribute("data-footprint"))!.split("×").map(Number);
  const [long, deep] = await footprint();
  expect(long).toBeGreaterThan(deep);

  // A view moves the camera and nothing else. The key does all its work as it goes down.
  await page.keyboard.press("4");
  expect(await footprint()).toEqual([long, deep]);
  expect(await savedPlacement()).toBeNull();

  // Seen from the right, the machine's +X end faces you. As the new front it turns a quarter, so the
  // floor plan the factory stands around turns with it: as long along Y as it was along X.
  const card = await openPlacement(page);
  await card.getByRole("button", { name: "Use this view" }).click();
  await expect(preview(page)).toHaveAttribute("data-front", "+x");
  await expect.poll(async () => (await footprint()).map((size, axis) => Math.abs(size - [deep, long][axis]) <= 1)).toEqual([true, true]);
  await expect.poll(savedPlacement).toEqual({ format: 1, up: "y", front: "+x" });
  // The factory's own choices stay as they were: its sides follow the machine's front by themselves.
  expect((await savedLook()).background).toEqual(background);
  // The open menu takes the keys, so the view key waits until it has closed.
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await page.keyboard.press("1");
  await expect(preview(page)).toHaveAttribute("data-front", "+x");
  expect((await savedLook()).background).toEqual(background);
});

const height = (box: Awaited<ReturnType<typeof drawnModel>>) => (box ? box.bottom - box.top : 0);

/** The module's placement.json, or nothing while it has none. */
const savedPlacement = async () => JSON.parse(await readFile(modulePaths(line.workspace.path, "infeed").placement, "utf8").catch(() => "null"));

/** Opens the Placement menu from the stage's bar, and gives it. */
async function openPlacement(page: Page): Promise<Locator> {
  const card = page.getByRole("dialog", { name: "Placement" });
  await page.getByRole("button", { name: "Placement" }).click();
  await expect(card).toBeVisible();
  return card;
}

/** The question of the Placement menu that clicks a face for the front or the floor. */
const QUESTIONS = { Front: "Front side", Floor: "Floor height" };

/** Starts clicking a face for the front or the floor from the Placement menu, and waits until the menu has closed, so the view keys work. */
async function pickFaceFor(page: Page, row: keyof typeof QUESTIONS) {
  const card = await openPlacement(page);
  await card.getByRole("group", { name: QUESTIONS[row] }).getByRole("button", { name: "Pick face" }).click();
  await expect(card).toBeHidden();
}

test("the machine stands on a floor grid that says how big a square is, until you hide it, you may orbit below the floor, and Transparency can be turned off", { tag: ["@model"] }, async ({ page }) => {
  test.setTimeout(60_000);
  await openAndBuild(page, line.workspace.id, { floorGrid: true });
  await choose(page, conveyor);
  await expect(ready(page)).toBeVisible({ timeout: 60_000 });
  await page.getByRole("link", { name: "Model" }).click();
  await page.waitForURL(/\/model$/);
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });

  // The conveyor is 3 m long, so framed whole its squares are 100 mm or 1 m.
  const square = page.getByRole("status", { name: "Floor grid" });
  await expect(square).toHaveText(/^1 square = (100 mm|1 m)$/);
  const far = await square.textContent();
  // Zoomed far in, smaller squares take their place.
  const stage = (await preview(page).boundingBox())!;
  await page.mouse.move(stage.x + stage.width * 0.6, stage.y + stage.height * 0.5);
  for (let turn = 0; turn < 12; turn++) await page.mouse.wheel(0, -600);
  await expect(square).not.toHaveText(far!);
  await expect(square).toHaveText(/^1 square = \d+ mm$/);

  // The grid is drawn: with it, far more of the stage changes than the model alone covers.
  await page.getByRole("button", { name: "Reset view" }).click();
  await expect(square).toHaveText(far!);
  const withGrid = (await drawnModel(page))!;
  await page.getByRole("button", { name: "Display" }).click();
  await displayCard(page).getByRole("switch", { name: "Floor grid" }).click();
  await expect(square).toBeHidden();
  await expect(async () => {
    const alone = (await drawnModel(page))!;
    expect(alone.right - alone.left).toBeLessThan((withGrid.right - withGrid.left) * 0.95);
  }).toPass();

  // Turning below the floor is off until you turn it on.
  await page.keyboard.press("Escape");
  const below = page.getByRole("button", { name: "Orbit below floor" });
  await expect(below).toHaveAttribute("aria-pressed", "false");
  await below.click();
  await expect(below).toHaveAttribute("aria-pressed", "true");

  // Hidden stays hidden on this browser, and the camera may still turn below the floor.
  await page.reload();
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  await expect(square).toBeHidden();
  await expect(below).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Display" }).click();
  await expect(displayCard(page).getByRole("switch", { name: "Floor grid" })).not.toBeChecked();

  // Transparency off makes the frosted cards solid at once, as Settings does, and is saved there.
  const seeThrough = displayCard(page).getByRole("switch", { name: "Transparency" });
  const blur = () => displayCard(page).evaluate((card) => getComputedStyle(card.closest(".menu") ?? card).backdropFilter);
  await expect(seeThrough).toBeChecked();
  await seeThrough.click();
  await expect(page.locator("html")).toHaveAttribute("data-solid", "");
  await expect.poll(blur).toBe("none");
  await expect.poll(async () => (await readSettings()).seeThrough).toBe(false);
  await seeThrough.click();
  await expect(page.locator("html")).not.toHaveAttribute("data-solid");
  await expect.poll(async () => (await readSettings()).seeThrough).toBe(true);
});

/** The card the Display button opens: the floor grid, the counters and the small parts. */
const displayCard = (page: Page) => page.getByRole("dialog", { name: "Display" });

/**
 * The mean colour of a picture of `where`, as red, green and blue, 0 to 255. With `spot` it is one
 * pixel only: near the "top" edge, or near the left "edge", half way down.
 */
async function meanColour(page: Page, where: Locator, spot?: "top" | "edge"): Promise<number[]> {
  const shot = (await where.screenshot({ animations: "disabled" })).toString("base64");
  return page.evaluate(
    async ([png, at]) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
      const { width, height } = image;
      const context = new OffscreenCanvas(width, height).getContext("2d")!;
      context.drawImage(image, 0, 0);
      const [x, y] = at === "edge" ? [6, Math.round(height / 2)] : at === "top" ? [Math.round(width * 0.3), 6] : [0, 0];
      const { data } = context.getImageData(x, y, at ? 1 : width, at ? 1 : height);
      const sums = [0, 0, 0];
      for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) sums[c] += data[i + c];
      return sums.map((sum) => sum / (data.length / 4));
    },
    [shot, spot] as const,
  );
}

/** How bright the stage is drawn, 0 to 255: the mean of every pixel of the preview. */
async function brightness(page: Page): Promise<number> {
  const [red, green, blue] = await meanColour(page, preview(page));
  return (red + green + blue) / 3;
}

test("the light the builder saved shows on the machine, also after a reload, and a wrong value is refused", { tag: ["@model", "@look"] }, async ({ page, baseURL }) => {
  await processed(page, conveyor);
  /** Opens the Model page, or the module's Overview, and says how bright its preview is drawn. */
  const open = async (where: "/model" | "" = "/model") => {
    await page.goto(`/workspaces/${line.workspace.id}/modules/infeed${where}`);
    // The Overview shows the simpler copy only.
    await expect(preview(page)).toHaveAttribute(where ? "data-detail" : "data-state", where ? "full" : "ready", { timeout: 30_000 });
    // The picture settles a moment after the full model takes its place.
    let last = -1;
    await expect(async () => {
      const now = await brightness(page);
      const still = Math.abs(now - last) < 0.2;
      last = now;
      expect(still).toBe(true);
    }).toPass();
    return last;
  };
  const openModel = () => open();
  const asShipped = await openModel();
  const overviewAsShipped = await open("");

  const look = `workspaces/${line.workspace.id}/modules/infeed/look`;
  const window = await page.evaluate(() => sessionStorage.getItem("kinemate.window"));
  await ask(baseURL!, look, { window, light: { brightness: 0.3, sun: "backlit" } });
  expect(JSON.parse(await readFile(modulePaths(line.workspace.path, "infeed").look, "utf8")).light).toEqual({ brightness: 0.3, sun: "backlit" });
  // A third of the brightness: the machine is drawn clearly darker.
  expect(await openModel()).toBeLessThan(asShipped - 3);
  // The Overview's small preview shows the machine in the same light.
  expect(await open("")).toBeLessThan(overviewAsShipped - 3);

  // Out of its limits, or a scene Kinemate doesn't have: nothing is saved.
  for (const light of [{ brightness: 9 }, { scene: "beach" }]) expect((await post(baseURL!, look, { window, light })).status).toBe(400);
  // Taking the choice back brings Kinemate's own light.
  await ask(baseURL!, look, { window, light: null });
  expect(Math.abs((await openModel()) - asShipped)).toBeLessThan(1);
});

/** Where the picture of the preview turned lime, the selection mark, between two screenshots: one such pixel from the middle of them, in page pixels. */
async function changedPixel(page: Page, before: Buffer, after: Buffer) {
  const box = (await preview(page).boundingBox())!;
  const at = await page.evaluate(
    async ([first, second, left, top]) => {
      const pixels = async (png: string) => {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
        const context = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height);
      };
      const [a, b] = [await pixels(first), await pixels(second)];
      const changed: number[] = [];
      // Lime is far more green than blue. The soft shadow of a card that opens over the view darkens
      // the picture too, but stays grey: a click there would find the part under the shadow.
      const lime = (i: number) => b.data[i + 1] - b.data[i + 2] > 30 && b.data[i + 1] >= b.data[i];
      for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 40 && lime(i)) changed.push(i / 4);
      // A panel that floats on the view changes too, when a row in it opens, and so does the view
      // cube, which draws on a canvas of its own. Only the model's drawing counts.
      const model = document.querySelector('[role="img"][aria-label^="3D preview of"] canvas');
      const drawn = changed.filter((pixel) => document.elementFromPoint(left + (pixel % a.width), top + Math.floor(pixel / a.width)) === model);
      if (!drawn.length) return null;
      const middle = drawn[Math.floor(drawn.length / 2)];
      return { x: middle % a.width, y: Math.floor(middle / a.width), count: drawn.length };
    },
    [before.toString("base64"), after.toString("base64"), box.x, box.y] as const,
  );
  return at && { x: box.x + at.x, y: box.y + at.y, count: at.count };
}

test("a tree row marks its part in 3D, a click on the part finds its row, and a link opens with it selected", { tag: ["@model"] }, async ({ page }) => {
  const truth = await conveyorTruth();
  await processed(page, conveyor);
  await openModelPage(page);
  const tree = parts(page).getByRole("list");
  const card = page.getByRole("region", { name: "Selected part" });
  const shot = () => preview(page).screenshot({ animations: "disabled" });
  // The picture before the mark, once the view stopped changing: on a busy computer the floor may
  // still be drawing, and its pixels would pass for the mark.
  let unmarked = await shot();
  await expect(async () => {
    const next = await shot();
    const still = next.equals(unmarked);
    unmarked = next;
    expect(still).toBe(true);
  }).toPass();

  // A pallet from the answer key, chosen in the tree: the 3D view marks it, and its card shows.
  const pallet = `${truth.name}/${truth.pallets[1].path}`;
  await tree.getByRole("button", { name: /^Pallet \(SUB\) ×/ }).click();
  await tree.getByRole("button", { name: truth.pallets[1].path, exact: true }).click();
  await expect(preview(page)).toHaveAttribute("data-selected", pallet);
  await expect(tree.getByRole("button", { name: truth.pallets[1].path, exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(card.getByRole("heading")).toHaveText(truth.pallets[1].path);
  await expect(card).toContainText(`One of ${truth.pallets.length}`);
  expect(new URL(page.url()).searchParams.get("part")).toBe(pallet);
  // Without a graphics chip the picture may still be the one from before the card opened and the machine moved over
  // for it. A click then lands beside the pallet, and the next try looks for it again.
  await expect(async () => {
    if ((await preview(page).getAttribute("data-selected")) !== pallet) await tree.getByRole("button", { name: truth.pallets[1].path, exact: true }).click();
    // The mark changed the picture where the pallet is drawn: about 2,500 pixels, one pallet, not a stray pixel and
    // not the whole machine (about 98,000).
    const marked = await changedPixel(page, unmarked, await shot());
    expect(marked?.count).toBeGreaterThan(1000);
    expect(marked?.count).toBeLessThan(20_000);

    // Escape selects nothing: the mark, the card and the address all go.
    await page.keyboard.press("Escape");
    await expect(preview(page)).not.toHaveAttribute("data-selected");
    await expect(card).toBeHidden();
    expect(new URL(page.url()).searchParams.has("part")).toBe(false);

    // A click where the pallet was marked selects a part of that pallet, and the tree shows its row.
    await page.mouse.click(marked!.x, marked!.y);
    await expect(preview(page)).toHaveAttribute("data-selected", new RegExp(`^${pallet.replace(/[()]/g, "\\$&")}(/|$)`), { timeout: 1000 });
  }).toPass();
  const picked = (await preview(page).getAttribute("data-selected"))!;
  await expect(tree.getByRole("button", { name: picked.split("/").at(-1)!, exact: true, pressed: true })).toBeVisible();

  // A drag turns the model and selects nothing new.
  const box = (await preview(page).boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.8);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.8, { steps: 4 });
  await page.mouse.up();
  await expect(preview(page)).toHaveAttribute("data-selected", picked);

  // The address opens with the same part selected, and its row in view.
  await page.reload();
  await expect(preview(page)).toHaveAttribute("data-selected", picked, { timeout: 30_000 });
  await expect(parts(page).getByRole("list").getByRole("button", { pressed: true })).toBeVisible();
  // A click beside the machine selects nothing.
  await expect(preview(page)).toHaveAttribute("data-detail", "full", { timeout: 30_000 });
  const beside = (await page.getByRole("separator", { name: "Resize the right side" }).boundingBox())!;
  await page.mouse.click(beside.x - 40, beside.y + 120);
  await expect(preview(page)).not.toHaveAttribute("data-selected");

  // A part the machine has only once is marked too: the 3D file names it another way than copies.
  const clean = await shot();
  await parts(page).getByRole("list").getByRole("button", { name: /^Cable Tray /, exact: true }).click();
  await expect(preview(page)).toHaveAttribute("data-selected", /\/Cable Tray [^/]+$/);
  // The mark is on the tray itself: a click in the middle of what turned lime finds the tray again.
  await expect(async () => {
    const tray = await changedPixel(page, clean, await shot());
    expect(tray?.count).toBeGreaterThan(5000);
    await page.mouse.click(tray!.x, tray!.y);
    await expect(preview(page)).toHaveAttribute("data-selected", /\/Cable Tray [^/]+$/, { timeout: 1000 });
  }).toPass();
});

test("the search pops open below the parts title, finds rows with the levels above them, and Collapse all folds the tree", { tag: ["@model"] }, async ({ page }) => {
  await processed(page, conveyor);
  await page.getByRole("link", { name: "Model" }).click();
  await page.waitForURL(/\/model$/);
  const tree = parts(page).getByRole("list");
  const rows = tree.getByRole("listitem");
  const search = parts(page).getByRole("searchbox", { name: "Search parts" });
  const collapse = parts(page).getByRole("button", { name: "Collapse all" });
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  const atStart = await rows.count();
  await expect(search).toBeHidden();
  await expect(collapse).toBeDisabled();

  // Alt and a click on an arrow opens the row and every row inside it. Collapse all folds them back.
  const pallets = tree.getByRole("button", { name: /^Pallet \(SUB\) ×/ });
  await pallets.click({ modifiers: ["Alt"] });
  await expect.poll(() => rows.count()).toBeGreaterThan(atStart + 1);
  // The list draws only the rows in view: with every row open and scrolled to its end, it draws the last row.
  // The arrows only: a row's "..." says whether its menu is open the same way.
  const shut = tree.locator('button[aria-expanded="false"]:not([aria-haspopup])');
  while ((await shut.count()) > 0) await shut.first().click({ modifiers: ["Alt"] });
  const total = Number(await rows.first().getAttribute("aria-setsize"));
  expect(total).toBeGreaterThan(60);
  await tree.evaluate((list) => {
    let box = list.parentElement!;
    while (box.scrollHeight <= box.clientHeight) box = box.parentElement!;
    box.scrollTo({ top: box.scrollHeight });
  });
  await expect(tree.locator(`[aria-posinset="${total}"]`)).toBeInViewport();
  await expect(collapse).toBeEnabled();
  await collapse.click();
  await expect.poll(() => rows.count()).toBe(atStart);
  await expect(collapse).toBeDisabled();

  // The search button opens the box, ready to type. Only the cable tray and the levels above it stay.
  await parts(page).getByRole("button", { name: "Search parts" }).click();
  await expect(search).toBeFocused();
  await search.fill("cable tray");
  await expect(parts(page).getByText("1 found")).toBeVisible();
  await expect(rows).toHaveCount(2);
  await expect(tree.getByRole("button", { name: /^Cable Tray / })).toBeVisible();
  // Enter selects the first row found.
  await search.press("Enter");
  await expect(preview(page)).toHaveAttribute("data-selected", /\/Cable Tray [^/]+$/);

  // The filter keeps the hidden parts: the fasteners, which the conveyor opens with hidden.
  await search.fill("");
  const hidden = (await parts(page).getByRole("status", { name: "Hidden parts" }).textContent())!.match(/([\d,]+) fasteners hidden/)![1];
  await parts(page).getByRole("radiogroup", { name: "Filter" }).getByRole("radio", { name: "Hidden" }).click();
  await expect(parts(page).getByText(`${hidden} found`)).toBeVisible();
  await search.fill("no such part");
  await expect(parts(page).getByText("No parts match “no such part”.")).toBeVisible();

  // Escape clears the words, then shuts the box and forgets the filter, and the tree is as it was.
  await search.fill("roller");
  await search.press("Escape");
  await expect(search).toHaveValue("");
  await search.press("Escape");
  await expect(search).toBeHidden();
  await expect.poll(() => rows.count()).toBeGreaterThanOrEqual(atStart);
  // ⌘F or Ctrl+F opens it again, from anywhere on the stage.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("ControlOrMeta+f");
  await expect(search).toBeFocused();
  // With words in it, it stays when the pointer leaves the card. Empty, it shuts.
  const stage = (await preview(page).boundingBox())!;
  await search.fill("roller");
  await parts(page).hover();
  await page.mouse.move(stage.x + stage.width - 40, stage.y + stage.height - 120);
  await page.waitForTimeout(600);
  await expect(search).toBeVisible();
  await search.fill("");
  await parts(page).hover();
  await page.mouse.move(stage.x + stage.width - 40, stage.y + stage.height - 120);
  await expect(search).toBeHidden();
});

const lookPanel = (page: Page) => page.getByRole("region", { name: "Look" });
async function openColourPicker(page: Page) {
  await lookPanel(page).getByRole("button", { name: "Colour", exact: true }).click();
  return page.getByRole("dialog", { name: "Colour", exact: true });
}
const savedLook = async () => JSON.parse(await readFile(modulePaths(line.workspace.path, "infeed").look, "utf8").catch(() => "{}"));
const savedLight = async () => (await savedLook()).light;
const savedQuality = async () => (await savedLook()).quality;

test("the Look page keeps the model on the stage, and the builder's light and quality are saved for everyone", { tag: ["@look"] }, async ({ page }) => {
  await processed(page, conveyor);
  await openModelPage(page);
  await preview(page).locator("canvas").evaluate((canvas) => (canvas.dataset.kept = "yes"));
  const before = await brightness(page);

  // Look is the same stage with the settings beside it: the model is not loaded again.
  await page.getByRole("navigation", { name: "Module pages" }).getByRole("link", { name: "Look" }).click();
  await page.waitForURL(/view=look/);
  await expect(lookPanel(page)).toBeVisible();
  await expect(preview(page).locator("canvas")).toHaveAttribute("data-kept", "yes");
  // The parts are on Look too, folded to their name at first, so they keep out of the way.
  await expect(sideOf(page, "Left").getByRole("button", { name: "Parts" })).toHaveAttribute("aria-pressed", "false");
  // The model is framed in the space the panel leaves free.
  await expect(async () => {
    const [drawn, panel] = [(await drawnModel(page))!, (await lookPanel(page).boundingBox())!];
    expect(drawn.right).toBeLessThan(panel.x);
  }).toPass({ timeout: 20_000 });

  // The panel has one width for every tab. Its left edge changes it, and the browser remembers.
  const width = async () => (await lookPanel(page).boundingBox())!.width;
  const edge = page.getByRole("separator", { name: "Resize the right side" });
  expect(await width()).toBe(312);
  await edge.focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(width).toBe(328);
  await lookPanel(page).getByRole("radio", { name: "Quality" }).click();
  expect(await width()).toBe(328);
  await lookPanel(page).getByRole("radio", { name: "Scene", exact: true }).click();
  // A choice fills the panel's width, and every part of it is as wide as the others, like the tabs.
  const sun = lookPanel(page).getByRole("radiogroup", { name: "Main light" });
  expect((await sun.boundingBox())!.width).toBe(328 - 24);
  const part = async (name: string) => (await sun.getByRole("radio", { name }).boundingBox())!.width;
  expect(Math.abs((await part("Top")) - (await part("Side")))).toBeLessThan(1);

  // A ready-made main light, and the brightness down by ten steps of 0.05 with the keyboard.
  await lookPanel(page).getByRole("radio", { name: "Back", exact: true }).click();
  await lookPanel(page).getByRole("slider", { name: "Brightness" }).focus();
  for (let step = 0; step < 10; step++) await page.keyboard.press("ArrowLeft");
  await expect(lookPanel(page).getByText("40%")).toBeVisible();
  await expect(lookPanel(page).getByRole("status", { name: "Look" })).toHaveText("Saved");
  await expect.poll(savedLight).toEqual({ sun: "backlit", brightness: 0.4 });
  await expect.poll(() => brightness(page)).toBeLessThan(before - 3);

  // A reload opens the Look page again with the saved choices.
  await page.reload();
  await expect(lookPanel(page).getByRole("radio", { name: "Back", exact: true })).toBeChecked({ timeout: 30_000 });
  expect(await width()).toBe(328);
  await edge.dblclick();
  await expect.poll(width).toBe(312);
  await expect(lookPanel(page).getByText("40%")).toBeVisible();
  // A direction set by hand is no ready-made main light any more.
  await lookPanel(page).getByRole("button", { name: "Advanced" }).click();
  await lookPanel(page).getByRole("slider", { name: "Light direction" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(lookPanel(page).getByRole("radio", { name: "Back", exact: true })).not.toBeChecked();

  // Reset scene takes every choice back.
  await lookPanel(page).getByRole("button", { name: "Reset scene" }).click();
  await expect(lookPanel(page).getByRole("radio", { name: "Top", exact: true })).toBeChecked();
  await expect.poll(savedLight).toBeUndefined();

  // Quality has its own tab. A level draws fewer or more pixels, and is saved like the light.
  const sharpness = () => preview(page).locator("canvas").evaluate((canvas: HTMLCanvasElement) => canvas.width / canvas.clientWidth / Math.min(devicePixelRatio, 2));
  await lookPanel(page).getByRole("radio", { name: "Quality" }).click();
  await expect(lookPanel(page).getByRole("radio", { name: "Auto" })).toBeChecked();
  expect(await sharpness()).toBeCloseTo(LEVELS.high.sharpness, 1);
  await lookPanel(page).getByRole("radio", { name: "Standard" }).click();
  await expect.poll(sharpness).toBeCloseTo(LEVELS.standard.sharpness, 1);
  await expect.poll(savedQuality).toEqual({ preset: "standard" });
  // With a graphics chip the "i" beside Quality says the level; without one, that the picture is plain.
  await lookPanel(page).getByRole("button", { name: "About Quality" }).click();
  await expect(page.getByRole("status", { name: "Drawn at" })).toHaveText(/Now: Standard\.|No GPU/);
  // Over the plain picture the menus and stage cards stay solid: their blur would be drawn again with every picture.
  if (/No GPU/.test((await page.getByRole("status", { name: "Drawn at" }).textContent()) ?? "")) await expect(page.locator("html")).not.toHaveAttribute("data-frost");
  await page.keyboard.press("Escape");
  // A sharpness set by hand stays with the level, and the floor's shadow has a switch.
  await lookPanel(page).getByRole("button", { name: "Advanced" }).click();
  await lookPanel(page).getByRole("radio", { name: "2×" }).click();
  await lookPanel(page).getByRole("switch", { name: "Shadow on the floor" }).click();
  await expect.poll(sharpness).toBeCloseTo(2, 1);
  await expect.poll(savedQuality).toEqual({ preset: "standard", sharpness: 2, floorShadow: false });
  await page.reload();
  await lookPanel(page).getByRole("radio", { name: "Quality" }).click({ timeout: 30_000 });
  await expect(lookPanel(page).getByRole("radio", { name: "Standard" })).toBeChecked();
  await expect(lookPanel(page).getByRole("switch", { name: "Shadow on the floor" })).not.toBeChecked();
  await expect.poll(sharpness).toBeCloseTo(2, 1);
  // Another level takes the sharpness set by hand back; Reset quality takes every choice back.
  await lookPanel(page).getByRole("radio", { name: "Ultra" }).click();
  await expect.poll(savedQuality).toEqual({ preset: "ultra", floorShadow: false });
  await lookPanel(page).getByRole("button", { name: "Reset quality" }).click();
  await expect.poll(savedQuality).toBeUndefined();
  await expect.poll(sharpness).toBeCloseTo(LEVELS.high.sharpness, 1);
  await lookPanel(page).getByRole("radio", { name: "Scene", exact: true }).click();

  // On a phone the settings are a drawer.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(lookPanel(page)).toBeHidden();
  await page.getByRole("button", { name: "Look" }).click();
  await expect(page.getByRole("dialog", { name: "Look" }).getByRole("radiogroup", { name: "Lighting" }).getByRole("radio", { name: "Studio", exact: true })).toBeChecked();
});

/**
 * The colour of the stage where no machine is drawn, as red, green and blue: near the top edge of
 * the preview, between the cards, or at `edge`, near the left edge of a card, half way down.
 */
function stageColour(page: Page, edge?: Locator): Promise<number[]> {
  return meanColour(page, edge ?? preview(page), edge ? "edge" : "top");
}

/** The Look page of the conveyor, with its full model shown. Gives the background saved for everyone, and a way to pick a choice in the settings card. */
async function onLookPage(page: Page) {
  await processed(page, conveyor);
  await page.goto(`/workspaces/${line.workspace.id}/modules/infeed/model?view=look`);
  await expect(preview(page)).toHaveAttribute("data-detail", "full", { timeout: 30_000 });
  return {
    savedBackground: async () => (await savedLook()).background,
    pick: (name: string) => lookPanel(page).getByRole("radio", { name, exact: true }).click(),
  };
}

/** The Materials tab of the Look page, once its list shows. */
async function onMaterials(page: Page) {
  const { pick } = await onLookPage(page);
  await pick("Materials");
  const list = lookPanel(page).getByRole("list", { name: "Materials" });
  await expect(list.getByRole("listitem").first()).toBeVisible();
  return { pick, list, savedMaterials: async () => (await savedLook()).materials };
}

test("a Look change is kept when you save a version or close the window right after it, though it is saved a moment later", { tag: ["@look", "@versions"] }, async ({ page }) => {
  const { savedBackground, pick } = await onLookPage(page);
  await pick("Scene");
  await pick("Soft dark");
  await expect.poll(savedBackground).toEqual({ backdrop: "studio-dark-soft" });
  await pick("Dark studio");
  await page.keyboard.press("ControlOrMeta+Alt+s");
  await page.keyboard.press("Enter");
  const saved = page.getByText(/^Saved as v\d+$/);
  await expect(saved).toBeVisible();
  const version = (await saved.textContent())!.slice("Saved as ".length);
  const kept = await readFile(path.join(modulePaths(line.workspace.path, "infeed").version(version).look), "utf8");
  expect(JSON.parse(kept).background).toEqual({ backdrop: "studio-dark" });

  // Closing the window right after a change keeps it too.
  await pick("Soft dark");
  await page.close({ runBeforeUnload: true });
  await expect.poll(savedBackground).toEqual({ backdrop: "studio-dark-soft" });
});

test("the background the builder picks shows behind the machine, on the Overview too, and is saved for everyone", { tag: ["@look"] }, async ({ page }) => {
  const { savedBackground, pick } = await onLookPage(page);
  const sum = (colour: number[]) => colour[0] + colour[1] + colour[2];

  // The background is on the Scene tab. Until someone chooses, the page's own stage shows.
  await pick("Scene");
  await expect(lookPanel(page).getByRole("radio", { name: "Default" })).toBeChecked();
  const own = await stageColour(page);

  // A dark studio is dark in the light theme too, and it is saved.
  await pick("Dark studio");
  await expect.poll(savedBackground).toEqual({ backdrop: "studio-dark" });
  await expect.poll(async () => sum(await stageColour(page))).toBeLessThan(sum(own) - 300);
  await pick("Soft dark");
  await expect.poll(savedBackground).toEqual({ backdrop: "studio-dark-soft" });

  // Custom is a colour of your own.
  await expect(lookPanel(page).getByRole("button", { name: "Colour", exact: true })).toBeHidden();
  await pick("Custom");
  // Our own picker, the same on every system: the colour can be typed as hex.
  const picker = await openColourPicker(page);
  // In its spectrum the handle stays under the pointer at white too, and at the right edge. The arrow keys go on from there.
  await picker.getByRole("radio", { name: "Spectrum" }).click();
  const spectrum = picker.getByRole("slider", { name: "Spectrum" });
  const box = await stillBox(spectrum);
  const handleAt = async () => {
    const handle = (await spectrum.locator("span").boundingBox())!;
    return Math.round(((handle.x + handle.width / 2 - box.x) / box.width) * 100);
  };
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y - 20);
  await expect(picker.getByRole("textbox", { name: "Colour as hex" })).toHaveValue("#FFFFFF");
  await expect.poll(handleAt).toBe(60);
  await page.mouse.move(box.x + box.width + 20, box.y + box.height / 2);
  await expect(picker.getByRole("textbox", { name: "Colour as hex" })).toHaveValue("#FF0000");
  await expect.poll(handleAt).toBe(100);
  await page.mouse.move(box.x + box.width * 0.6, box.y - 20);
  await page.mouse.up();
  await spectrum.press("ArrowLeft");
  await expect.poll(handleAt).toBe(59);
  await spectrum.press("ArrowDown");
  await expect(picker.getByRole("textbox", { name: "Colour as hex" })).not.toHaveValue("#FFFFFF");
  await expect.poll(handleAt).toBe(59);
  await page.getByRole("textbox", { name: "Colour as hex" }).fill("#C02040");
  await page.keyboard.press("Escape");
  await expect.poll(savedBackground).toEqual({ backdrop: "colour", colour: "#c02040" });
  await expect.poll(() => stageColour(page)).toEqual([0xc0, 0x20, 0x40]);

  // The Overview's preview stands on the same background, and so does the page after a reload.
  await page.goto(`/workspaces/${line.workspace.id}/modules/infeed`);
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  await expect.poll(() => stageColour(page, page.getByRole("link", { name: /^Open rev\d+ in 3D$/ }))).toEqual([0xc0, 0x20, 0x40]);
  await page.goto(`/workspaces/${line.workspace.id}/modules/infeed/model?view=look`);
  await expect(preview(page)).toHaveAttribute("data-detail", "full", { timeout: 30_000 });
  await expect(lookPanel(page).getByRole("radio", { name: "Custom" })).toBeChecked();
  await expect.poll(() => stageColour(page)).toEqual([0xc0, 0x20, 0x40]);

  // The factory has a page of its own: its space and its racks are saved with the background.
  await pick("Factory");
  await lookPanel(page).getByRole("button", { name: "Factory settings" }).click();
  await lookPanel(page).getByRole("slider", { name: "Space around machine" }).focus();
  await page.keyboard.press("ArrowRight");
  // Each side chooses what stands there: racks at the front too, full ones.
  await lookPanel(page).getByRole("button", { name: "Front: Empty floor" }).click();
  await page.getByRole("menuitemradio", { name: "Racks" }).click();
  await lookPanel(page).getByRole("radio", { name: "Full" }).click();
  await expect.poll(savedBackground).toEqual({ backdrop: "factory", colour: "#c02040", factory: { space: 4.5, zones: { front: "racks" }, fill: "full" } });
  // Shelf levels are only for racks; the floor and the crane are for every hall.
  await expect(lookPanel(page).getByRole("radiogroup", { name: "Shelf levels" }).getByRole("radio", { name: "4", exact: true })).toBeEnabled();
  // Concrete has its own colour. An epoxy floor takes the one you choose.
  await expect(lookPanel(page).getByRole("button", { name: "Floor colour", exact: true })).toBeDisabled();
  await lookPanel(page).getByRole("radio", { name: "Epoxy" }).click();
  await lookPanel(page).getByRole("button", { name: "Floor colour", exact: true }).click();
  await page.getByRole("textbox", { name: "Floor colour as hex" }).fill("#204060");
  await page.keyboard.press("Escape");
  await lookPanel(page).getByRole("switch", { name: "Overhead crane" }).click();
  await expect.poll(savedBackground).toMatchObject({ factory: { space: 4.5, zones: { front: "racks" }, floor: "epoxy", epoxy: "#204060", crane: true } });
  await lookPanel(page).getByRole("button", { name: "Scene", exact: true }).click();
  await lookPanel(page).getByRole("button", { name: "Factory settings" }).click();
  await expect(lookPanel(page).getByRole("button", { name: "Front: Racks" })).toBeVisible();
  // A preset sets every side at once. With no racks, their settings grey out.
  await lookPanel(page).getByRole("button", { name: "Presets" }).click();
  await page.getByRole("menuitem", { name: "Empty hall" }).click();
  await expect(lookPanel(page).getByRole("button", { name: "Back: Empty floor" })).toBeVisible();
  await expect(lookPanel(page).getByRole("radiogroup", { name: "Shelf levels" }).getByRole("radio", { name: "4", exact: true })).toBeDisabled();
  await expect.poll(savedBackground).toMatchObject({ factory: { zones: { left: "open", right: "open", back: "open", front: "open" }, crane: false } });
  await lookPanel(page).getByRole("button", { name: "Scene", exact: true }).click();

  // The colour is kept while another background shows; Reset scene takes every choice back.
  await pick("Dark studio");
  await expect.poll(savedBackground).toMatchObject({ backdrop: "studio-dark", colour: "#c02040" });
  await lookPanel(page).getByRole("button", { name: "Reset scene" }).click();
  await expect.poll(savedBackground).toBeUndefined();
  await expect(lookPanel(page).getByRole("radio", { name: "Default" })).toBeChecked();
  await expect.poll(() => stageColour(page)).toEqual(own);
});

test("a visual style draws the machine in another way, shows only the settings it has a use for, and is saved for everyone", { tag: ["@look"] }, async ({ page }) => {
  // The processor draws in place of the graphics chip the page is told about, so the picture is small.
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1100, height: 460 });
  const trouble: string[] = [];
  page.on("console", (message) => message.type() === "error" && trouble.push(message.text()));
  await reportGraphics(page, "Test graphics chip");
  await writeFile(modulePaths(line.workspace.path, "infeed").look, JSON.stringify({ format: 1, quality: { sharpness: 0.5 } }));
  const { pick } = await onLookPage(page);
  const wide = () => preview(page).locator("canvas").evaluate((canvas: HTMLCanvasElement) => canvas.width / canvas.clientWidth);
  const savedStyle = async () => (await savedLook()).style;
  const styles = lookPanel(page).getByRole("radiogroup", { name: "Visual style" });
  const backgrounds = lookPanel(page).getByRole("radiogroup", { name: "Background" }).getByRole("radio");
  const settings = (name: string) => lookPanel(page).getByRole("radiogroup", { name });
  await pick("Scene");
  await expect(styles.getByRole("radio", { name: "Shaded" })).toBeChecked();
  await expect(backgrounds).toHaveCount(8);
  const shaded = await brightness(page);
  await expect.poll(wide).toBeCloseTo(0.5, 1);

  // An outline is a drawing: it has no light, and a ground of its own or the factory's lines.
  await pick("Outline");
  await expect.poll(savedStyle).toEqual({ visual: "outline" });
  await expect(backgrounds).toHaveCount(2);
  await expect(settings("Lighting")).toHaveCount(0);
  await expect(settings("Main light")).toHaveCount(0);
  await expect.poll(() => brightness(page)).toBeGreaterThan(shaded + 2);

  // Realistic has every setting back.
  await pick("Realistic");
  await expect.poll(savedStyle).toEqual({ visual: "realistic" });
  await expect(backgrounds).toHaveCount(8);
  await expect(settings("Lighting")).toHaveCount(1);
  await expect(settings("Main light")).toHaveCount(1);
  // The sharpness set by hand, which has no setting here, waits for the shaded style. A slow computer goes down to Standard by itself.
  await expect.poll(wide).toBeGreaterThan(LEVELS.standard.sharpness - 0.05);

  await lookPanel(page).getByRole("button", { name: "Reset scene" }).click();
  await expect(styles.getByRole("radio", { name: "Shaded" })).toBeChecked();
  await expect.poll(savedStyle).toBeUndefined();
  expect(trouble).toEqual([]);
});

/** Opens the Scene tab of the test conveyor, whose saved look is `look`. */
async function onSceneOf(page: Page, look: object) {
  await processed(page, conveyor);
  await writeFile(modulePaths(line.workspace.path, "infeed").look, JSON.stringify({ format: 1, ...look }));
  await page.goto(`/workspaces/${line.workspace.id}/modules/infeed/model?view=look`);
  await expect(preview(page)).toHaveAttribute("data-detail", "full", { timeout: 30_000 });
  await lookPanel(page).getByRole("radio", { name: "Scene", exact: true }).click();
}

test("a computer with no graphics chip draws every style shaded, says why, and leaves the choice as it is", { tag: ["@look"] }, async ({ page }) => {
  await reportGraphics(page, "SwiftShader");
  await onSceneOf(page, { style: { visual: "outline" } });
  const styles = lookPanel(page).getByRole("radiogroup", { name: "Visual style" }).getByRole("radio");
  await expect(styles).toHaveCount(4);
  for (const style of await styles.all()) await expect(style).toBeDisabled();
  await expect(styles.first()).toBeChecked();
  await expect(lookPanel(page).getByText("Other styles need a graphics chip")).toBeVisible();
  // Another change of the look keeps the style for the computers that can draw it.
  await lookPanel(page).getByRole("radio", { name: "Dark studio" }).click();
  await expect.poll(savedLook).toMatchObject({ style: { visual: "outline" }, background: { backdrop: "studio-dark" } });
});

test("a browser with no WebGPU keeps the ray traced style off, says why, and offers the others", { tag: ["@look"] }, async ({ page }) => {
  // The processor draws in place of the graphics chip the page is told about, so the picture is small.
  await page.setViewportSize({ width: 1100, height: 460 });
  await reportGraphics(page, "Test graphics chip");
  await page.addInitScript(() => Object.defineProperty(navigator, "gpu", { value: undefined }));
  await onSceneOf(page, { style: { visual: "raytraced" } });
  const styles = lookPanel(page).getByRole("radiogroup", { name: "Visual style" });
  const traced = styles.getByRole("radio", { name: "Ray traced" });
  await expect(traced).toBeChecked();
  await expect(traced).toBeDisabled();
  await expect(lookPanel(page).getByText("Ray traced needs WebGPU and a newer graphics chip")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save image" })).toHaveCount(0);
  await styles.getByRole("radio", { name: "Shaded" }).click();
  await expect.poll(async () => (await savedLook()).style).toEqual({ visual: "shaded" });
});

test("undo and redo step through look changes, by button and by key, and the look settings never cover the view tools", { tag: ["@look"] }, async ({ page }) => {
  const { savedBackground, pick } = await onLookPage(page);
  const [undo, redo] = ["Undo", "Redo"].map((name) => page.getByRole("button", { name }));

  // The settings stand on the right side, and the bar at the bottom right stands beside them.
  await pick("Scene");
  const card = (await lookPanel(page).boundingBox())!;
  const tools = (await page.getByRole("toolbar", { name: "View" }).boundingBox())!;
  expect(tools.x + tools.width).toBeLessThanOrEqual(card.x);

  const before = await savedBackground();
  await expect(undo).toBeDisabled();
  await pick("Dark studio");
  await expect.poll(savedBackground).toMatchObject({ backdrop: "studio-dark" });
  await pick("Soft studio");
  await expect.poll(savedBackground).toMatchObject({ backdrop: "studio-soft" });
  await undo.click();
  await expect.poll(savedBackground).toMatchObject({ backdrop: "studio-dark" });
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(savedBackground).toEqual(before);
  await expect(undo).toBeDisabled();
  await redo.click();
  await expect.poll(savedBackground).toMatchObject({ backdrop: "studio-dark" });
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(savedBackground).toMatchObject({ backdrop: "studio-soft" });
  await expect(redo).toBeDisabled();
});

test("the builder changes the material of every part in a colour, or of one part, and it is saved for everyone", { tag: ["@look"] }, async ({ page }) => {
  // The list names each CAD colour with the material Kinemate guessed from it, and how many parts have it.
  const { pick, savedMaterials, list } = await onMaterials(page);
  const first = list.getByRole("button").first();
  const colour = (await first.textContent())!.match(/#[0-9a-f]{6}/)![0];
  const count = String(Number.parseInt((await first.textContent())!.split(colour)[1].replace(",", ""), 10));
  await expect(first).not.toHaveAccessibleName(/Changed/);

  // Pointing at a material marks its parts in the 3D view.
  await first.hover();
  await expect(preview(page)).toHaveAttribute("data-marked", count);
  await lookPanel(page).getByRole("radio", { name: "Materials" }).hover();
  await expect(preview(page)).not.toHaveAttribute("data-marked");

  // A finish changes every part of that colour, and is saved under the colour.
  await first.click();
  await pick("Rubber");
  await expect.poll(savedMaterials).toEqual({ byColour: { [colour]: { finish: "rubber" } } });
  await expect(first).toContainText("rubber");
  await expect(first).toHaveAccessibleName(/Changed/);
  await lookPanel(page).getByRole("button", { name: "Reset material", exact: true }).click();
  await expect.poll(savedMaterials).toBeUndefined();
  await pick("Rubber");
  await expect.poll(savedMaterials).toEqual({ byColour: { [colour]: { finish: "rubber" } } });

  // A selected part gets a material of its own: its card leads straight to it.
  await page.getByRole("navigation", { name: "Module pages" }).getByRole("link", { name: "Model" }).click();
  await parts(page).getByRole("list").getByRole("button", { name: /^Cable Tray /, exact: true }).click();
  const tray = (await preview(page).getAttribute("data-selected"))!;
  await page.getByRole("region", { name: "Selected part" }).getByRole("link", { name: "Open in Look" }).click();
  await expect(lookPanel(page).getByRole("radio", { name: "Materials" })).toBeChecked();
  // The address still names the part, so a reload keeps it selected.
  await expect.poll(() => new URL(page.url()).searchParams.get("part")).toBe(tray);
  await expect(lookPanel(page).getByText(tray.split("/").at(-1)!, { exact: true })).toBeVisible();
  await pick("Polished");
  await expect.poll(savedMaterials).toEqual({ byColour: { [colour]: { finish: "rubber" } }, byPart: { [tray]: { finish: "polished" } } });
  await expect(lookPanel(page)).toContainText("Polished · Set for this part");

  // With a part selected, Reset takes back that part's choice only.
  await lookPanel(page).getByRole("button", { name: "Reset this part" }).click();
  await expect.poll(savedMaterials).toEqual({ byColour: { [colour]: { finish: "rubber" } } });
  await expect(lookPanel(page).getByRole("button", { name: "Reset this part" })).toBeDisabled();

  // A multi-colour sub-assembly set to Paint still offers the colour picker.
  await page.getByRole("button", { name: "Parts" }).click();
  const root = parts(page).getByRole("list").getByRole("button").first();
  await root.click();
  const assembly = (await preview(page).getAttribute("data-selected"))!;
  await expect(lookPanel(page)).toContainText("Uses the materials of its colours");
  await pick("Paint");
  const picker = await openColourPicker(page);
  await picker.getByRole("textbox", { name: "Colour as hex" }).fill("#336699");
  await expect.poll(savedMaterials).toEqual({ byColour: { [colour]: { finish: "rubber" } }, byPart: { [assembly]: { finish: "paint", colour: "#336699" } } });
  await picker.getByRole("button", { name: "Close" }).click();
  await expect(picker).toBeHidden();

  // Esc takes the selection off; Reset materials takes every choice back.
  await page.keyboard.press("Escape");
  await expect(preview(page)).not.toHaveAttribute("data-selected");
  await expect(list).toBeVisible();
  await lookPanel(page).getByRole("button", { name: "Reset materials" }).click();
  await expect.poll(savedMaterials).toBeUndefined();
});

test("several parts selected show their material when it is the same, and one choice changes them all", { tag: ["@look"] }, async ({ page, baseURL }) => {
  const { savedMaterials, list } = await onMaterials(page);
  const colours = (await list.getByRole("button").allTextContents()).map((words) => words.match(/#[0-9a-f]{6}/)![0]);
  const window = await page.evaluate(() => sessionStorage.getItem("kinemate.window"));
  const steel = { byColour: Object.fromEntries(colours.map((colour) => [colour, { finish: "steel" }])) };

  // A cable tray and a pallet have CAD colours of their own.
  await page.getByRole("navigation", { name: "Module pages" }).getByRole("link", { name: "Model" }).click();
  const tree = parts(page).getByRole("list");
  await tree.getByRole("button", { name: /^Pallet \(SUB\) ×/ }).click();
  await tree.getByRole("button", { name: "Expand Pallet (SUB):1" }).click();
  await tree.getByRole("button", { name: "Pallet Plate 320:1", exact: true }).click();
  await tree.getByRole("button", { name: /^Cable Tray /, exact: true }).click({ modifiers: ["ControlOrMeta"] });
  await page.getByRole("region", { name: "Selected parts" }).getByRole("link", { name: "Open in Look" }).click();
  await expect(lookPanel(page)).toContainText("Different materials");

  // The same material on every colour is the same on both, whatever their CAD colours are.
  await ask(baseURL!, `workspaces/${line.workspace.id}/modules/infeed/look`, { window, materials: steel });
  await page.reload();
  await expect(lookPanel(page)).toContainText("2 parts");
  await expect(lookPanel(page)).toContainText("Steel");
  await expect(lookPanel(page)).not.toContainText("Different materials");

  // One choice is for both, and Reset takes back both.
  await lookPanel(page).getByRole("radio", { name: "Glass", exact: true }).click();
  await expect.poll(async () => Object.values((await savedMaterials())?.byPart ?? {})).toEqual([{ finish: "glass" }, { finish: "glass" }]);
  await lookPanel(page).getByRole("button", { name: "Reset these parts" }).click();
  await expect.poll(savedMaterials).toEqual(steel);
});

test("a material chosen on one copy of a part shows on every copy, and Reset works from any copy", { tag: ["@look"] }, async ({ page }) => {
  const truth = await conveyorTruth();
  await processed(page, conveyor);
  await page.getByRole("link", { name: "Model" }).click();
  const savedMaterials = async () => (await savedLook()).materials;
  const [palletA, palletB] = truth.pallets.map((pallet: { path: string }) => pallet.path);
  const plateOf = (pallet: string) => `${truth.name}/${pallet}/Pallet Plate 320:1`;
  const tree = parts(page).getByRole("list");
  const unselectedPlate = tree.getByRole("button", { name: "Pallet Plate 320:1", exact: true, pressed: false });
  const toModel = () => page.getByRole("navigation", { name: "Module pages" }).getByRole("link", { name: "Model" }).click();
  const toMaterial = () => page.getByRole("region", { name: "Selected part" }).getByRole("link", { name: "Open in Look" }).click();
  const copies = `Glass · Set for all ${truth.pallets.length} copies`;

  // Glass on the plate of one pallet changes every plate, and is saved under that plate.
  await tree.getByRole("button", { name: /^Pallet \(SUB\) ×/ }).click();
  await tree.getByRole("button", { name: `Expand ${palletA}` }).click();
  await unselectedPlate.click();
  await toMaterial();
  await lookPanel(page).getByRole("radio", { name: "Glass", exact: true }).click();
  await expect.poll(savedMaterials).toEqual({ byPart: { [plateOf(palletA)]: { finish: "glass" } } });
  await expect(lookPanel(page)).toContainText(copies);

  // The plate of another pallet shows the same glass, and Reset there takes it back from every plate.
  // The tree opens at the plate still selected, so the other pallet's plate is the one not pressed.
  await toModel();
  await tree.getByRole("button", { name: `Expand ${palletB}` }).click();
  await unselectedPlate.click();
  await toMaterial();
  await expect(preview(page)).toHaveAttribute("data-selected", plateOf(palletB));
  await expect(lookPanel(page)).toContainText(copies);
  await lookPanel(page).getByRole("button", { name: "Reset this part" }).click();
  await expect.poll(savedMaterials).toBeUndefined();
  await expect(lookPanel(page)).toContainText("Same as its colour");
});

test("the conveyor opens with its fasteners hidden, the note shows them, and the builder's answer holds for every copy", { tag: ["@model"] }, async ({ page }) => {
  const truth = await conveyorTruth();
  const fasteners = truth.fasteners as string[];
  await processed(page, conveyor);
  await page.getByRole("link", { name: "Model" }).click();
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  const note = page.getByRole("status").filter({ hasText: /^(\d+ fasteners hidden|Fasteners shown)/ });
  await expect(note).toContainText(`${fasteners.length} fasteners hidden`);
  await expect(preview(page)).toHaveAttribute("data-hidden", String(fasteners.length));

  // The note shows them all, and hides them all again.
  await note.getByRole("button", { name: "Show" }).click();
  await expect(preview(page)).not.toHaveAttribute("data-hidden");
  await expect(note).toContainText("Fasteners shown");
  await note.getByRole("button", { name: "Hide" }).click();
  await expect(preview(page)).toHaveAttribute("data-hidden", String(fasteners.length));

  // The builder says a washer is no fastener: every washer comes back, also after a reload.
  const washers = fasteners.filter((at) => at.includes("/Washer M6:"));
  const opened = new URL(page.url());
  opened.searchParams.set("part", `${truth.name}/${washers[0]}`);
  await page.goto(opened.toString());
  const answer = page.getByRole("region", { name: "Selected part" }).getByRole("radiogroup", { name: "Is it a fastener" });
  await expect(answer.getByRole("radio", { name: "Yes" })).toBeChecked();
  await answer.getByRole("radio", { name: "No" }).click();
  await expect(answer.getByRole("radio", { name: "No" })).toBeChecked();
  const others = fasteners.length - washers.length;
  await expect(note).toContainText(`${others} fasteners hidden`);
  await expect(preview(page)).toHaveAttribute("data-hidden", String(others));
  await page.reload();
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  await expect(preview(page)).toHaveAttribute("data-hidden", String(others));

  // Yes again repeats what Kinemate found by the name, so the answer is taken back.
  await answer.getByRole("radio", { name: "Yes" }).click();
  await expect(preview(page)).toHaveAttribute("data-hidden", String(fasteners.length));
  const savedAnswers = async () => JSON.parse(await readFile(modulePaths(line.workspace.path, "infeed").look, "utf8")).fasteners;
  expect(await savedAnswers()).toBeUndefined();

  // Two quick answers are saved in the order they were given, even when the first is slow on its way.
  const plan: ("slow" | "fail")[] = ["slow"];
  const rereads: "fail"[] = [];
  await page.route("**/revisions/*/fasteners", async (route) => {
    const step = route.request().method() === "POST" ? plan.shift() : rereads.shift();
    if (step === "slow") await new Promise((done) => setTimeout(done, 600));
    if (step === "fail") await route.fulfill({ status: 500, json: { error: { code: "INTERNAL", message: "The disk is full." } } });
    else await route.continue();
  });
  let saves = 0;
  page.on("requestfinished", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/fasteners")) saves++;
  });
  const noThenYes = async () => {
    saves = 0;
    await answer.getByRole("radio", { name: "No" }).click();
    await answer.getByRole("radio", { name: "Yes" }).click();
    await expect.poll(() => saves).toBe(2);
  };
  await noThenYes();
  await expect(answer.getByRole("radio", { name: "Yes" })).toBeChecked();
  await expect(preview(page)).toHaveAttribute("data-hidden", String(fasteners.length));
  expect(await savedAnswers()).toBeUndefined();

  // When the second of them fails, and so does reading the list again, the card still shows the
  // first, as the file has it.
  plan.push("slow", "fail");
  rereads.push("fail");
  await noThenYes();
  await expect(answer.getByRole("radio", { name: "No" })).toBeChecked();
  await expect(preview(page)).toHaveAttribute("data-hidden", String(others));
  expect(await savedAnswers()).toBeDefined();
});

test("the slider hides every part smaller than a size, this browser keeps it, and Show all brings them back", { tag: ["@model"] }, async ({ page }) => {
  const truth = await conveyorTruth();
  const fasteners = (truth.fasteners as string[]).length;
  const leaves = (truth.counts as { leafInstances: number }).leafInstances;
  await processed(page, conveyor);
  await page.getByRole("link", { name: "Model" }).click();
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  await expect(preview(page)).toHaveAttribute("data-hidden", String(fasteners));
  const hiddenNow = async () => Number(await preview(page).getAttribute("data-hidden"));

  // Five steps up is 50 mm: the small parts go too, and the card says how many. The long rails and
  // legs stay, so not every part is hidden.
  await page.getByRole("button", { name: "Display" }).click();
  const slider = displayCard(page).getByRole("slider", { name: "Hide small parts" });
  await slider.focus();
  for (let step = 0; step < 5; step++) await slider.press("ArrowRight");
  await expect(displayCard(page)).toContainText("Under 50 mm");
  const count = displayCard(page).getByRole("status");
  await expect(count).toHaveText(/^\d+ parts hidden$/);
  const small = Number((await count.textContent())!.split(" ")[0]);
  await expect.poll(hiddenNow).toBeGreaterThan(fasteners);
  const hidden = await hiddenNow();
  expect(hidden).toBeGreaterThanOrEqual(small);
  expect(hidden).toBeLessThan(leaves);

  // This browser keeps the size.
  await page.reload();
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  await expect(preview(page)).toHaveAttribute("data-hidden", String(hidden));

  // Show all shows every part, and the slider goes back to Off.
  await parts(page).getByRole("button", { name: /^Show all/ }).click();
  await expect(preview(page)).not.toHaveAttribute("data-hidden");
  await page.getByRole("button", { name: "Display" }).click();
  await expect(displayCard(page)).toContainText("Off");
});

test("Add to chat points Kinora at one copy of a part: a numbered chip above the chat's box, and its pin in 3D", { tag: ["@model", "@chat"] }, async ({ page }) => {
  await processed(page, conveyor);
  await openModel(page);
  const tree = parts(page).getByRole("list");
  await tree.getByRole("button", { name: /^Pallet \(SUB\)/ }).click();
  await stillBox(tree.getByRole("listitem").last());
  // From the part's menu, with the chat shut: the bar at the foot of the stage opens wide with the part as
  // chip 1, ready for your words, and the chat stays shut.
  await tree.getByRole("button", { name: "More for Pallet (SUB):6" }).click();
  await page.getByRole("menuitem", { name: "Add to chat" }).click();
  const chips = page.getByRole("list", { name: "Chosen for the message" });
  await expect(chips.getByRole("listitem")).toHaveText(["1Pallet (SUB):6"]);
  await expect(page.getByRole("textbox", { name: "Message Kinora" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Close chat" })).toHaveCount(0);
  await expect(preview(page)).toHaveAttribute("data-pins", "1");
  // While you write on the bar, the cards step aside; leave it and they come back. The same part again
  // stays one chip. Take it off and its pin goes.
  await page.getByRole("textbox", { name: "Message Kinora" }).blur();
  await tree.getByRole("button", { name: "More for Pallet (SUB):6" }).click();
  await page.getByRole("menuitem", { name: "Add to chat" }).click();
  await expect(chips.getByRole("listitem")).toHaveCount(1);
  // It keeps its number also beside another part, so "@1" in your words still means it.
  for (const pallet of ["Pallet (SUB):5", "Pallet (SUB):6"]) {
    await page.getByRole("textbox", { name: "Message Kinora" }).blur();
    await tree.getByRole("button", { name: `More for ${pallet}` }).click();
    await page.getByRole("menuitem", { name: "Add to chat" }).click();
  }
  await expect(chips.getByRole("listitem")).toHaveText(["2Pallet (SUB):5", "1Pallet (SUB):6"]);
  for (const pallet of ["Pallet (SUB):5", "Pallet (SUB):6"]) await chips.getByRole("button", { name: `Remove ${pallet}` }).click();
  await expect(preview(page)).not.toHaveAttribute("data-pins");
});

test("Shift and a click select several parts, and every action works on all of them at once", { tag: ["@model", "@chat"] }, async ({ page }) => {
  await processed(page, conveyor);
  await openModel(page);
  const tree = parts(page).getByRole("list");
  const card = page.getByRole("region", { name: "Selected parts" });
  const pallet = (at: number) => tree.getByRole("button", { name: `Pallet (SUB):${at}`, exact: true });
  const selected = async () => ((await preview(page).getAttribute("data-selected")) ?? "").split("\n").map((path) => path.split("/").at(-1)).filter(Boolean).sort();
  const three = ["Pallet (SUB):2", "Pallet (SUB):3", "Pallet (SUB):4"];
  await tree.getByRole("button", { name: /^Pallet \(SUB\) ×/ }).click();
  await stillBox(tree.getByRole("listitem").last());

  // In the tree: Shift takes every row from the last click to this one, and ⌘ or Ctrl one row more or less.
  await pallet(2).click();
  await pallet(4).click({ modifiers: ["Shift"] });
  await expect.poll(selected).toEqual(three);
  await expect(pallet(3)).toHaveAttribute("aria-pressed", "true");
  await pallet(3).click({ modifiers: ["ControlOrMeta"] });
  await expect.poll(selected).toEqual(["Pallet (SUB):2", "Pallet (SUB):4"]);
  await pallet(3).click({ modifiers: ["ControlOrMeta"] });
  await expect.poll(selected).toEqual(three);
  // Copies of one design share one numbered line on the card.
  await expect(card.getByRole("listitem")).toHaveText(["1Pallet (SUB)×3"]);

  // Beside the machine a click with Shift changes nothing, and the address opens with the same parts.
  const beside = (await page.getByRole("separator", { name: "Resize the right side" }).boundingBox())!;
  await page.keyboard.down("Shift");
  await page.mouse.click(beside.x - 40, beside.y + 120);
  await page.keyboard.up("Shift");
  await expect.poll(selected).toEqual(three);
  await page.reload();
  await expect(preview(page)).toHaveAttribute("data-detail", "full", { timeout: 30_000 });
  await expect.poll(selected).toEqual(three);

  // One key hides them all, and one Undo brings them all back.
  const before = Number((await preview(page).getAttribute("data-hidden")) ?? 0);
  const hidden = async () => Number((await preview(page).getAttribute("data-hidden")) ?? 0) - before;
  await page.keyboard.press("h");
  await expect.poll(hidden).toBeGreaterThan(2);
  await expect(card.getByRole("button", { name: "Show", exact: true })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(hidden).toBe(0);

  // A right-click on one of them is about them all. Add to chat gives each its own number.
  await pallet(3).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Add to chat" }).click();
  await expect(page.getByRole("list", { name: "Chosen for the message" }).getByRole("listitem")).toHaveCount(3);
  await expect(preview(page)).toHaveAttribute("data-pins", "3");
  await page.getByRole("textbox", { name: "Message Kinora" }).blur();
  // Also on a part inside one of them.
  await tree.getByRole("button", { name: "Expand Pallet (SUB):3" }).click();
  await tree.getByRole("button", { name: "Pallet Plate 320:1", exact: true }).click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Add to chat" })).toBeVisible();
  await expect.poll(selected).toEqual(three);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  // On a part outside of them it is about that part alone.
  await pallet(5).click({ button: "right" });
  await expect.poll(selected).toEqual(["Pallet (SUB):5"]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();

  // In 3D a click with Shift adds the part under the pointer, and the same click again takes it out.
  await page.keyboard.press("Escape");
  await expect(preview(page)).not.toHaveAttribute("data-selected");
  const machine = await stillModel(page);
  const middle = [(machine.left + machine.right) / 2, (machine.top + machine.bottom) / 2] as const;
  await pallet(2).click();
  await page.keyboard.down("Shift");
  await page.mouse.click(...middle);
  await expect.poll(async () => (await selected()).length).toBe(2);
  await page.mouse.click(...middle);
  await expect.poll(selected).toEqual(["Pallet (SUB):2"]);
  await page.keyboard.up("Shift");
});

test("Select all copies selects every copy of a part in the machine, from its card, its menu and by its keys", { tag: ["@model"] }, async ({ page }) => {
  const truth = await conveyorTruth();
  await processed(page, conveyor);
  await openModel(page);
  const tree = parts(page).getByRole("list");
  const one = page.getByRole("region", { name: "Selected part", exact: true });
  const several = page.getByRole("region", { name: "Selected parts", exact: true });
  const plates = truth.pallets.map(({ path: pallet }: { path: string }) => `${truth.name}/${pallet}/Pallet Plate 320:1`).sort();
  const selected = async () => ((await preview(page).getAttribute("data-selected")) ?? "").split("\n").filter(Boolean).sort();
  const plate = tree.getByRole("button", { name: "Pallet Plate 320:1", exact: true }).first();
  await tree.getByRole("button", { name: /^Pallet \(SUB\) ×/ }).click();
  await tree.getByRole("button", { name: `Expand ${truth.pallets[0].path}` }).click();

  // Each plate is in a pallet of its own, and all of them are found.
  await plate.click();
  await expect(one).toContainText(`One of ${plates.length}`);
  await one.getByRole("button", { name: "Select all" }).click();
  await expect.poll(selected).toEqual(plates);
  await expect(several.getByRole("listitem")).toHaveText([`1Pallet Plate 320×${plates.length}`]);

  await plate.click();
  await expect.poll(selected).toHaveLength(1);
  await page.keyboard.press("ControlOrMeta+Alt+a");
  await expect.poll(selected).toEqual(plates);

  await plate.click();
  await plate.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Select all copies" }).click();
  await expect.poll(selected).toEqual(plates);
  // With all of them selected there is no more to add.
  await plate.click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Fit to screen" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Select all copies" })).toHaveCount(0);
});

test("Show only leaves out the rest of the machine, keeps what you hid, and the rest comes back as it was", { tag: ["@model"] }, async ({ page }) => {
  const truth = await conveyorTruth();
  const unit = "Pop-up Unit (SUB):1";
  const inUnit = (truth.groups.popup as string[])[0]!;
  expect(inUnit).toContain(`${unit}/`);
  await processed(page, conveyor);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openModel(page);
  const tree = parts(page).getByRole("list");
  const card = page.getByRole("region", { name: "Selected part" });
  const note = page.getByRole("status").filter({ hasText: "Showing only" });
  const area = (box: { left: number; right: number; top: number; bottom: number }) => (box.right - box.left) * (box.bottom - box.top);
  const whole = area(await stillModel(page));

  // You hid the cable tray yourself.
  const tray = tree.getByRole("listitem").filter({ hasText: "Cable Tray" });
  await tray.hover();
  await tray.getByRole("button", { name: /^Hide Cable Tray/ }).click();
  await expect(tray.getByRole("button", { name: /^Show Cable Tray/ })).toBeVisible();
  const yours = await preview(page).getAttribute("data-hidden");

  // Show only the pop-up unit: everything beside it reads as hidden, and much less of the machine is drawn.
  await tree.getByRole("button", { name: unit, exact: true }).click();
  await card.getByRole("button", { name: "Show only", exact: true }).click();
  await expect(note).toContainText(unit);
  await expect(tree.getByRole("button", { name: /^Show Belt Module/ })).toBeVisible();
  await expect.poll(async () => area((await drawnModel(page))!)).toBeLessThan(whole / 4);

  // The card and I take it back, and what you hid stays hidden.
  await expect(card.getByRole("button", { name: "Show the rest" })).toBeVisible();
  await page.keyboard.press("i");
  await expect(note).toBeHidden();
  await expect(preview(page)).toHaveAttribute("data-hidden", yours!);
  await expect(tray.getByRole("button", { name: /^Show Cable Tray/ })).toBeVisible();

  // Showing a part it left out ends it too.
  await page.keyboard.press("i");
  await expect(note).toBeVisible();
  await tree.getByRole("button", { name: /^Show Belt Module/ }).click();
  await expect(note).toBeHidden();
  await expect(preview(page)).toHaveAttribute("data-hidden", yours!);
});

test("the builder saves views for everyone, renames and moves them, and Shift and a number go back to one", { tag: ["@model"] }, async ({ page, baseURL }) => {
  await processed(page, conveyor);
  // Views jump instead of gliding, so each picture is taken where the camera ends.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openModel(page);
  const names = async () => ((await savedLook()).views ?? []).map((saved: { name: string }) => saved.name);
  const views = page.getByRole("dialog", { name: "Views" });
  const saveView = async (name: string) => {
    await page.getByRole("button", { name: "Views" }).click();
    await views.getByLabel("View name").fill(name);
    await views.getByRole("button", { name: "Save view" }).click();
    await page.keyboard.press("Escape");
    await expect(views).toBeHidden();
  };
  const whole = await stillModel(page);
  await page.keyboard.press("4");
  const fromRight = await movedModel(page, whole);
  await saveView("Right end");
  await page.keyboard.press("5");
  const fromTop = await movedModel(page, fromRight);
  await saveView("Top");
  await expect.poll(names).toEqual(["Right end", "Top"]);

  // Shift+2 goes to the second, Shift+1 to the first.
  await page.keyboard.press("Shift+Digit1");
  await expect.poll(async () => drift((await drawnModel(page))!, fromRight)).toBeLessThanOrEqual(2);
  await page.keyboard.press("Shift+Digit2");
  await expect.poll(async () => drift((await drawnModel(page))!, fromTop)).toBeLessThanOrEqual(2);

  // Renamed in place, then moved to the top with the arrow key on its grip: it takes Shift+1.
  await page.getByRole("button", { name: "Views" }).click();
  await views.getByRole("button", { name: "Rename Top" }).click();
  await views.getByLabel("New name for Top").fill("From above");
  await page.keyboard.press("Enter");
  await expect(views.getByRole("button", { name: "Rename From above" })).toBeFocused();
  await views.getByRole("button", { name: "Move From above" }).press("ArrowUp");
  await expect(views.getByRole("listitem").first()).toContainText("From above");
  // Escape keeps the old name.
  await views.getByRole("button", { name: "Rename Right end" }).click();
  await views.getByLabel("New name for Right end").fill("Wrong");
  await page.keyboard.press("Escape");
  await expect(views.getByRole("button", { name: "Rename Right end" })).toBeFocused();
  await expect.poll(names).toEqual(["From above", "Right end"]);
  await page.keyboard.press("Escape");
  await page.keyboard.press("0");
  await page.keyboard.press("Shift+Digit1");
  await expect.poll(async () => drift((await drawnModel(page))!, fromTop)).toBeLessThanOrEqual(2);

  // It is in look.json, so it is still there after a reload. A deleted view comes back with undo.
  await page.reload();
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  await page.getByRole("button", { name: "Views" }).click();
  // Deleting asks first, like every delete.
  await views.getByRole("button", { name: "Delete Right end" }).click();
  await page.getByRole("dialog", { name: "Delete Right end?" }).getByRole("button", { name: "Delete view" }).click();
  await expect.poll(names).toEqual(["From above"]);
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(names).toEqual(["From above", "Right end"]);

  // Another window of yours builds while a name is typed here: the field goes, and the name stays as it is saved.
  await page.getByRole("button", { name: "Views" }).click();
  await views.getByRole("button", { name: "Rename Right end" }).click();
  await views.getByLabel("New name for Right end").fill("Mine");
  await ask(baseURL!, `workspaces/${line.workspace.id}/modules/infeed/lock`, { window: crypto.randomUUID(), action: "take" });
  await expect(views.getByLabel("View name")).toBeHidden({ timeout: 10_000 });
  await expect(views.getByLabel("New name for Right end")).toBeHidden();
  await expect(views.getByRole("listitem")).toContainText(["From above", "Right end"]);
});

test("a view that says its parts frames them afresh from its own side, and from ten views on a search finds one", { tag: ["@model"] }, async ({ page }) => {
  const truth = await conveyorTruth();
  const foot = `${truth.name}/Frame (SUB):1/Levelling Foot M12:1`;
  await processed(page, conveyor);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openModel(page);
  // A view saved from the right, of the whole machine, then said to be for one foot, as Kinora's are.
  await page.keyboard.press("4");
  await page.getByRole("button", { name: "Views" }).click();
  const views = page.getByRole("dialog", { name: "Views" });
  await views.getByLabel("View name").fill("Foot");
  await views.getByRole("button", { name: "Save view" }).click();
  await expect.poll(async () => (await savedLook()).views?.length).toBe(1);
  const look = await savedLook();
  const others = Array.from({ length: 9 }, (_, at) => ({ ...look.views[0], id: `other-${at + 2}`, name: `View ${at + 2}` }));
  await writeFile(modulePaths(line.workspace.path, "infeed").look, JSON.stringify({ ...look, views: [{ ...look.views[0], parts: [foot] }, ...others] }));

  // The foot fitted from the right, by hand, is the picture the view must give.
  const opened = new URL(page.url());
  opened.searchParams.set("part", foot);
  await page.goto(opened.toString());
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  const whole = await stillModel(page);
  await page.keyboard.press("4");
  const fromRight = await movedModel(page, whole);
  const card = page.getByRole("region", { name: "Selected part" });
  await card.getByRole("button", { name: "Fit to screen" }).click();
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  const fitted = await movedModel(page, fromRight);

  await page.keyboard.press("0");
  await expect.poll(async () => drift((await drawnModel(page))!, fitted)).toBeGreaterThan(40);
  await page.keyboard.press("Shift+Digit1");
  await expect.poll(async () => drift((await drawnModel(page))!, fitted)).toBeLessThanOrEqual(2);

  // Once the view you found is deleted, the search still leads back to the others.
  await page.getByRole("button", { name: "Views" }).click();
  const find = views.getByRole("textbox", { name: "Find a view" });
  await find.fill("View 10");
  await views.getByRole("button", { name: "Delete View 10" }).click();
  await page.getByRole("dialog", { name: "Delete View 10?" }).getByRole("button", { name: "Delete view" }).click();
  await expect(views.getByRole("listitem")).toHaveText("No matching views.");
  await find.fill("");
  await expect(views.getByRole("listitem")).toHaveCount(9);
});

test("Fit frames the selected part, and F frames the whole model again once nothing is selected", { tag: ["@model"] }, async ({ page }) => {
  const truth = await conveyorTruth();
  await processed(page, conveyor);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openModel(page);
  const framed = await stillModel(page);

  const opened = new URL(page.url());
  opened.searchParams.set("part", `${truth.name}/Frame (SUB):1/Levelling Foot M12:1`);
  await page.goto(opened.toString());
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  const card = page.getByRole("region", { name: "Selected part" });
  await card.getByRole("button", { name: "Fit to screen" }).click();
  // Close to one foot, the machine around it reaches past the picture.
  await expect.poll(async () => drift((await drawnModel(page))!, framed)).toBeGreaterThan(40);

  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  // The part's side folds again, so the machine has the same room as before.
  await page.getByRole("button", { name: "Collapse panel" }).click();
  await page.keyboard.press("f");
  await expect.poll(async () => drift((await drawnModel(page))!, framed)).toBeLessThanOrEqual(2);
});

test("someone who isn't building can try a light, it is never saved, and Reset or starting to build brings the saved one back", { tag: ["@look", "@teamwork"] }, async ({ page }) => {
  await processed(page, conveyor);
  await stopWithoutSaving(page);
  await page.getByRole("link", { name: "Look" }).first().click();
  await page.waitForURL(/view=look/);
  await expect(lookPanel(page)).toBeVisible({ timeout: 30_000 });

  await lookPanel(page).getByRole("radio", { name: "Side" }).click();
  const banner = page.getByRole("status").filter({ hasText: "Look preview" });
  await expect(banner).toContainText("Only the builder can save it.");
  await expect(lookPanel(page).getByRole("status", { name: "Look" })).toHaveText("Only the builder can save");
  // Longer than a save takes to start: nothing was written.
  await page.waitForTimeout(800);
  expect(await savedLight()).toBeUndefined();

  await banner.getByRole("button", { name: "Reset" }).click();
  await expect(banner).toBeHidden();
  const top = lookPanel(page).getByRole("radio", { name: "Top", exact: true });
  await expect(top).toBeChecked();

  await lookPanel(page).getByRole("radio", { name: "Side" }).click();
  await expect(banner).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "Start building" }).click();
  await expect(page.getByRole("main").getByRole("button", { name: "Building: you" })).toBeVisible();
  await expect(banner).toBeHidden();
  await expect(top).toBeChecked();
  await expect(lookPanel(page).getByRole("status", { name: "Look" })).toHaveText("Saved");
});

/**
 * The longest the page may stand still while the model opens, in ms. On this test's computer, with
 * no graphics chip, the longest was 0.2 s on an M-series Mac. Preparing the room's reflections
 * there took 1 s and more, and CI's computers are about three times slower.
 */
const LONGEST_FREEZE = 1_500;

test("opening the model never holds the page still for long", { tag: ["@model"] }, async ({ page }) => {
  // Without a graphics chip the page itself waits for every picture. CI has none; say so here too,
  // so the test checks the same thing on a computer that has one.
  await reportGraphics(page, "SwiftShader");
  await watchLongTasks(page);
  await processed(page, conveyor);
  await longTasks(page);
  await openModelPage(page);
  const tasks = await longTasks(page);
  console.log(`Opening the model held the page ${tasks.length} times: ${tasks.join(", ")} ms.`);
  expect(Math.max(0, ...tasks)).toBeLessThan(LONGEST_FREEZE);
});

test("a long machine seen at an angle fills the free space, not just its box", { tag: ["@model"] }, async ({ page }) => {
  await processed(page, longLine);
  await openFramed(page);
});

test("the 3D file draws every part of the part list once, in its place, sharing repeated parts", { tag: ["@model"] }, async ({ page }) => {
  const truth = await conveyorTruth();
  await processed(page, conveyor);

  const cache = modulePaths(line.workspace.path, "infeed").revisionCache("rev01");
  const parts = PartsFile.parse(JSON.parse(await readFile(cache.parts, "utf8")));
  const file = await page.request.get(`/api/workspaces/${line.workspace.id}/modules/infeed/revisions/rev01/model/model.glb`);
  expect(file.ok()).toBe(true);
  const copies = drawnCopies(await readModel(await file.body()));
  expect(copies.map((copy) => copy.path).sort()).toEqual(parts.parts.map((part) => part.path).sort());

  // Within 1 mm: the triangles are within 0.6 mm of the real surface.
  for (const pallet of truth.pallets as { path: string; x: number; y: number }[]) {
    const plate = copies.find((copy) => copy.path === `${truth.name}/${pallet.path}/Pallet Plate 320:1`)!;
    const [low, high] = worldBox(plate).map((corner) => corner.map((metres) => metres * 1000));
    expect(Math.abs(low[1] - pallet.y)).toBeLessThan(1);
    expect(Math.abs((low[0] + high[0]) / 2 - pallet.x)).toBeLessThan(1);
    expect(Math.abs((low[2] + high[2]) / 2)).toBeLessThan(1);
  }

  // The far-away version: the same copies in the same order, each within 3 mm of the full one.
  const far = drawnCopies(await readModel(await readFile(path.join(cache.modelFolder, "model-far.glb"))));
  expect(far.map((copy) => copy.path)).toEqual(copies.map((copy) => copy.path));
  for (const [i, copy] of far.entries()) {
    const near = worldBox(copies[i]).flat();
    worldBox(copy)
      .flat()
      .forEach((metres, axis) => expect(Math.abs(metres - near[axis])).toBeLessThan(0.003));
  }

  // One drawing per different shape and colour, never one per copy.
  const meshes = new Set(copies.map((copy) => copy.mesh));
  expect(meshes.size).toBe(truth.counts.uniqueParts);
  await page.getByRole("link", { name: "Model" }).click();
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  const pieces = [...meshes].reduce((sum, mesh) => sum + mesh.listPrimitives().length, 0);
  await expect(preview(page)).toHaveAttribute("data-drawings", String(pieces));
  expect(pieces).toBeLessThan(copies.length / 5);
});

test("@share a processed module opens from its cache: made again by itself once deleted, and opened by a teammate without a worker", { tag: ["@model", "@teamwork"] }, async ({ browser, page }) => {
  await processed(page, conveyor);

  // With the cache deleted, starting to build processes the newest revision again without a
  // click. The shapes come from this computer's reopen copy, so they aren't built again.
  await stopWithoutSaving(page);
  const paths = modulePaths(line.workspace.path, "infeed");
  await rm(paths.cache, { recursive: true });
  await page.getByRole("main").getByRole("button", { name: "Start building" }).click();
  const made = path.join(paths.revisionCache("rev01").modelFolder, "model.json");
  await expect.poll(() => existsSync(made), { timeout: 60_000 }).toBe(true);
  await expect(ready(page)).toBeVisible();
  const model = ModelFile.parse(JSON.parse(await readFile(made, "utf8")));
  expect(Object.keys(model.seconds)).toEqual(expect.arrayContaining(["read", "triangles", "model"]));
  expect(Object.keys(model.seconds)).not.toContain("shapes");

  // A teammate opens the Model page: the tree and the preview come straight from the cache. How
  // fast they show is checked with the Mac's own graphics in reopen-local.spec.ts. Here the test
  // browser's software graphics hold up the page for about 1 s while they draw the first frame,
  // the tree's frame too.
  await ask(secondHelper, "workspaces/open", { path: line.workspace.path });
  const teammate = await (await browser.newContext({ baseURL: secondHelper })).newPage();
  await teammate.goto(`/workspaces/${line.workspace.id}/modules/infeed`);
  const clicked = Date.now();
  await teammate.getByRole("link", { name: "Model" }).click();
  await shownOnModelPage(teammate);
  console.log(`A teammate saw the tree and the preview ${Date.now() - clicked} ms after clicking Model, in software graphics.`);
  const jobs = await (await fetch(`${secondHelper}/api/workspaces/${line.workspace.id}/modules/infeed/jobs`)).json();
  expect(jobs).toEqual([]);
});

test("the Model page is a stage: the side panel is shut, opens over the model, and a reload keeps your choice", { tag: ["@model"] }, async ({ browser }) => {
  const page = await onModelPage(browser);
  const panel = page.getByRole("complementary", { name: "Side panel" });
  const pages = page.getByRole("navigation", { name: "Module pages" });
  await expect(panel).toBeHidden();
  await expect(pages.getByRole("link", { name: "Model" })).toHaveAttribute("aria-current", "page");

  // The open panel lies over the stage: the page bar gives way to it, and the model stays put.
  const before = await stillModel(page);
  await page.getByRole("button", { name: "Show side panel" }).first().click();
  await expect(panel.getByRole("link", { name: "Overview" })).toBeVisible();
  await expect(pages).toBeHidden();
  expect(drift(await stillModel(page), before)).toBeLessThanOrEqual(2);

  await page.reload();
  await expect(panel.getByRole("link", { name: "Overview" })).toBeVisible();
  await page.getByRole("button", { name: "Hide side panel" }).click();
  await expect(panel).toBeHidden();
  await expect(pages).toBeVisible();
  await page.reload();
  await expect(pages).toBeVisible();
  await expect(panel).toBeHidden();
});

test("the parts fold to their name on the edge: a reload keeps them folded, and the model is framed in the space left", { tag: ["@model"] }, async ({ browser }) => {
  const page = await onModelPage(browser);

  // Folded, the model is framed in the whole stage, and beside the parts again once they open.
  const name = sideOf(page, "Left").getByRole("button", { name: "Parts" });
  await page.getByRole("button", { name: "Collapse parts tree" }).click();
  await expect(parts(page).getByRole("list")).toBeHidden();
  await expectFramed(page, []);
  await page.reload();
  await expect(name).toHaveAttribute("aria-pressed", "false");
  await expect(parts(page).getByRole("list")).toBeHidden();
  await name.click();
  await expect(parts(page).getByRole("list")).toBeVisible();
  await expectFramed(page, [parts(page)]);
});

test("you drag a panel by its title to half of the other side, let it float, and bring it back from its menu", { tag: ["@model"] }, async ({ browser }) => {
  const { page, stage, chat } = await withPanels(browser);
  const title = () => parts(page).getByRole("heading", { name: /^Parts/ });
  /** Takes the panel by its title and lets it go at a point of the stage. */
  const drop = async (x: number, y: number) => {
    const from = (await title().boundingBox())!;
    await page.mouse.move(from.x + 8, from.y + 8);
    await page.mouse.down();
    await page.mouse.move(stage.x + x * 0.6, stage.y + y, { steps: 3 });
    await page.mouse.move(stage.x + x, stage.y + y, { steps: 3 });
    await page.mouse.up();
  };
  await sideOf(page, "Right").getByRole("button", { name: "Chat" }).click();
  await expect(chat).toBeVisible();

  // Dropped on the top of the open right side, it shares that side with the chat, half and half.
  await drop(stage.width - 120, 60);
  const [half, below] = [parts(page), chat];
  await expect.poll(async () => Math.round((await half.boundingBox())!.x) === Math.round((await below.boundingBox())!.x)).toBe(true);
  expect((await half.boundingBox())!.y).toBeLessThan((await below.boundingBox())!.y);
  await expect(half.getByRole("list")).toBeVisible();
  // It is a setting, so a reload finds it there.
  await page.reload();
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  await expect(half).toHaveAttribute("data-panel", "right");
  await expect.poll(async () => (await half.boundingBox())!.height).toBeLessThan(stage.height * 0.6);

  // In the middle of the stage it floats, and stays where you let it go.
  await drop(stage.width * 0.4, stage.height * 0.3);
  await expect(half).toHaveAttribute("data-panel", "float");
  await expect.poll(async () => (await half.boundingBox())!.x).toBeGreaterThan(stage.x + stage.width * 0.2);

  // The title's right-click menu has the same places.
  await title().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Left side" }).click();
  await expect(half).toHaveAttribute("data-panel", "left");
  await expect.poll(async () => Math.round((await half.boundingBox())!.x)).toBe(Math.round(stage.x));
});

test("you drag a panel by its upright name too, a slip on the name moves nothing, and a click still opens it", { tag: ["@model"] }, async ({ browser }) => {
  const { page, stage, chat } = await withPanels(browser);
  const name = () => sideOf(page, "Right").getByRole("button", { name: "Chat" });
  /** Takes the chat by its name and lets it go somewhere else. */
  const pull = async (to: (from: { x: number; y: number }) => { x: number; y: number }) => {
    const box = (await name().boundingBox())!;
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const end = to(from);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + end.x) / 2, (from.y + end.y) / 2, { steps: 3 });
    await page.mouse.move(end.x, end.y, { steps: 3 });
    await page.mouse.up();
  };

  // A slip of a few pixels, let go over the name itself: nothing opens and nothing moves.
  await pull((from) => ({ x: from.x, y: from.y + 9 }));
  await expect(name()).toHaveAttribute("aria-pressed", "false");
  await expect(chat).toBeHidden();
  // The next click is a click again.
  await name().click();
  await expect(name()).toHaveAttribute("aria-pressed", "true");
  await name().click();
  await expect(name()).toHaveAttribute("aria-pressed", "false");

  // Pulled off the folded side onto the lower part of the left one, it opens there under the parts.
  await pull(() => ({ x: stage.x + 130, y: stage.y + stage.height * 0.85 }));
  await expect(chat).toHaveAttribute("data-panel", "left");
  await expect(chat).toBeVisible();
  await expect.poll(async () => (await chat.boundingBox())!.y).toBeGreaterThan(stage.y + stage.height * 0.4);
  await expect(parts(page).getByRole("list")).toBeVisible();
});

test("a camera you moved stays put when the parts fold", { tag: ["@model"] }, async ({ browser }) => {
  const page = await onModelPage(browser);
  const turned = await turnModel(page);
  await page.getByRole("button", { name: "Collapse parts tree" }).click();
  await expect(parts(page).getByRole("list")).toBeHidden();
  expect(drift(await stillModel(page), turned)).toBeLessThanOrEqual(2);
});

test("scrolling zooms the model, and Reset view frames it again, also right after a drag", { tag: ["@model"] }, async ({ browser }) => {
  const page = await onModelPage(browser);
  const framed = await stillModel(page);
  await zoomOut(page, framed);
  // The camera still coasts when the click comes. Reset view ends that too.
  await drag(page);
  await page.getByRole("button", { name: "Reset view" }).click();
  expect(drift(await stillModel(page), framed)).toBeLessThanOrEqual(2);
});

test("the view cube and the number keys look from each side, and Fit and Reset view frame the whole model again", { tag: ["@model"] }, async ({ browser }) => {
  const page = await importOnSecond(browser, "ok");
  // Asked for less motion, the camera goes to each view at once instead of gliding there: this checks
  // where it looks from, and each frame of a glide costs much time where 3D has no graphics chip.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openModel(page);
  const framed = await stillModel(page);
  // Wait until the camera has moved, then until it stands still. More than the 2 px two still
  // pictures of one view may differ by: the test model is a box, and seen from the top it fills the
  // stage's height as it does at the start, so the two pictures differ by 10 px. The look that saw it
  // move is the first of those that wait for it to stand still.
  const movedFrom = async (from: Drawn) => {
    let moved: Drawn | undefined;
    await expect.poll(async () => drift((moved = (await drawnModel(page))!), from)).toBeGreaterThan(2);
    return stillModel(page, moved);
  };
  await page.keyboard.press("5");
  const top = await movedFrom(framed);
  await page.keyboard.press("0");
  expect(drift(await movedFrom(top), framed)).toBeLessThanOrEqual(2);

  // The cube's top face, a button for the keyboard too, looks from the same side as the key.
  await page.getByRole("group", { name: "View cube" }).getByRole("button", { name: "Top view" }).focus();
  await page.keyboard.press("Enter");
  expect(drift(await movedFrom(framed), top)).toBeLessThanOrEqual(2);

  // Zoomed out, Fit to screen frames the whole model again from the same side.
  await zoomOut(page, top);
  const zoomed = await stillModel(page);
  await page.getByRole("button", { name: "Fit to screen" }).click();
  expect(drift(await movedFrom(zoomed), top)).toBeLessThanOrEqual(2);
});

test("the floor stands on the flat face you pick, is saved for everyone, and goes back to the lowest point", { tag: ["@model"] }, async ({ browser }) => {
  const page = await onModelPage(browser);
  const hint = page.getByRole("status", { name: "Floor height" });
  const [x, y] = await middleBesideParts(page);

  // Seen from the front, the middle of the stand-in cube is a side: no machine stands on that.
  await lookFrom(page, "1");
  await pickFaceFor(page, "Floor");
  await expect(hint).toHaveText(/^Click a flat face the machine stands on\./);
  await page.mouse.click(x, y);
  await expect(hint).toHaveText(/^That face isn't flat\./);
  expect(await savedPlacement()).toBeNull();

  // From above, the middle is its top, 10 mm up.
  await lookFrom(page, "5");
  await page.mouse.click(x, y);
  await expect(hint).toBeHidden();
  // A floor keeps the up axis it was picked along.
  await expect.poll(savedPlacement).toEqual({ format: 1, up: "z", floor: 10 });

  // Escape stops picking and changes nothing.
  await pickFaceFor(page, "Floor");
  await page.keyboard.press("Escape");
  await expect(hint).toBeHidden();
  const card = await openPlacement(page);
  const lowest = card.getByRole("group", { name: "Floor height" }).getByRole("button", { name: "Lowest point" });
  await expect(card).toContainText("10 mm");
  await lowest.click();
  await expect.poll(savedPlacement).toEqual({ format: 1, up: "z" });
  await expect(card).not.toContainText("10 mm");
  await expect(lowest).toBeDisabled();
});

test("the front is the side you look at or a face you pick, is saved for everyone, and turns the machine", { tag: ["@model"] }, async ({ browser }) => {
  const page = await onModelPage(browser);
  const hint = page.getByRole("status", { name: "Front" });
  const [x, y] = await middleBesideParts(page);
  await expect(preview(page)).toHaveAttribute("data-front", "-y");

  // Seen from the right, the cube's +X side faces you: Use this view makes it the front.
  await lookFrom(page, "4");
  const card = await openPlacement(page);
  await card.getByRole("button", { name: "Use this view" }).click();
  await expect(preview(page)).toHaveAttribute("data-front", "+x");
  await expect(card.getByRole("radio", { name: "+X" })).toBeChecked();
  await expect.poll(savedPlacement).toEqual({ format: 1, up: "z", front: "+x" });
  await page.keyboard.press("Escape");

  // A face on top lies flat: it is no side. The marker under the pointer says so before the click.
  await pickFaceFor(page, "Front");
  await expect(hint).toHaveText(/^Click a face on the front of the machine\./);
  await lookFrom(page, "5");
  await pointAt(page, x, y);
  await expect(preview(page)).toHaveAttribute("data-face", "unfit");
  await expect(hint).toHaveText(/^That face lies flat\./);
  await page.mouse.click(x, y);
  await expect(hint).toHaveText(/^That face lies flat\./);

  // The machine turned a quarter, so its +X side is at the front, and its -Y side faces the left
  // view now. Picking that face makes -Y the front again.
  await lookFrom(page, "3");
  await pointAt(page, x, y);
  await expect(preview(page)).toHaveAttribute("data-face", "fits");
  await expect(hint).toHaveText(/^Click a face on the front of the machine\./);
  await page.mouse.click(x, y);
  await expect(hint).toBeHidden();
  await expect(preview(page)).not.toHaveAttribute("data-face");
  await expect(preview(page)).toHaveAttribute("data-front", "-y");
  await expect.poll(savedPlacement).toEqual({ format: 1, up: "z", front: "-y" });
});

test("the switch beside the module's name says no version keeps the module any more once the builder gives it another front", { tag: ["@model", "@versions"] }, async ({ browser }) => {
  const page = await onModelPage(browser);
  const shows = (what: string) => page.getByRole("button", { name: `Infeed. Showing: Current, ${what}`, exact: true });
  await page.keyboard.press("ControlOrMeta+Alt+s");
  await page.keyboard.press("Enter");
  await expect(shows("same as v001")).toBeVisible();

  const card = await openPlacement(page);
  await card.getByRole("radiogroup", { name: "Front side" }).getByRole("radio", { name: "+X" }).click();
  await expect.poll(savedPlacement).toMatchObject({ front: "+x" });
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect(shows("with changes not in a version")).toBeVisible();
});

test("Section cuts along the face you click, kept with Done or Enter, undone with Escape, and a saved view keeps it for everyone", { tag: ["@model"] }, async ({ browser }) => {
  const page = await onModelPage(browser);
  const section = page.getByRole("button", { name: "Section", exact: true });
  const hint = page.getByRole("status", { name: "Section" });
  const card = page.getByRole("group", { name: "Section" });
  const at = card.getByLabel("Section at Z");
  const cut = preview(page);
  const [x, y] = await middleBesideParts(page);

  // From above, the stand-in cube's top is 10 mm up: the cut lies on it, and keeps what is under it.
  await lookFrom(page, "5");
  await section.click();
  await expect(section).toHaveAttribute("aria-pressed", "true");
  await expect(hint).toHaveText(/^Click a face to cut along\./);
  await page.mouse.click(x, y);
  await expect(hint).toBeHidden();
  await expect(cut).toHaveAttribute("data-cut", "");
  await expect(at).toHaveValue("10");
  // Escape undoes it all: there was no cut before.
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect(cut).not.toHaveAttribute("data-cut");
  await expect(section).toHaveAttribute("aria-pressed", "false");

  // Typed, and Enter keeps it: the card goes, the cut stays.
  await section.click();
  await page.mouse.click(x, y);
  await at.fill("4");
  await at.press("Enter");
  await expect(card).toBeHidden();
  await expect(cut).toHaveAttribute("data-cut", "");
  await expect(section).toHaveAttribute("aria-pressed", "true");

  // Open again, dragged by its handle from the front, then Escape puts back the kept cut.
  await lookFrom(page, "1");
  await section.click();
  await expect(at).toHaveValue("4");
  const box = (await cut.boundingBox())!;
  const handle: [number, number] = [x, box.y + box.height / 2];
  await page.mouse.move(...handle);
  await page.mouse.down();
  await page.mouse.move(handle[0], handle[1] - 20, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => Number(await at.inputValue())).toBeGreaterThan(4);
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await section.click();
  await expect(at).toHaveValue("4");
  // A flip keeps the place, and the other side. Done keeps it.
  await at.fill("6");
  await at.blur();
  await card.getByRole("button", { name: "Flip" }).click();
  await expect(at).toHaveValue("6");
  await card.getByRole("button", { name: "Done" }).click();
  await expect(card).toBeHidden();

  // Saved with a view, in look.json: going there cuts again, after the cut was removed.
  await page.getByRole("button", { name: "Views" }).click();
  const views = page.getByRole("dialog", { name: "Views" });
  await views.getByLabel("View name").fill("Inside");
  await views.getByRole("button", { name: "Save view" }).click();
  await expect.poll(async () => (await savedLook()).views?.[0]?.cut).toEqual({ normal: [0, 0, -1], at: -0.006 });
  await expect(views.getByRole("button", { name: /^Inside with a section/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(views).toBeHidden();
  // Remove keeps the card open with no section, so Escape can bring the cut back. Done keeps it removed.
  await section.click();
  await card.getByRole("button", { name: "Remove section" }).click();
  await expect(card).toContainText("No section");
  await expect(cut).not.toHaveAttribute("data-cut");
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect(cut).toHaveAttribute("data-cut", "");
  await section.click();
  await card.getByRole("button", { name: "Remove section" }).click();
  await card.getByRole("button", { name: "Done" }).click();
  await expect(card).toBeHidden();
  await expect(cut).not.toHaveAttribute("data-cut");
  await expect(section).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Shift+Digit1");
  await expect(cut).toHaveAttribute("data-cut", "");
  await section.click();
  await expect(at).toHaveValue("6");
  // The bar's button keeps what the card shows, as Done does.
  await section.click();
  await expect(card).toBeHidden();
  await expect(cut).toHaveAttribute("data-cut", "");
});

test("the machine and the view cube are drawn again once the browser gives a lost graphics chip back", { tag: ["@model"] }, async ({ browser }) => {
  const page = await onModelPage(browser);
  const cube = (options?: { style: string }) => page.getByRole("group", { name: "View cube" }).screenshot(options);
  const machineBefore = await stillModel(page);
  // The cube is drawn a moment after the machine, so its place can still be empty here.
  const empty = await cube({ style: "canvas { visibility: hidden }" });
  let cubeBefore = empty;
  await expect
    .poll(async () => {
      const last = cubeBefore;
      cubeBefore = await cube();
      return !cubeBefore.equals(empty) && cubeBefore.equals(last);
    })
    .toBe(true);
  // As a driver that starts again does: every drawing of the page goes at once, and comes back empty.
  await page.evaluate(() => {
    const chips = [...document.querySelectorAll("canvas")].flatMap((canvas) => canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context") ?? []);
    Object.assign(window, { chips });
    for (const chip of chips) chip.loseContext();
  });
  await expect.poll(() => drawnModel(page)).toBeNull();
  expect((await cube()).equals(cubeBefore)).toBe(false);
  await page.evaluate(() => {
    for (const chip of (window as unknown as { chips: WEBGL_lose_context[] }).chips) chip.restoreContext();
  });
  expect(drift(await stillModel(page), machineBefore)).toBeLessThanOrEqual(2);
  await expect.poll(async () => (await cube()).equals(cubeBefore)).toBe(true);
});

/** Moves the pointer to `x`, `y`, from a pixel beside it, so the stage looks under it again after the camera moved. */
async function pointAt(page: Page, x: number, y: number) {
  await page.mouse.move(x + 1, y);
  await page.mouse.move(x, y);
}

/** Looks from the side of number key `key`, and waits until the camera stands still: a click would stop its glide half way. */
async function lookFrom(page: Page, key: string) {
  await page.keyboard.press(key);
  await stillModel(page);
}

/** The middle of the stage between the parts and the folded right side, where the model is framed. */
async function middleBesideParts(page: Page): Promise<[number, number]> {
  const stage = (await preview(page).boundingBox())!;
  const card = (await parts(page).boundingBox())!;
  const right = (await sideOf(page, "Right").boundingBox())!;
  return [(card.x + card.width + right.x) / 2, stage.y + stage.height / 2];
}

test("parts dragged wide leave the model framed beside them, a double-click sets them back, and the floating card stays on the stage when the side panel opens", { tag: ["@model"] }, async ({ browser }) => {
  const page = await onModelPage(browser);
  /** Pulls an edge 400 px to the right, once its panel stands still: a panel glides to its new place as the window changes size. */
  const pull = async (edge: Locator) => {
    const at = await stillBox(edge);
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.mouse.move(at.x + 400, at.y + at.height / 2, { steps: 2 });
    await page.mouse.up();
  };
  const side = page.getByRole("separator", { name: "Resize the left side" });
  await pull(side);
  await expect(side).toHaveAttribute("aria-valuenow", "480");
  await expectFramed(page, [parts(page)]);
  // A double-click sets it back: the panel glides there, and the next drag follows the pointer at once again.
  await side.dblclick();
  await expect(side).toHaveAttribute("aria-valuenow", "260");
  await expect(page.locator("html")).not.toHaveAttribute("data-settling");
  expect(Math.round((await parts(page).boundingBox())!.width)).toBe(260);

  // A narrow window has no room for sides, so the parts float. Beside the wide card a tall, thin strip
  // is left, where the camera stands far back to fit the model in. Zoomed all the way out from there,
  // the model still shows.
  await page.setViewportSize({ width: 920, height: 1000 });
  const edge = parts(page).getByRole("separator");
  await pull(edge);
  await expect(edge).toHaveAttribute("aria-valuenow", "640");
  const thin = await stillModel(page);
  await page.mouse.move((thin.left + thin.right) / 2, (thin.top + thin.bottom) / 2);
  await page.mouse.wheel(0, 6000);
  // Four times farther away is as far as the zoom goes.
  await expect.poll(() => drawnWidth(page)).toBeLessThan((thin.right - thin.left) / 3);
  expect(await drawnWidth(page)).toBeGreaterThan(0);

  // In a narrow window the open side panel and the wide card don't both fit: the card gives way.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 900, height: 720 });
  await page.getByRole("button", { name: "Show side panel" }).first().click();
  await expect(page.getByRole("complementary", { name: "Side panel" }).getByRole("link", { name: "Overview" })).toBeVisible();
  const stage = (await preview(page).boundingBox())!;
  const fold = (await page.getByRole("button", { name: "Collapse parts tree" }).boundingBox())!;
  expect(fold.x + fold.width).toBeLessThanOrEqual(stage.x + stage.width);
});

test("the Overview opens the revision it shows, while a newer one has no 3D model", { tag: ["@model", "@home"] }, async ({ browser }) => {
  const page = await readyOnSecond(browser);
  // The page's list of revisions answers late, as on a slow computer, so the click comes while the
  // page still believes rev01 is the newest.
  let answer = () => {};
  const late = new Promise<void>((resolve) => (answer = resolve));
  await page.route(/\/revisions$/, async (route) => {
    if (route.request().method() === "GET") await late;
    // The page may have moved on by then.
    await route.continue().catch(() => undefined);
  });
  await choose(page, await standInFile("crash"));
  await expect(page.getByText("Imported as rev02")).toBeVisible();
  await page.getByRole("link", { name: "Open rev01 in 3D" }).click();
  answer();
  await expect(page.getByRole("img", { name: /^3D preview of rev01: drag/ })).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
});

test("a browser that can't draw 3D keeps the Overview, and both pages say the model can't show", { tag: ["@model"] }, async ({ browser }) => {
  const page = await readyOnSecond(browser);
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith("webgl") ? null : Reflect.apply(real, this, [kind, ...rest]);
    } as typeof real;
  });
  await page.reload();
  await expect(page.getByText("This browser couldn't show the 3D preview.")).toBeVisible();
  await expect(sourceCard(page).getByText("rev01", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Model" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("Kinemate couldn't open the 3D model");
});

test("a module with no STEP file says where to import one", { tag: ["@model"] }, async ({ page }) => {
  await page.goto(`/workspaces/${line.workspace.id}/modules/infeed/model`);
  await expect(page.getByRole("main").getByRole("status")).toContainText("No STEP file yet");
  await page.getByRole("link", { name: "Go to Overview" }).click();
  await expect(page.getByRole("region", { name: "Source files" })).toBeVisible();
});

/** A small STEP file that tells the second helper's stand-in worker what to do with it: "ok", "hang" or "crash". */
async function standInFile(mode: string): Promise<string> {
  const file = path.join(line.parent, `${mode}.step`);
  await writeFile(file, `ISO-10303-21;\nHEADER;\n/* stand-in: ${mode} */\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n`);
  return file;
}

/** Imports a stand-in STEP file into a fresh module on the second helper. */
async function importOnSecond(browser: Browser, mode: string): Promise<Page> {
  await ask(secondHelper, "workspaces/open", { path: line.workspace.path });
  const page = await (await browser.newContext({ baseURL: secondHelper })).newPage();
  await openAndBuild(page, line.workspace.id, { helper: secondHelper });
  await choose(page, await standInFile(mode));
  await expect(page.getByText("Imported as rev01")).toBeVisible();
  return page;
}

test("Cancel stops the worker and every program it started", { tag: ["@model"] }, async ({ browser }) => {
  await rm(standInPids, { force: true });
  const page = await importOnSecond(browser, "hang");

  // Asked for less motion, so the scan's bar of unknown length stands still, checked below.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("link", { name: "Model" }).click();
  // The Overview has a Processing card too, in another place. Measure the Model page's own.
  await page.waitForURL(/\/model$/);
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

test("a crash shows on the revision row, and Details shows the worker's log to copy or report", { tag: ["@model"] }, async ({ browser }) => {
  const page = await importOnSecond(browser, "crash");
  const row = sourceCard(page).getByRole("status").filter({ hasText: "stopped unexpectedly" });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.getByRole("button", { name: "Details" }).click();
  const details = page.getByRole("dialog");
  await expect(details).toContainText("stand-in: crashing on purpose");
  // The same lines go into a new bug report, with this copy's version and under the problem's name.
  const report = new URL((await details.getByRole("button", { name: "Report on GitHub" }).getAttribute("href"))!);
  expect(report.searchParams.get("template")).toBe("bug_report.yml");
  expect(report.searchParams.get("title")).toContain("stopped unexpectedly");
  expect(report.searchParams.get("error")).toContain("stand-in: crashing on purpose");
  expect(report.searchParams.get("version")).toMatch(/^\d+\.\d+\.\d+/);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await details.getByRole("button", { name: "Copy" }).click();
  await expect(details.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("stand-in: crashing on purpose");
  await page.keyboard.press("Escape");
  await expect(row.getByRole("button", { name: "Try again" })).toBeVisible();
});

/** Imports a small STEP file on the second helper, whose stand-in worker makes a 3D model of one cube, and waits until it is ready. */
async function readyOnSecond(browser: Browser): Promise<Page> {
  const page = await importOnSecond(browser, "ok");
  await expect(ready(page)).toBeVisible({ timeout: 30_000 });
  return page;
}

/** `readyOnSecond`, then the Model page with its preview drawn and the model framed beside the open parts card. */
async function onModelPage(browser: Browser): Promise<Page> {
  // Straight on to the Model page, which waits for the 3D model itself. Waiting on the Overview
  // first would start its 3D preview too, and without a graphics chip that holds the page still
  // for seconds: the click on Model then waits for it.
  const page = await importOnSecond(browser, "ok");
  await openModel(page);
  return page;
}

/** The Model page, where its 3D view stands, and its chat. */
async function withPanels(browser: Browser) {
  const page = await onModelPage(browser);
  const stage = (await preview(page).boundingBox())!;
  return { page, stage, chat: page.getByRole("region", { name: "Chat", exact: true }) };
}

/** Goes from the Overview to the Model page, and waits for its preview and its parts card. */
async function openModel(page: Page) {
  await page.getByRole("link", { name: "Model" }).click();
  // The Overview has a preview too, so wait for the Model page's own.
  await page.waitForURL(/\/model$/);
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  // The model is framed beside the parts card once the card shows, so measure after that.
  await expect(parts(page).getByRole("list")).toBeVisible();
}

test("you hide a part from the tree, its card or with H, a reload keeps it hidden, and nobody else sees it hidden", { tag: ["@model", "@teamwork"] }, async ({ browser }) => {
  const page = await onModelPage(browser);
  const tree = parts(page).getByRole("list");
  const row = tree.getByRole("listitem").first();
  const card = page.getByRole("region", { name: "Selected part" });
  const showAll = parts(page).getByRole("button", { name: /^Show all/ });
  const cube = await stillModel(page);
  const [x, y] = [(cube.left + cube.right) / 2, (cube.top + cube.bottom) / 2];
  const drawn = async () => (await drawnModel(page)) !== null;

  // On its card: Hide takes the cube out of the picture and keeps it selected, so Show is right there.
  await page.mouse.click(x, y);
  await expect(preview(page)).toHaveAttribute("data-selected", "Stand-in");
  await card.getByRole("button", { name: "Hide", exact: true }).click();
  await expect(preview(page)).toHaveAttribute("data-hidden", "1");
  await expect.poll(drawn).toBe(false);
  await expect(card.getByRole("button", { name: "Show", exact: true })).toBeVisible();
  await expect(row.getByRole("button", { name: "Show Stand-in" })).toBeVisible();
  // H shows the selected part again, and hides it again.
  await page.keyboard.press("h");
  await expect(preview(page)).not.toHaveAttribute("data-hidden");
  await expect.poll(drawn).toBe(true);
  await expect(card.getByRole("button", { name: "Hide", exact: true })).toBeVisible();
  await page.keyboard.press("h");
  await expect(preview(page)).toHaveAttribute("data-hidden", "1");
  // However quick, each is a step of its own: Undo takes back only the last one.
  await page.keyboard.press("h");
  await page.keyboard.press("h");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(preview(page)).not.toHaveAttribute("data-hidden");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(preview(page)).toHaveAttribute("data-hidden", "1");

  // Shift+H shows every part. Then the tree's eye, which every row shows, hides it.
  await page.keyboard.press("Shift+H");
  await expect(preview(page)).not.toHaveAttribute("data-hidden");
  await expect(showAll).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  const eye = row.getByRole("button", { name: "Hide Stand-in" });
  await expect(eye).toBeVisible();
  await eye.click();
  await expect(preview(page)).toHaveAttribute("data-hidden", "1");
  // Undo takes the hiding back and Redo does it again, as for any change.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(preview(page)).not.toHaveAttribute("data-hidden");
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(preview(page)).toHaveAttribute("data-hidden", "1");
  await expect(parts(page).getByRole("status", { name: "Hidden parts" })).toContainText("1 part hidden");
  await expect(showAll).toBeVisible();
  await expect.poll(drawn).toBe(false);
  // A click where the cube stood goes through it: nothing is selected. The pick is made as the
  // button comes up, so a part it selected would show by the time the click has ended.
  await page.mouse.click(x, y);
  await expect(preview(page)).not.toHaveAttribute("data-selected");

  // This browser keeps it hidden after a reload.
  await page.reload();
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  await expect(preview(page)).toHaveAttribute("data-hidden", "1");
  await expect(row.getByRole("button", { name: "Show Stand-in" })).toBeVisible();
  await expect.poll(drawn).toBe(false);

  // Someone else, in a browser of their own, sees the whole machine: nothing was saved to the workspace.
  const other = await (await browser.newContext({ baseURL: secondHelper })).newPage();
  await other.goto(page.url());
  await expect(preview(other)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  await expect(preview(other)).not.toHaveAttribute("data-hidden");
  await expect.poll(async () => (await drawnModel(other)) !== null).toBe(true);
  await expect(parts(other).getByRole("button", { name: /^Show all/ })).toBeHidden();

  // Show all brings it back here too, and so does the menu of the empty stage, only while something is hidden.
  await showAll.click();
  await expect(preview(page)).not.toHaveAttribute("data-hidden");
  await expect.poll(drawn).toBe(true);
  await page.keyboard.press("Escape");
  await eye.click();
  await expect(preview(page)).toHaveAttribute("data-hidden", "1");
  await page.mouse.click(x, y, { button: "right" });
  await page.getByRole("menuitem", { name: "Show all parts" }).click();
  await expect(preview(page)).not.toHaveAttribute("data-hidden");
});

test("the simpler model shows first, and the full one takes its place with the camera where you left it", { tag: ["@model"] }, async ({ browser }) => {
  const page = await importOnSecond(browser, "ok");
  // The full model waits until the simpler one has been turned.
  let send = () => {};
  const turnedFirst = new Promise<void>((done) => (send = done));
  await page.route("**/model/model.glb?*", async (route) => {
    await turnedFirst;
    await route.continue();
  });
  await openModel(page);
  await expect(preview(page)).toHaveAttribute("data-detail", "far");
  const turned = await turnModel(page);

  send();
  await expect(preview(page)).toHaveAttribute("data-detail", "full");
  expect(drift(await stillModel(page), turned)).toBeLessThanOrEqual(2);
});

test("a big machine stays on its simpler model without a graphics chip, and gets the full one with a chip", { tag: ["@model"] }, async ({ browser }) => {
  const page = await importOnSecond(browser, "ok");
  await reportGraphics(page, "SwiftShader");
  // The stand-in's cube is tiny, so the page is told it has five million triangles.
  await page.route("**/revisions/rev01/model", async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, body: (await answer.text()).replace(/"triangles":\d+/, '"triangles":5000000') });
  });
  const asked: string[] = [];
  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  await openModel(page);
  // The page decides about the full model right after the simpler one shows, before the next
  // frame is drawn. A wait for the network to go quiet would end at once: the page loaded long ago.
  await expect(preview(page)).toHaveAttribute("data-detail", "far");
  await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))));
  expect(asked.filter((file) => file.endsWith("/model.glb"))).toEqual([]);
  await expect(preview(page)).toHaveAttribute("data-detail", "far");

  await reportGraphics(page, "Test graphics chip");
  await page.reload();
  await expect(preview(page)).toHaveAttribute("data-detail", "full", { timeout: 30_000 });
});

test("the preview loads nothing that a changed model file points at elsewhere", { tag: ["@model"] }, async ({ browser }) => {
  const page = await readyOnSecond(browser);
  // A teammate can change the shared model.glb, such as to point at a web address that learns who opens it.
  // The page opens both: the simpler model first, then the full one.
  for (const name of ["model.glb", "model-far.glb"]) {
    const file = path.join(modulePaths(line.workspace.path, "infeed").revisionCache("rev01").modelFolder, name);
    const changed = editGlb(await readFile(file), (json) => {
      json.images = [{ uri: "http://outside.test/who-opened-this.png" }];
      json.textures = [{ source: 0 }];
      json.materials = [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }];
      for (const mesh of json.meshes ?? []) for (const primitive of mesh.primitives) primitive.material = 0;
    });
    await writeFile(file, changed);
  }
  const outside: string[] = [];
  await page.route("http://outside.test/**", (route) => {
    outside.push(route.request().url());
    return route.fulfill({ status: 404 });
  });
  // The Overview's preview already keeps the simpler copy in the browser, under the same address.
  // Without this the page would draw that copy, and the changed file would never be opened.
  await (await page.context().newCDPSession(page)).send("Network.clearBrowserCache");
  const opened: string[] = [];
  page.on("requestfinished", (request) => opened.push(new URL(request.url()).pathname.split("/").at(-1)!));

  await page.getByRole("link", { name: "Model" }).click();
  // The Overview's preview is drawn already: wait for the Model page's own.
  await page.waitForURL(/\/model$/);
  await expect(preview(page)).toHaveAttribute("data-detail", "full", { timeout: 30_000 });
  expect(opened).toEqual(expect.arrayContaining(["model-far.glb", "model.glb"]));
  expect(outside).toEqual([]);
});

test("a 3D file that isn't there is not found, and the one the page asks for stays in the browser", { tag: ["@model"] }, async ({ browser }) => {
  const page = await readyOnSecond(browser);
  const files = `/api/workspaces/${line.workspace.id}/modules/infeed/revisions/rev01/model`;
  expect((await page.request.get(`${files}/model.json`)).status()).toBe(404);
  expect((await page.request.get(files.replace("rev01", "rev09") + "/model.glb")).status()).toBe(404);

  // The page names the model it shows by when it was made, so that address always means the same file.
  const { madeAt } = ModelFile.parse(await (await page.request.get(files)).json());
  const named = await page.request.get(`${files}/model.glb?made=${encodeURIComponent(madeAt)}`);
  expect(named.headers()["cache-control"]).toContain("immutable");
  const unnamed = await page.request.get(`${files}/model.glb?made=2000-01-01T00:00:00.000Z`);
  expect(unnamed.ok()).toBe(true);
  expect(unnamed.headers()["cache-control"]).toBe("no-cache");
});

test("the model stays turned the way you turned it when the stage changes size", { tag: ["@model"] }, async ({ browser }) => {
  const page = await onModelPage(browser);
  const size = page.viewportSize()!;
  const turned = await turnModel(page);

  // On a phone the stage is another shape, and then it changes back.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(parts(page)).toBeHidden();
  await page.setViewportSize(size);
  await expect(parts(page)).toBeVisible();
  expect(drift(await stillModel(page), turned)).toBeLessThanOrEqual(2);
});

test("a teammate sees the processing on the builder's computer, with no Cancel", { tag: ["@model", "@teamwork"] }, async ({ browser, page }) => {
  const builder = await importOnSecond(browser, "hang");
  await expect(builder.getByRole("region", { name: "Processing" })).toBeVisible();

  await page.goto(`/workspaces/${line.workspace.id}/modules/infeed`);
  const processing = page.getByRole("region", { name: "Processing" });
  await expect(processing).toContainText("Engineer B's computer is", { timeout: 10_000 });
  await expect(sourceCard(page).getByRole("status").filter({ hasText: "Engineer B's computer is" })).toBeVisible();
  await expect(sourceCard(page).getByRole("button", { name: "Cancel" })).toHaveCount(0);

  // Stopping building stops the job, so the teammate's screen no longer shows it.
  await stopWithoutSaving(builder);
  await expect(processing).toBeHidden({ timeout: 10_000 });
});

test("Settings shows how much disk the local copies use, and clears them", { tag: ["@settings", "@model"] }, async ({ browser }) => {
  const page = await importOnSecond(browser, "ok");
  await expect(ready(page)).toBeVisible({ timeout: 30_000 });
  await page.goto("/settings/workspaces");
  const row = page.getByRole("definition").filter({ hasText: path.join(secondHome, "cache") });
  await expect(row).toContainText(/\d+ STEP files? · [\d.,]+ (kB|MB|GB)/);
  await page.getByRole("button", { name: "Clear local copies" }).click();
  await page.getByRole("dialog", { name: "Clear the local copies?" }).getByRole("button", { name: "Clear local copies" }).click();
  await expect(page.getByText("Local copies cleared")).toBeVisible();
  await expect(row).toContainText("Empty");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Clear local copies" })).toBeDisabled();
});

const builderChip = (page: Page) => page.getByRole("main").getByRole("button", { name: /^(Building:|Viewing ·)/ });

/** Opens the Model page once the module's 3D file is made, and checks the desk framing. */
async function openFramed(page: Page) {
  await openModel(page);
  await expectFramed(page, [parts(page), builderChip(page)]);
}

/**
 * The drawn model fills most of the free space of the stage, sits in its middle and stays clear of
 * `controls`. The free space is the stage right of the open parts tree card, or the whole stage
 * while the card is folded or a drawer. The side panel and menus may cover the model: they never
 * move it.
 */
async function expectFramed(page: Page, controls: Locator[]) {
  // After a resize the model is framed again on the next frame, so measure until it settles.
  await expect(async () => {
    const stage = (await preview(page).boundingBox())!;
    // A panel or strip can go between the look and the measure. Then this try ends soon, and the next one measures again.
    const boxOf = async (place: Locator) => (await place.boundingBox({ timeout: 1000 }))!;
    const tree = (await parts(page).getByRole("list").isVisible()) ? await boxOf(parts(page)) : null;
    // The names of a folded side stand on the stage's edge and take a little room there.
    const names = async (side: "Left" | "Right") => ((await sideOf(page, side).isVisible()) ? await boxOf(sideOf(page, side)) : null);
    const [left, right] = [await names("Left"), await names("Right")];
    const free = { left: tree ? tree.x + tree.width : left ? left.x + left.width : stage.x, right: right ? right.x : stage.x + stage.width, top: stage.y, bottom: stage.y + stage.height };
    const drawn = (await drawnModel(page))!;
    const filled = Math.max((drawn.right - drawn.left) / (free.right - free.left), (drawn.bottom - drawn.top) / (free.bottom - free.top));
    expect(filled).toBeGreaterThan(0.8);
    expect(filled).toBeLessThan(0.95);
    expect(Math.abs((drawn.left + drawn.right - free.left - free.right) / 2 / (free.right - free.left))).toBeLessThan(0.03);
    expect(Math.abs((drawn.top + drawn.bottom - free.top - free.bottom) / 2 / (free.bottom - free.top))).toBeLessThan(0.1);
    for (const control of controls) {
      const box = (await control.boundingBox())!;
      const apart = box.x >= drawn.right || box.x + box.width <= drawn.left || box.y >= drawn.bottom || box.y + box.height <= drawn.top;
      expect(apart, `the model is drawn under ${await control.textContent()}`).toBe(true);
    }
  }).toPass({ timeout: 20_000 });
}

/** Drags on the stage to turn the model. Gives where it is drawn after. */
async function turnModel(page: Page): Promise<Drawn> {
  const framed = await stillModel(page);
  await drag(page);
  const turned = await stillModel(page);
  expect(drift(turned, framed)).toBeGreaterThan(10);
  return turned;
}

/** One drag on the stage, which turns the model. */
async function drag(page: Page) {
  const stage = (await preview(page).boundingBox())!;
  const [x, y] = [stage.x + stage.width * 0.6, stage.y + stage.height * 0.4];
  await page.mouse.move(x, y);
  await page.mouse.down();
  // Few steps: without a graphics chip every step waits for a slow drawn frame.
  await page.mouse.move(x + 60, y + 120, { steps: 2 });
  await page.mouse.up();
}

/** Zooms out with the wheel, until the model is drawn clearly narrower than `before`. */
async function zoomOut(page: Page, before: Drawn) {
  const stage = (await preview(page).boundingBox())!;
  await page.mouse.move(stage.x + stage.width * 0.6, stage.y + stage.height * 0.4);
  await page.mouse.wheel(0, 300);
  await expect.poll(() => drawnWidth(page)).toBeLessThan((before.right - before.left) * 0.9);
}

/** How wide the model is drawn now, in pixels, or 0 when none of it shows. */
async function drawnWidth(page: Page): Promise<number> {
  const drawn = await drawnModel(page);
  return drawn ? drawn.right - drawn.left : 0;
}


function running(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
