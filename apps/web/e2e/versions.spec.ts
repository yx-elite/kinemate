import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { choose, freshLine, openAndBuild, post } from "./helpers";

const line = freshLine("versions");

const versionsCard = (page: Page) => page.getByRole("region", { name: "Versions" });
const saveButton = (page: Page) => versionsCard(page).getByRole("button", { name: "Save version" });
const rows = (page: Page) => versionsCard(page).getByRole("list", { name: "Saved versions" }).getByRole("listitem");
const versionsFolder = () => path.join(line.workspace.path, "modules", "infeed", "versions");

/** Imports a small STEP file. Different `seed`s give different files. */
async function importStep(page: Page, seed: string, revision: string) {
  const file = path.join(line.parent, `${seed}.stp`);
  await writeFile(file, `ISO-10303-21;\r\nHEADER;\r\n/* ${seed} */\r\nENDSEC;\r\nEND-ISO-10303-21;\r\n`);
  await choose(page, file);
  await expect(page.getByText(`Imported as ${revision}`)).toBeVisible();
}

const noteCard = (page: Page) => page.getByRole("dialog", { name: "Save version" });
const noteBox = (page: Page) => noteCard(page).getByRole("textbox", { name: "Note" });

/** Saves a version: the button opens the note's card, and Enter saves, with `note` when there is one. */
async function save(page: Page, message: string, note?: string) {
  await saveButton(page).click();
  await expect(noteBox(page)).toBeFocused();
  if (note) await noteBox(page).fill(note);
  await page.keyboard.press("Enter");
  await expect(page.getByText(message)).toBeVisible();
  await expect(noteCard(page)).toHaveCount(0);
}

/** Starts building and saves v001 from rev01 and v002 from rev02, the second with `note` when there is one. */
async function twoVersions(page: Page, note?: string) {
  await openAndBuild(page, line.workspace.id);
  await importStep(page, "a", "rev01");
  await save(page, "Saved as v001");
  await importStep(page, "b", "rev02");
  await save(page, "Saved as v002", note);
}

test("saves a version only when something changed, and lists the newest first", async ({ page }) => {
  await openAndBuild(page, line.workspace.id);
  await save(page, "Import a STEP file before you save a version.");
  await expect(versionsCard(page)).toContainText("No saved versions yet");

  await importStep(page, "a", "rev01");
  await save(page, "Saved as v001");
  await save(page, "Nothing changed since v001. Nothing was saved.");
  await expect(rows(page)).toHaveCount(1);

  await importStep(page, "b", "rev02");
  await save(page, "Saved as v002");
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText("v002");
  await expect(rows(page).first()).toContainText("Made from rev02");
  await expect(rows(page).first()).toContainText("Latest");

  const saved = JSON.parse(await readFile(path.join(versionsFolder(), "v001", "version.json"), "utf8"));
  expect(saved).toMatchObject({ format: 1, revision: "rev01", savedBy: { user: "Engineer A" } });
});

test("saves a version with a note, shows it on the row, and refuses a note that is too long", async ({ page, baseURL }) => {
  await twoVersions(page, "  Before the gripper change  ");

  await expect(rows(page).first()).toContainText("Made from rev02");
  await expect(rows(page).first().getByTitle("Before the gripper change")).toBeVisible();
  await expect(rows(page).last()).toContainText("Made from rev01");
  expect(JSON.parse(await readFile(path.join(versionsFolder(), "v002", "note.json"), "utf8"))).toEqual({ format: 1, note: "Before the gripper change" });
  expect(await readdir(path.join(versionsFolder(), "v001"))).not.toContain("note.json");

  // Too long: the card says so and saves nothing, by the button or by Enter.
  await importStep(page, "c", "rev03");
  await saveButton(page).click();
  await expect(noteBox(page)).toHaveValue("");
  await noteBox(page).fill("x".repeat(121));
  await expect(noteCard(page).getByRole("alert")).toHaveText("A note is at most 120 characters.");
  await expect(noteCard(page).getByRole("button", { name: "Save" })).toBeDisabled();
  await page.keyboard.press("Enter");
  await expect(noteCard(page)).toBeVisible();

  // The helper refuses a note of two lines, which the one-line box can't hold.
  const refused = await post(baseURL!, `workspaces/${line.workspace.id}/modules/infeed/versions`, { window: "any", note: "one\ntwo" });
  expect(refused.ok).toBe(false);
  expect(JSON.stringify(await refused.json())).toContain("A note is one line.");
  await expect(rows(page)).toHaveCount(2);

  // A note that fits again saves, and a long one stays on one line of its row.
  const long = "Before the gripper change, with the old stopper, the slow lift and the first try of the outfeed belt speed, as shown";
  await noteBox(page).fill(long);
  await page.keyboard.press("Enter");
  await expect(page.getByText("Saved as v003")).toBeVisible();
  const shown = rows(page).first().getByTitle(long);
  await expect(shown).toBeVisible();
  expect((await shown.boundingBox())!.height).toBeLessThan(24);
});

