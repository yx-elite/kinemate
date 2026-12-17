import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { choose, freshLine, openAndBuild } from "./helpers";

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

async function save(page: Page, message: string) {
  await saveButton(page).click();
  await expect(page.getByText(message)).toBeVisible();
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

test("deletes a version after asking, and never uses its number again", async ({ page }) => {
  await openAndBuild(page, line.workspace.id);
  await importStep(page, "a", "rev01");
  await save(page, "Saved as v001");
  await importStep(page, "b", "rev02");
  await save(page, "Saved as v002");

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
