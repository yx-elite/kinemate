import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { choose, freshLine, openAndBuild } from "./helpers";

const line = freshLine("versions");

const versionsCard = (page: Page) => page.getByRole("region", { name: "Versions" });
const saveButton = (page: Page) => versionsCard(page).getByRole("button", { name: "Save version" });

test("saves two versions, both made from rev01, and lists the newest first", async ({ page }) => {
  await openAndBuild(page, line.workspace.id);
  await saveButton(page).click();
  await expect(page.getByText("Import a STEP file before you save a version.")).toBeVisible();
  await expect(versionsCard(page)).toContainText("No saved versions yet.");

  const file = path.join(line.parent, "Conveyor.stp");
  await writeFile(file, "ISO-10303-21;\r\nHEADER;\r\nENDSEC;\r\nEND-ISO-10303-21;\r\n");
  await choose(page, file);
  await expect(page.getByText("Imported as rev01")).toBeVisible();

  await saveButton(page).click();
  await expect(page.getByText("Saved as v001")).toBeVisible();
  await saveButton(page).click();
  await expect(page.getByText("Saved as v002")).toBeVisible();

  const rows = versionsCard(page).getByRole("list", { name: "Saved versions" }).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("v002");
  await expect(rows.first()).toContainText("Latest");
  await expect(rows.nth(1)).toContainText("Made from rev01");

  for (const id of ["v001", "v002"]) {
    const saved = JSON.parse(await readFile(path.join(line.workspace.path, "modules", "infeed", "versions", id, "version.json"), "utf8"));
    expect(saved).toMatchObject({ format: 1, revision: "rev01", savedBy: { user: "Engineer A" } });
  }
});

test("turns Save version off while you aren't building", async ({ page }) => {
  await page.goto(`/workspaces/${line.workspace.id}/modules/infeed`);
  await expect(versionsCard(page)).toContainText("No saved versions yet.");
  await expect(saveButton(page)).toBeDisabled();
});
