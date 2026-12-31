import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { ask, choose, freshLine, openAndBuild, post, stillBox, stopWithoutSaving } from "./helpers";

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

test("saves a version only when something changed, and lists the newest first", { tag: ["@versions"] }, async ({ page }) => {
  await openAndBuild(page, line.workspace.id);
  await save(page, "Import a STEP file before you save a version.");
  await expect(versionsCard(page)).toContainText("No saved versions yet");

  await importStep(page, "a", "rev01");
  await save(page, "Saved as v001");
  await save(page, "Already saved as v001. No new version was created.");
  await expect(rows(page)).toHaveCount(1);

  await importStep(page, "b", "rev02");
  await save(page, "Saved as v002");
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText("v002");
  await expect(rows(page).first()).toContainText("Engineer A");
  await expect(rows(page).first()).toContainText("Latest");

  const saved = JSON.parse(await readFile(path.join(versionsFolder(), "v001", "version.json"), "utf8"));
  expect(saved).toMatchObject({ format: 1, revision: "rev01", savedBy: { user: "Engineer A" } });
});

test("saves a version with a note, shows it on the row, and refuses a note that is too long", { tag: ["@versions"] }, async ({ page, baseURL }) => {
  await twoVersions(page, "  Before the gripper change  ");

  await expect(rows(page).first()).toContainText("v002");
  await expect(rows(page).first().locator('[data-says="Before the gripper change"]')).toBeVisible();
  await expect(rows(page).last()).toContainText("No note");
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
  const shown = rows(page).first().locator(`[data-says="${long}"]`);
  await expect(shown).toBeVisible();
  expect((await shown.boundingBox())!.height).toBeLessThan(24);
});