test("deletes a version after asking, and never uses its number again", async ({ page }) => {
  await twoVersions(page);

  await versionsCard(page).getByRole("button", { name: "Delete v002" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete v002?" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(rows(page)).toHaveCount(2);

  await versionsCard(page).getByRole("button", { name: "Delete v002" }).click();
  await dialog.getByRole("button", { name: "Delete version" }).click();
  await expect(page.getByText("Deleted v002")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  expect(await readdir(path.join(versionsFolder(), "v002"))).toEqual(expect.arrayContaining(["deleted.json"]));
  expect(await readdir(path.join(versionsFolder(), "v002"))).not.toContain("version.json");

  // The newest kept version, v001, was made from rev01, so saving now is new again.
  await save(page, "Saved as v003");
});

test("turns Save version and delete off while you aren't building", async ({ page }) => {
  await openAndBuild(page, line.workspace.id);
  await importStep(page, "a", "rev01");
  await save(page, "Saved as v001");
  await page.getByRole("main").getByRole("button", { name: /^Building:/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Stop building" }).click();

  await expect(saveButton(page)).toBeDisabled();
  await expect(versionsCard(page).getByRole("button", { name: "Delete v001" })).toBeDisabled();
});

const builderChip = (page: Page) => page.getByRole("main").getByRole("button", { name: /^Building:/ });
const sidePanel = (page: Page) => page.getByRole("complementary", { name: "Side panel" });

/** Back from the stage, whose own bar lists the module's pages while the side panel is folded. */
const toOverview = (page: Page) => page.getByRole("navigation", { name: "Module pages" }).getByRole("link", { name: "Overview" }).click();

/** Starts building, imports rev01 and goes to the 3D stage, which shows the builder's chip before any model is drawn. */
async function onStage(page: Page) {
  await openAndBuild(page, line.workspace.id);
  await importStep(page, "a", "rev01");
  await sidePanel(page).getByRole("link", { name: "Model" }).click();
  await page.waitForURL(/\/model$/);
  await expect(builderChip(page)).toBeVisible();
}

test("on the 3D stage the builder's card saves a version with a note, and the Overview lists it", async ({ page }) => {
  await onStage(page);

  // The card says who builds, and offers Save version beside Stop building.
  await builderChip(page).click();
  const state = page.getByRole("dialog", { name: "You are building" });
  await expect(state.getByRole("button", { name: "Stop building" })).toBeVisible();
  await state.getByRole("button", { name: "Save version" }).click();
  await expect(state).toHaveCount(0);
  await expect(noteBox(page)).toBeFocused();
  await noteBox(page).fill("x".repeat(121));
  await expect(noteCard(page).getByRole("alert")).toHaveText("A note is at most 120 characters.");
  await noteBox(page).fill("Before the gripper change");
  await expect(noteCard(page)).toContainText("25 / 120");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Saved as v001")).toBeVisible();
  await expect(noteCard(page)).toHaveCount(0);
  expect(JSON.parse(await readFile(path.join(versionsFolder(), "v001", "note.json"), "utf8"))).toEqual({ format: 1, note: "Before the gripper change" });

  // The chip opens on who builds again, and a second save with nothing new says so.
  await builderChip(page).click();
  await state.getByRole("button", { name: "Save version" }).click();
  await expect(noteBox(page)).toHaveValue("");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Nothing changed since v001. Nothing was saved.")).toBeVisible();

  await toOverview(page);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("v001");
  await expect(rows(page).first().getByTitle("Before the gripper change")).toBeVisible();
});

test("the save keys never open the browser's box: one says Kinemate saves by itself, the other opens the note's card while you build", async ({ page }) => {
  await onStage(page);
  // What the browser would do with each S key: nothing, when the page took the key.
  await page.evaluate(() => {
    const kept = window as unknown as { taken: boolean[] };
    kept.taken = [];
    window.addEventListener("keydown", (event) => event.code === "KeyS" && kept.taken.push(event.defaultPrevented));
  });
  const taken = () => page.evaluate(() => (window as unknown as { taken: boolean[] }).taken);
  const savesItself = page.getByText(/^Kinemate saves every change by itself\. To keep a point you can go back to, save a version \((⌥⌘S|Ctrl\+Alt\+S)\)\.$/);
  const buildFirst = page.getByText("Start building to save a version.");

  await page.keyboard.press("ControlOrMeta+s");
  await expect(savesItself).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await readdir(versionsFolder()).catch(() => [])).toEqual([]);

  // The version keys open the chip's card at its note, and the plain save key still only talks while you type there.
  await page.keyboard.press("ControlOrMeta+Alt+s");
  await expect(noteBox(page)).toBeFocused();
  await noteBox(page).fill("Half done");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(noteBox(page)).toHaveValue("Half done");
  expect(await readdir(versionsFolder()).catch(() => [])).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(noteCard(page)).toHaveCount(0);

  // What you typed is still there when the keys open the card again, and Enter saves with it.
  await page.keyboard.press("ControlOrMeta+Alt+s");
  await expect(noteBox(page)).toHaveValue("Half done");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Saved as v001")).toBeVisible();

  // While you aren't building, the keys only say what to do first, on the stage and on the Overview.
  await builderChip(page).click();
  await page.getByRole("dialog").getByRole("button", { name: "Stop building" }).click();
  await expect(page.getByRole("main").getByRole("button", { name: "Start building" })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Alt+s");
  await expect(buildFirst).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await taken()).toEqual([true, true, true, true, true]);

  await toOverview(page);
  await expect(saveButton(page)).toBeDisabled();
  await page.keyboard.press("ControlOrMeta+Alt+s");
  await expect(buildFirst).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // On the Overview the keys open the Versions card's own note.
  await page.getByRole("main").getByRole("button", { name: "Start building" }).click();
  await expect(saveButton(page)).toBeEnabled();
  await page.keyboard.press("ControlOrMeta+Alt+s");
  await expect(noteBox(page)).toBeFocused();
  await page.keyboard.press("ControlOrMeta+s");
  await expect(savesItself).toBeVisible();
  await expect(noteCard(page)).toBeVisible();
  expect(await readdir(versionsFolder())).toEqual(["v001"]);
});
