import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { testWorkspaces } from "../playwright.config";

/**
 * Gives each test a new "Line" workspace in its own folder, `parent`, and deletes the folder after
 * the test. Big test files stay inside `parent`, so they never stay behind either.
 */
export function freshLine(folder: string) {
  const line = { parent: path.join(testWorkspaces, folder), workspace: { id: "", path: "" } };
  test.beforeEach(async ({ baseURL }) => {
    line.workspace = await makeLine(baseURL!, line.parent);
  });
  test.afterEach(() => rm(line.parent, { recursive: true, force: true }));
  return line;
}

/** Sends a change to a helper the way its own screens do. */
export const post = (helper: string, route: string, data: object) =>
  fetch(`${helper}/api/${route}`, { method: "POST", headers: { origin: helper, "content-type": "application/json" }, body: JSON.stringify(data) });

/** `post`, then checks it worked and returns the answer. */
export async function ask(helper: string, route: string, data: object) {
  const response = await post(helper, route, data);
  const body = await response.json();
  expect(response.ok, JSON.stringify(body)).toBe(true);
  return body;
}

/** A new workspace "Line" in an empty `parent`, with one module, Infeed. */
export async function makeLine(helper: string, parent: string): Promise<{ id: string; path: string }> {
  await rm(parent, { recursive: true, force: true });
  await mkdir(parent, { recursive: true });
  const workspace = await ask(helper, "workspaces", { parent, name: "Line" });
  await ask(helper, `workspaces/${workspace.id}/modules`, { name: "Infeed" });
  return workspace;
}

export const sourceCard = (page: Page) => page.getByRole("region", { name: "Source files" });
/** Imports `file` through the Import STEP button's file picker. */
export const choose = (page: Page, file: string) => sourceCard(page).locator('input[type="file"]').setInputFiles(file);

/** Opens the Infeed module of the workspace and starts building it. */
export async function openAndBuild(page: Page, workspaceId: string) {
  await page.goto(`/workspaces/${workspaceId}/modules/infeed`);
  await page.getByRole("main").getByRole("status").filter({ hasText: "You can look, but not change." }).getByRole("button", { name: "Start building" }).click();
  await expect(sourceCard(page).getByRole("button", { name: "Import STEP" })).toBeEnabled();
}
