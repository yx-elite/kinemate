import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { choose, freshLine, openAndBuild, sourceCard, tileCard } from "./helpers";

const line = freshLine("import");

/** A STEP file of `megabytes` MB, made by the test, so no real model is needed. */
async function makeStepFile(name: string, megabytes: number): Promise<string> {
  const file = path.join(line.parent, name);
  const entity = "#1=CARTESIAN_POINT('',(0.,0.,0.));\r\n";
  const block = Buffer.from(entity.repeat(Math.ceil(1_000_000 / entity.length)).slice(0, 1_000_000));
  const header = Buffer.from("ISO-10303-21;\r\nHEADER;\r\nENDSEC;\r\nDATA;\r\n");
  await writeFile(file, header);
  for (let written = 0; written < megabytes; written++) await writeFile(file, block, { flag: "a" });
  return file;
}

async function sha256Of(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

test("imports a 600 MB STEP file as rev01, and the same file again saves nothing", { tag: ["@model"] }, async ({ page }) => {
  test.setTimeout(120_000);
  const file = await makeStepFile("Big Conveyor_Rev02.stp", 600);
  await openAndBuild(page, line.workspace.id);
  await expect(sourceCard(page)).toContainText("No STEP file yet");

  await choose(page, file);
  await expect(page.getByText("Imported as rev01")).toBeVisible({ timeout: 60_000 });
  const rows = sourceCard(page).getByRole("list", { name: "Revisions" }).getByRole("listitem");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Big Conveyor_Rev02.stp");
  await expect(rows.first()).toContainText("Engineer A");

  const saved = JSON.parse(await readFile(path.join(line.workspace.path, "modules", "infeed", "source", "rev01", "revision.json"), "utf8"));
  expect(saved.bytes).toBe((await stat(file)).size);
  expect(saved.sha256).toBe(await sha256Of(file));

  await choose(page, file);
  await expect(page.getByText("Same file as rev01. Nothing new was saved.")).toBeVisible({ timeout: 60_000 });
  await expect(rows).toHaveCount(1);

  await page.goto(`/workspaces/${line.workspace.id}`);
  await page.getByRole("radio", { name: "List" }).click();
  await expect(tileCard(page, "Infeed")).toContainText("rev01");
});

/** Opens the module and chooses a text file named like a STEP file, which the helper refuses. */
async function chooseNotes(page: Page) {
  const file = path.join(line.parent, "notes.stp");
  await writeFile(file, "These are my notes, not a model.\n");
  await openAndBuild(page, line.workspace.id);
  await choose(page, file);
}

test("refuses a file that isn't STEP, and saves nothing", { tag: ["@model"] }, async ({ page }) => {
  await chooseNotes(page);
  await expect(page.getByText('"notes.stp" is not a STEP file.')).toBeVisible();
  await expect(sourceCard(page)).toContainText("No STEP file yet");
});

test("Tab moves on out of a toast, never back to the control it came from", { tag: ["@model"] }, async ({ page }) => {
  await chooseNotes(page);
  const toast = page.locator("[data-sonner-toast]").filter({ hasText: "is not a STEP file" });
  await expect(toast).toBeVisible();

  // Focus comes into the toast from Search, as with Tab from the control before it.
  await page.getByRole("button", { name: "Search" }).focus();
  await toast.focus();
  await expect(toast).toBeFocused();
  await page.keyboard.press("Tab");
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName);
  expect(await focused()).not.toBe("Search");
  await page.keyboard.press("Tab");
  expect(await focused()).not.toBe("Search");
});