test("deletes a version after asking, and never uses its number again", { tag: ["@versions"] }, async ({ page }) => {
  await twoVersions(page);

  await versionsCard(page).getByRole("button", { name: "Delete v002" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete v002?" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(rows(page)).toHaveCount(2);

  await versionsCard(page).getByRole("button", { name: "Delete v002" }).click();
  await dialog.getByRole("button", { name: "Delete version" }).click();
  await expect(page.getByText("Deleted v002", { exact: true })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  expect(await readdir(path.join(versionsFolder(), "v002"))).toEqual(expect.arrayContaining(["deleted.json"]));
  expect(await readdir(path.join(versionsFolder(), "v002"))).not.toContain("version.json");

  // The newest kept version, v001, was made from rev01, so saving now is new again.
  await save(page, "Saved as v003");
});

test("turns Save version and delete off while you aren't building", { tag: ["@versions"] }, async ({ page }) => {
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

/** Opens the builder's card on the stage, which says who builds and always offers Stop building. */
async function builderCard(page: Page) {
  await builderChip(page).click();
  const state = page.getByRole("dialog", { name: "You are building" });
  await expect(state.getByRole("button", { name: "Stop building" })).toBeVisible();
  return state;
}

/** Starts building, imports rev01 and goes to the 3D stage, which shows the builder's chip before any model is drawn. */
async function onStage(page: Page) {
  await openAndBuild(page, line.workspace.id);
  await importStep(page, "a", "rev01");
  await sidePanel(page).getByRole("link", { name: "Model" }).click();
  await page.waitForURL(/\/model$/);
  await expect(builderChip(page)).toBeVisible();
}

test("on the 3D stage the builder's card saves a version with a note, and the Overview lists it", { tag: ["@versions", "@model"] }, async ({ page }) => {
  await onStage(page);

  // The card says who builds, and offers Save version beside Stop building.
  const state = await builderCard(page);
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
  await expect(page.getByText("Already saved as v001. No new version was created.")).toBeVisible();

  await toOverview(page);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("v001");
  await expect(rows(page).first().locator('[data-says="Before the gripper change"]')).toBeVisible();
});

test("the save keys never open the browser's box: one says Kinemate saves by itself, the other opens the note's card while you build", { tag: ["@versions", "@model"] }, async ({ page }) => {
  await onStage(page);
  // What the browser would do with each S key: nothing, when the page took the key.
  await page.evaluate(() => {
    const kept = window as unknown as { taken: boolean[] };
    kept.taken = [];
    window.addEventListener("keydown", (event) => event.code === "KeyS" && kept.taken.push(event.defaultPrevented));
  });
  const taken = () => page.evaluate(() => (window as unknown as { taken: boolean[] }).taken);
  const savesItself = page.getByText(/^Changes are saved automatically\. Save a version to keep a restore point \((⌥⌘S|Ctrl\+Alt\+S)\)\.$/);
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

/** The Versions page's card, and its rows, newest first. */
const versionsPage = (page: Page) => page.getByRole("region", { name: "Saved versions" });
const pageRows = (page: Page) => versionsPage(page).getByRole("listitem");
const viewing = (page: Page, version: string) => page.getByRole("status", { name: `Viewing ${version}` });
/** The module's name on the stage, which is the switch that says what the stage shows, and its menu. */
const stageSwitch = (page: Page) => page.getByRole("main").getByRole("button", { name: /^Infeed\. Showing:/ });
const switchMenu = (page: Page) => page.getByRole("menu", { name: "Displayed version" });
/** A row of the switch's menu, by how it starts: "Current", "v001", "STEP files". */
const switchRow = (page: Page, start: string) => page.getByRole("menuitem", { name: new RegExp(`^${start}`) });
/** Opens the smaller menu of the module's STEP files, once the switch's menu stands: a row that still moves leaves the pointer, and its smaller menu shuts. */
const openStepFiles = async (page: Page) => {
  await stageSwitch(page).click();
  await stillBox(switchMenu(page));
  await switchRow(page, "STEP files").click();
};
const modelUrl = () => `/workspaces/${line.workspace.id}/modules/infeed/model`;
const moduleFile = async (...file: string[]) => JSON.parse(await readFile(path.join(line.workspace.path, "modules", "infeed", ...file), "utf8"));
const toVersions = async (page: Page) => {
  await sidePanel(page).getByRole("link", { name: "Versions" }).click();
  await page.waitForURL(/\/versions$/);
};

/** Opens a row's "..." menu and picks `item`. */
async function fromMenu(page: Page, version: string, item: string) {
  await versionsPage(page).getByRole("button", { name: `More actions for ${version}` }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

/** Makes the module's light `brightness` through its helper, as the Look page does: a change that needs no STEP file. */
async function dim(page: Page, brightness: number) {
  const window = await page.evaluate(() => sessionStorage.getItem("kinemate.window"));
  await ask(test.info().project.use.baseURL!, `workspaces/${line.workspace.id}/modules/infeed/look`, { window, light: { brightness } });
}

test("the Versions page lists every version with what you can do, and only View while you aren't building", { tag: ["@versions"] }, async ({ page }) => {
  // Before the first save, the page says what a version is.
  await openAndBuild(page, line.workspace.id);
  await toVersions(page);
  await expect(page.getByRole("heading", { name: "Versions", level: 1 })).toBeVisible();
  await expect(versionsPage(page)).toContainText("No versions yet");
  await expect(versionsPage(page)).toContainText("A version stores the STEP file, motion and look.");

  // The Overview's card leads to the page, which lists the newest first, with its note, who saved it and its STEP file.
  await sidePanel(page).getByRole("link", { name: "Overview" }).click();
  await importStep(page, "a", "rev01");
  await save(page, "Saved as v001");
  await importStep(page, "b", "rev02");
  await save(page, "Saved as v002", "Before the gripper change");
  await versionsCard(page).getByRole("link", { name: "View or restore" }).click();
  await page.waitForURL(/\/versions$/);
  await expect(pageRows(page)).toHaveCount(2);
  await expect(pageRows(page).first()).toContainText("v002");
  await expect(pageRows(page).first()).toContainText("Latest");
  await expect(pageRows(page).first()).toContainText("Before the gripper change");
  await expect(pageRows(page).first()).toContainText(/Engineer A · .+ · Made from rev02/);
  await expect(pageRows(page).last()).toContainText("No note");
  await expect(pageRows(page).last()).toContainText("Made from rev01");
  await expect(versionsPage(page).getByRole("link", { name: "View v001" })).toBeVisible();
  await expect(versionsPage(page).getByRole("button", { name: "Restore v001" })).toBeVisible();
  // Only a version of another STEP file than the one in use can be compared.
  await expect(pageRows(page).last()).toContainText("Compare");
  await expect(pageRows(page).first()).not.toContainText("Compare");

  // Save version works here as on the Overview.
  await dim(page, 0.5);
  await versionsPage(page).getByRole("button", { name: "Save version" }).click();
  await noteBox(page).fill("Dimmed");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Saved as v003")).toBeVisible();
  await expect(pageRows(page)).toHaveCount(3);

  // Delete asks first, from the row's menu.
  await fromMenu(page, "v003", "Delete version…");
  await page.getByRole("dialog", { name: "Delete v003?" }).getByRole("button", { name: "Delete version" }).click();
  await expect(page.getByText("Deleted v003", { exact: true })).toBeVisible();
  await expect(pageRows(page)).toHaveCount(2);

  // Without the lock you can still view a version, and nothing else. v003 kept the dimmed light, so Stop asks.
  await stopWithoutSaving(page);
  await expect(versionsPage(page).getByRole("button", { name: "Save version" })).toBeDisabled();
  await expect(versionsPage(page).getByRole("link", { name: "View v001" })).toBeVisible();
  await expect(versionsPage(page).getByRole("button", { name: /^(Restore|More actions for) v001$/ })).toHaveCount(0);
});

test("a version that can't be read hides only itself: it says why, and the others still work", { tag: ["@versions"] }, async ({ page }) => {
  await twoVersions(page, "Before the gripper change");
  await writeFile(path.join(versionsFolder(), "v001", "version.json"), "{ cut");
  await page.reload();
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).last()).toContainText("v001");
  await expect(rows(page).last()).toContainText("Can't read this version");
  await expect(rows(page).last().getByRole("button")).toHaveCount(0);

  await page.goto(`/workspaces/${line.workspace.id}/modules/infeed/versions`);
  await expect(pageRows(page).last()).toContainText("Can't read this version");
  await expect(pageRows(page).last()).toContainText("version.json");
  await expect(pageRows(page).last().getByRole("button")).toHaveCount(0);
  await expect(pageRows(page).first()).toContainText("Before the gripper change");
  await expect(versionsPage(page).getByRole("link", { name: "View v002" })).toBeVisible();
});

test("the Versions page writes, changes and removes a version's note", { tag: ["@versions"] }, async ({ page }) => {
  await twoVersions(page);
  await toVersions(page);
  const dialog = page.getByRole("dialog", { name: "Note for v001" });
  const box = dialog.getByRole("textbox", { name: "Note" });
  const saveNote = dialog.getByRole("button", { name: "Save note" });

  // A version without a note gets one. Nothing to save until you type, and a note that is too long is refused.
  await fromMenu(page, "v001", "Add note…");
  await expect(box).toBeFocused();
  await expect(saveNote).toBeDisabled();
  await box.fill("x".repeat(121));
  await expect(dialog.getByRole("alert")).toHaveText("A note is at most 120 characters.");
  await expect(saveNote).toBeDisabled();
  await box.fill("  First import  ");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Saved the note of v001")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(pageRows(page).last().locator('[data-says="First import"]')).toBeVisible();
  expect(await moduleFile("versions", "v001", "note.json")).toEqual({ format: 1, note: "First import" });

  // The box opens with the note, and an empty box removes it.
  await fromMenu(page, "v001", "Edit note…");
  await expect(box).toHaveValue("First import");
  await box.fill("");
  await saveNote.click();
  await expect(page.getByText("Removed the note of v001")).toBeVisible();
  await expect(pageRows(page).last()).toContainText("No note");
  expect(await readdir(path.join(versionsFolder(), "v001"))).not.toContain("note.json");
});

test("restoring from the Versions page saves your work first, then brings the version back", { tag: ["@versions"] }, async ({ page }) => {
  await twoVersions(page);
  await toVersions(page);

  // The dialog says what happens, and Cancel changes nothing.
  await versionsPage(page).getByRole("button", { name: "Restore v001" }).click();
  const dialog = page.getByRole("dialog", { name: "Restore v001?" });
  await expect(dialog).toContainText("rev01 · saved by");
  await expect(dialog).toContainText("Your current work is saved as a version first.");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);

  // Nothing changed since v002, so it already keeps the work: no new version, and the module is on v001's STEP file.
  await versionsPage(page).getByRole("button", { name: "Restore v001" }).click();
  await dialog.getByRole("button", { name: "Restore v001" }).click();
  await expect(page.getByText("Restored v001. Your previous work is in v002.")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(pageRows(page)).toHaveCount(2);
  expect(await moduleFile("current.json")).toMatchObject({ revision: "rev01" });

  // A dimmed light is in no version, so a restore saves it as v003 first. Then the light is v002's again.
  await dim(page, 0.3);
  await versionsPage(page).getByRole("button", { name: "Restore v002" }).click();
  await page.getByRole("dialog", { name: "Restore v002?" }).getByRole("button", { name: "Restore v002" }).click();
  await expect(page.getByText("Restored v002. Your previous work is saved as v003.")).toBeVisible();
  await expect(pageRows(page)).toHaveCount(3);
  await expect(pageRows(page).first()).toContainText("v003");
  await expect(pageRows(page).first()).toContainText("Before restoring v002");
  await expect(pageRows(page).first()).toContainText("Made from rev01");
  expect((await moduleFile("versions", "v003", "look.json")).light).toEqual({ brightness: 0.3 });
  // v002 kept no look, so the module has none again.
  expect((await moduleFile("look.json").catch(() => ({}))).light).toBeUndefined();
});

test("View opens the stage on that version, read-only, until Back to current", { tag: ["@versions", "@model"] }, async ({ page }) => {
  await twoVersions(page, "Before the gripper change");
  await dim(page, 0.3);
  await toVersions(page);

  // The stage shows v001: the address names it, the module's name, which is the switch, says so, and the note says nothing can change. These small files have no parts to draw.
  await versionsPage(page).getByRole("link", { name: "View v001" }).click();
  await page.waitForURL(/\/model\?version=v001$/);
  await expect(stageSwitch(page)).toHaveAccessibleName("Infeed. Showing: Viewing v001, read-only");
  await expect(viewing(page, "v001")).toContainText("Read-only · A saved version never changes.");
  await expect(viewing(page, "v001").getByRole("button", { name: "Restore" })).toBeVisible();

  // Nothing here saves a version: the builder's card only stops building, and the keys say where to save.
  const state = await builderCard(page);
  await expect(state.getByRole("button", { name: "Save version" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+Alt+s");
  await expect(page.getByText("Go back to Current to save a version.")).toBeVisible();
  await expect(noteCard(page)).toHaveCount(0);

  // The stage's other pages stay on the version.
  await page.getByRole("navigation", { name: "Module pages" }).getByRole("link", { name: "Look" }).click();
  await page.waitForURL(/\/model\?view=look&version=v001$/);
  await expect(viewing(page, "v001")).toBeVisible();

  // Back to current shows the module as it is now, on the same page. A version that isn't there leads there too.
  await viewing(page, "v001").getByRole("link", { name: "Back to current" }).click();
  await page.waitForURL(/\/model\?view=look$/);
  await expect(page.getByRole("status", { name: /^Viewing/ })).toHaveCount(0);
  await page.goto(`${modelUrl()}?version=v009`);
  await page.waitForURL(/\/model$/);
  await expect(builderChip(page)).toBeVisible();

  // Restore from the note saves the dimmed light first, then the stage is the module as it is now: v001 brought back.
  await page.goto(`${modelUrl()}?version=v001`);
  await viewing(page, "v001").getByRole("button", { name: "Restore" }).click();
  await page.getByRole("dialog", { name: "Restore v001?" }).getByRole("button", { name: "Restore v001" }).click();
  await expect(page.getByText("Restored v001. Your previous work is saved as v003.")).toBeVisible();
  await page.waitForURL(/\/model$/);
  await expect(page.getByRole("status", { name: /^Viewing/ })).toHaveCount(0);
  expect(await moduleFile("current.json")).toMatchObject({ revision: "rev01" });
});

test("the module's name is the switch that says what the stage shows, and leads to a version, a STEP file and back to now", { tag: ["@versions", "@model"] }, async ({ page }) => {
  await twoVersions(page, "Before the gripper change");
  await page.goto(modelUrl());

  // Nothing changed since v002, so the module as it is now is just like it: v002 stands for it, and no Current row is needed.
  await expect(stageSwitch(page)).toHaveAccessibleName("Infeed. Showing: Current, same as v002");
  await stageSwitch(page).click();
  await expect(switchRow(page, "Current")).toHaveCount(0);
  await expect(switchRow(page, "v002")).toHaveAttribute("aria-current", "true");
  await expect(switchRow(page, "v002")).toContainText("Before the gripper change");
  // Who saved it shows when you point at the row.
  await expect(switchRow(page, "v002")).toHaveAttribute("data-says", /rev02 · Engineer A/);
  // It stands beside the menu, never on its rows, and nothing else has a tip while the menu is open.
  const tip = page.locator("[data-slot=tooltip-content]");
  await expect(tip).toHaveCount(0);
  await switchRow(page, "v002").hover();
  await expect(tip).toContainText("rev02 · Engineer A");
  const menuBox = (await switchMenu(page).boundingBox())!;
  await expect.poll(async () => (await tip.boundingBox())!.x).toBeGreaterThanOrEqual(menuBox.x + menuBox.width);
  // No page wears the browser's own tips.
  await expect(page.locator("[title]:not(iframe), svg title")).toHaveCount(0);
  await expect(switchRow(page, "v001")).toContainText("No note");
  await expect(switchMenu(page).getByRole("menuitem", { name: "Save version…" })).toBeVisible();

  // Choosing a version shows it, read-only, and the switch says so. By the keyboard: down to v001, the second row, and Enter.
  await page.keyboard.press("Escape");
  await stageSwitch(page).press("Enter");
  await expect(switchRow(page, "v002")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(switchRow(page, "v001")).toBeFocused();
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/model\?version=v001$/);
  await expect(stageSwitch(page)).toHaveAccessibleName("Infeed. Showing: Viewing v001, read-only");
  await expect(stageSwitch(page)).toContainText("v001");
  await expect(viewing(page, "v001")).toBeVisible();

  // The switch stays on the page you are on: from Look of v001 to Look of the module as it is now. No version is saved from an old one.
  await page.getByRole("navigation", { name: "Module pages" }).getByRole("link", { name: "Look" }).click();
  await page.waitForURL(/\/model\?view=look&version=v001$/);
  await stageSwitch(page).click();
  await expect(switchRow(page, "v001")).toHaveAttribute("aria-current", "true");
  await expect(switchMenu(page).getByRole("menuitem", { name: "Save version…" })).toHaveCount(0);
  // v002 is just like the module now, so its row leads there.
  await switchRow(page, "v002").click();
  await page.waitForURL(/\/model\?view=look$/);
  await expect(page.getByRole("status", { name: /^Viewing/ })).toHaveCount(0);

  // A dimmed light is in no version: the switch says the module changed, its menu gets a Current row, and saves a version.
  await dim(page, 0.5);
  await stageSwitch(page).click();
  await expect(stageSwitch(page)).toHaveAccessibleName("Infeed. Showing: Current, with changes not in a version");
  await expect(switchRow(page, "Current")).toHaveAttribute("aria-current", "true");
  await expect(switchRow(page, "Current")).toContainText("Changed");
  await expect(switchRow(page, "v002")).not.toHaveAttribute("aria-current");
  await switchMenu(page).getByRole("menuitem", { name: "Save version…" }).click();
  await expect(noteBox(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Saved as v003")).toBeVisible();
  await expect(stageSwitch(page)).toHaveAccessibleName("Infeed. Showing: Current, same as v003");

  // The STEP files are one step further in: another one than the module's shows alone, with a note, until Back to current.
  await openStepFiles(page);
  const files = page.getByRole("menu", { name: "STEP files" });
  await expect(files.getByRole("menuitem", { name: /^rev02/ })).toHaveAttribute("aria-current", "true");
  await files.getByRole("menuitem", { name: /^rev01/ }).click();
  await page.waitForURL(/\/model\?view=look&revision=rev01$/);
  await expect(stageSwitch(page)).toHaveAccessibleName("Infeed. Showing: Viewing STEP file rev01");
  const note = page.getByRole("status", { name: "Viewing STEP file rev01" });
  await expect(note).toContainText("Not the STEP file in use");
  // While another file shows, the module's own is marked "In use".
  await openStepFiles(page);
  await expect(files.getByRole("menuitem", { name: /^rev02/ })).toContainText("In use");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  // It only plays: nothing here may change the module, whose look and motion it shows.
  await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
  await page.getByRole("navigation", { name: "Module pages" }).getByRole("link", { name: "Model" }).click();
  await page.waitForURL(/\/model\?revision=rev01$/);
  await note.getByRole("link", { name: "Back to current" }).click();
  await page.waitForURL(/\/model$/);
  await expect(stageSwitch(page)).toHaveAccessibleName("Infeed. Showing: Current, same as v003");

  // All versions leads to the Versions page.
  await stageSwitch(page).click();
  await switchMenu(page).getByRole("menuitem", { name: "All versions" }).click();
  await page.waitForURL(/\/versions$/);
});

test("the version the module is just like now is marked, and has no Restore", { tag: ["@versions", "@model"] }, async ({ page }) => {
  await twoVersions(page);
  await toVersions(page);

  // v002 keeps the module just as it is: bringing it back would change nothing.
  await expect(pageRows(page).first()).toContainText("v002");
  await expect(pageRows(page).first().getByText("Current", { exact: true })).toBeVisible();
  await expect(versionsPage(page).getByRole("link", { name: "View v002" })).toBeVisible();
  await expect(versionsPage(page).getByRole("button", { name: "Restore v002" })).toHaveCount(0);
  await expect(versionsPage(page).getByRole("button", { name: "Restore v001" })).toBeVisible();
  await expect(pageRows(page).last().getByText("Current", { exact: true })).toHaveCount(0);

  // The stage's note has no Restore for it either, and says why.
  await versionsPage(page).getByRole("link", { name: "View v002" }).click();
  await page.waitForURL(/\/model\?version=v002$/);
  await expect(viewing(page, "v002")).toContainText("Identical to the current module.");
  await expect(viewing(page, "v002").getByRole("link", { name: "Back to current" })).toBeVisible();
  await expect(viewing(page, "v002").getByRole("button", { name: "Restore" })).toHaveCount(0);

  // After a restore of v001 the mark moves there, and v002 can be brought back again.
  await page.goBack();
  await versionsPage(page).getByRole("button", { name: "Restore v001" }).click();
  await page.getByRole("dialog", { name: "Restore v001?" }).getByRole("button", { name: "Restore v001" }).click();
  await expect(page.getByText("Restored v001. Your previous work is in v002.")).toBeVisible();
  await expect(pageRows(page).last().getByText("Current", { exact: true })).toBeVisible();
  await expect(versionsPage(page).getByRole("button", { name: "Restore v001" })).toHaveCount(0);
  await expect(versionsPage(page).getByRole("button", { name: "Restore v002" })).toBeVisible();

  // A change is in no version, so every version can be brought back.
  await dim(page, 0.4);
  await page.reload();
  await expect(versionsPage(page).getByRole("button", { name: /^Restore v00\d$/ })).toHaveCount(2);
  await expect(versionsPage(page).getByText("Current", { exact: true })).toHaveCount(0);
});

/** The dialog that asks before Stop building, when there are changes no version keeps. */
const stopDialog = (page: Page) => page.getByRole("dialog", { name: "Save a version before you stop?" });
const startBuilding = (page: Page) => page.getByRole("main").getByRole("button", { name: "Start building" });

/** Presses Stop building in the builder's card. */
async function pressStop(page: Page) {
  await builderChip(page).click();
  await page.getByRole("dialog").getByRole("button", { name: "Stop building" }).click();
}

test("Stop building asks first when there are changes no version keeps: save and stop, stop without saving, or keep building", { tag: ["@versions", "@teamwork", "@model"] }, async ({ page, baseURL }) => {
  // Before the first import there is nothing to save: it stops at once.
  await openAndBuild(page, line.workspace.id);
  await pressStop(page);
  await expect(startBuilding(page)).toBeVisible();
  await expect(stopDialog(page)).toHaveCount(0);

  // An imported STEP file is in no version: Stop asks, and Cancel keeps you building.
  await startBuilding(page).click();
  await importStep(page, "a", "rev01");
  await pressStop(page);
  await expect(stopDialog(page)).toContainText("Your latest changes are not in a version.");
  await expect(stopDialog(page).getByRole("textbox", { name: "Note" })).toBeFocused();
  await stopDialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(stopDialog(page)).toHaveCount(0);
  await expect(builderChip(page)).toHaveAccessibleName("Building: you");
  expect(await readdir(versionsFolder()).catch(() => [])).toEqual([]);

  // A note that is too long saves nothing. Save saves with the note, then stops.
  await pressStop(page);
  await stopDialog(page).getByRole("textbox", { name: "Note" }).fill("x".repeat(121));
  await expect(stopDialog(page).getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await stopDialog(page).getByRole("textbox", { name: "Note" }).fill("Belt done");
  await stopDialog(page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved as v001", { exact: true })).toBeVisible();
  await expect(stopDialog(page)).toHaveCount(0);
  await expect(startBuilding(page)).toBeVisible();
  await expect(rows(page).first().locator('[data-says="Belt done"]')).toBeVisible();

  // v001 keeps the module as it is: Stop stops at once.
  await startBuilding(page).click();
  await expect(builderChip(page)).toHaveAccessibleName("Building: you");
  await pressStop(page);
  await expect(startBuilding(page)).toBeVisible();
  await expect(stopDialog(page)).toHaveCount(0);

  // A change made a moment ago is seen: Stop reads the versions again. Don't save saves nothing.
  await startBuilding(page).click();
  await expect(builderChip(page)).toHaveAccessibleName("Building: you");
  await dim(page, 0.5);
  await pressStop(page);
  await stopDialog(page).getByRole("button", { name: "Don't save" }).click();
  await expect(startBuilding(page)).toBeVisible();
  await expect(stopDialog(page)).toHaveCount(0);
  expect(await readdir(versionsFolder())).toEqual(["v001"]);

  // On the 3D stage the builder's card asks the same way, and Enter saves and stops.
  await startBuilding(page).click();
  await sidePanel(page).getByRole("link", { name: "Model" }).click();
  await page.waitForURL(/\/model$/);
  await (await builderCard(page)).getByRole("button", { name: "Stop building" }).click();
  await expect(stopDialog(page).getByRole("textbox", { name: "Note" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Saved as v002", { exact: true })).toBeVisible();
  await expect(startBuilding(page)).toBeVisible();
  expect((await moduleFile("versions", "v002", "look.json")).light).toEqual({ brightness: 0.5 });

  // A save that fails keeps you building and says why: here another window took the lock meanwhile.
  await startBuilding(page).click();
  await expect(builderChip(page)).toHaveAccessibleName("Building: you");
  await dim(page, 0.6);
  await (await builderCard(page)).getByRole("button", { name: "Stop building" }).click();
  await expect(stopDialog(page)).toBeVisible();
  const lock = `workspaces/${line.workspace.id}/modules/infeed/lock`;
  await ask(baseURL!, lock, { window: crypto.randomUUID(), action: "take" });
  await stopDialog(page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(stopDialog(page).getByRole("alert")).toBeVisible();
  expect(await readdir(versionsFolder())).toEqual(["v001", "v002"]);
  expect(await moduleFile("lock.json")).toMatchObject({ builder: { user: "Engineer A" } });
});

/** The History card of the Versions page, and its rows, newest first. */
const historyCard = (page: Page) => page.getByRole("region", { name: "History", exact: true });
const historyRows = (page: Page) => historyCard(page).getByRole("listitem");

/** Writes one event into the module's history, as a Kinemate on another computer would. */
async function writeEvent(at: Date, event: object) {
  const folder = path.join(line.workspace.path, "modules", "infeed", "history");
  await mkdir(folder, { recursive: true });
  const name = `${at.toISOString().replace(/[:.]/g, "-")}-${crypto.randomUUID().slice(0, 8)}.json`;
  await writeFile(path.join(folder, name), JSON.stringify({ format: 1, at: at.toISOString(), ...event }));
}

test("the Versions page lists the history, newest first, in plain words, and Show more brings the rest", { tag: ["@versions"] }, async ({ page }) => {
  // Before anything happened, the card says what it will show.
  await page.goto(`/workspaces/${line.workspace.id}/modules/infeed/versions`);
  await expect(historyCard(page)).toContainText("No activity yet");

  await sidePanel(page).getByRole("link", { name: "Overview" }).click();
  await twoVersions(page);
  await toVersions(page);
  await versionsPage(page).getByRole("button", { name: "Restore v001" }).click();
  await page.getByRole("dialog", { name: "Restore v001?" }).getByRole("button", { name: "Restore v001" }).click();
  await expect(page.getByText("Restored v001.")).toBeVisible();
  await fromMenu(page, "v002", "Delete version…");
  await page.getByRole("dialog", { name: "Delete v002?" }).getByRole("button", { name: "Delete version" }).click();
  await expect(page.getByText("Deleted v002", { exact: true })).toBeVisible();
  // v001 keeps the module as it is, so Stop stops at once. The list shows it without a reload.
  await pressStop(page);

  await expect(historyRows(page)).toHaveText([
    /^Engineer A built for less than a minute · on Computer A\d/,
    /^Engineer A deleted v002\d/,
    /^Engineer A restored v001 \(previous work in v002\)\d/,
    /^Engineer A saved v002\d/,
    /^Engineer A saved v001\d/,
  ]);
  await expect(historyCard(page).getByRole("heading", { name: "Today" })).toBeVisible();
  // A version that still exists leads to viewing it. A deleted one is only its number.
  await expect(historyCard(page).getByRole("link", { name: "v001" })).toHaveCount(2);
  await expect(historyCard(page).getByRole("link", { name: "v001" }).first()).toHaveAttribute("href", `${modelUrl()}?version=v001`);
  await expect(historyCard(page).getByRole("link", { name: "v002" })).toHaveCount(0);
  await expect(historyCard(page).getByRole("button", { name: "Show more" })).toHaveCount(0);

  // A teammate on another computer takes over, then finds their own old session there: the list
  // reads again when the tab comes back, here on a reload.
  const b = { user: "Engineer B", computer: "Computer B" };
  await writeEvent(new Date(Date.now() + 1000), { kind: "take-over", by: b, from: { user: "Engineer A", computer: "Computer A" } });
  await writeEvent(new Date(Date.now() + 2000), { kind: "take-over", by: { ...b, computer: "Laptop B" }, from: b });
  await writeEvent(new Date(Date.now() + 3000), { kind: "stop", by: { ...b, computer: "Laptop B" } });
  // More than one page of older events, from two days ago.
  const before = Date.now() - 2 * 24 * 60 * 60 * 1000;
  for (let i = 0; i < 50; i++) await writeEvent(new Date(before - i * 60_000), { kind: i % 2 ? "stop" : "build", by: b });
  await page.reload();
  // 50 events, and every start with its stop is one row: 3 of Engineer B now, 5 of Engineer A, and 21 of two days ago.
  await expect(historyRows(page)).toHaveCount(29);
  await expect(historyRows(page).nth(9)).toHaveText(/^Engineer B built for 1 min · on Computer B\d/);
  await expect(historyRows(page).nth(0)).toHaveText(/^Engineer B stopped building · on Laptop B\d/);
  await expect(historyRows(page).nth(1)).toHaveText(/^Engineer B took over from Computer B · on Laptop B\d/);
  await expect(historyRows(page).nth(2)).toHaveText(/^Engineer B took over from Engineer A · on Computer B\d/);
  await expect(historyCard(page)).toContainText("50 of 59");

  await historyCard(page).getByRole("button", { name: "Show more" }).click();
  await expect(historyRows(page)).toHaveCount(34);
  await expect(historyCard(page).getByRole("button", { name: "Show more" })).toHaveCount(0);
  await expect(historyCard(page)).not.toContainText("of 59");
});
