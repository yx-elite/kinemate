import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { secondHelper, testWorkspaces } from "../playwright.config";

// The first helper runs as Ada on Computer A, the second as Ben on Computer B (playwright.config.ts).
let workspace: { id: string; path: string };

test.beforeEach(async ({ baseURL }, testInfo) => {
  const parent = path.join(testWorkspaces, `builder-${testInfo.title.replace(/\W+/g, "-").slice(0, 40)}`);
  await rm(parent, { recursive: true, force: true });
  await mkdir(parent, { recursive: true });
  workspace = await ask(baseURL!, "workspaces", { parent, name: "Line" });
  await ask(baseURL!, `workspaces/${workspace.id}/modules`, { name: "Infeed" });
  // The second computer opens the same folder, as on a shared drive.
  await ask(secondHelper, "workspaces/open", { path: workspace.path });
});

/** Sends a change to a helper the way its own screens do. */
const post = (helper: string, route: string, data: object) =>
  fetch(`${helper}/api/${route}`, { method: "POST", headers: { origin: helper, "content-type": "application/json" }, body: JSON.stringify(data) });

async function ask(helper: string, route: string, data: object) {
  const response = await post(helper, route, data);
  const body = await response.json();
  expect(response.ok, JSON.stringify(body)).toBe(true);
  return body;
}

const moduleUrl = () => `/workspaces/${workspace.id}/modules/infeed`;
const lockFile = () => path.join(workspace.path, "modules", "infeed", "lock.json");
const readLockFile = async () => JSON.parse(await readFile(lockFile(), "utf8"));
const main = (page: Page) => page.getByRole("main");
const chip = (page: Page) => main(page).getByRole("button", { name: /^(Building:|Nobody is building)/ });
const banner = (page: Page) => main(page).getByRole("status").filter({ hasText: "You can look, but not change." });
// Another window or computer shows a change on its next ask, a few seconds later.
const soon = { timeout: 10_000 };

async function openOn(browser: Browser, helper: string): Promise<Page> {
  const page = await (await browser.newContext({ baseURL: helper })).newPage();
  await page.goto(moduleUrl());
  return page;
}

async function chooseInChip(page: Page, action: string) {
  await chip(page).click();
  await page.getByRole("menuitem", { name: action }).click();
}

test("two computers: while Ada builds, Ben sees her name and can't change the module", async ({ browser, baseURL }) => {
  const ada = await openOn(browser, baseURL!);
  const ben = await openOn(browser, secondHelper);
  await expect(chip(ada)).toHaveAccessibleName("Nobody is building");
  await chooseInChip(ada, "Start building");
  await expect(chip(ada)).toHaveAccessibleName("Building: you");
  await expect(banner(ada)).toBeHidden();

  await expect(chip(ben)).toHaveAccessibleName(/^Building: Ada/, soon);
  await expect(banner(ben)).toContainText("Ada is building this module.");
  await expect(main(ben).getByRole("button", { name: "Import STEP" })).toBeDisabled();
  await chip(ben).click();
  await expect(ben.getByRole("menu")).toContainText("On Computer A");
  await expect(ben.getByRole("menuitem", { name: "Start building" })).toHaveCount(0);
  await ben.keyboard.press("Escape");
  const refused = await post(secondHelper, `workspaces/${workspace.id}/modules/infeed/lock`, { window: crypto.randomUUID(), action: "take" });
  expect(refused.status).toBe(409);
  expect((await refused.json()).error.message).toContain("Ada on Computer A is building");

  await chooseInChip(ada, "Stop building");
  await expect(chip(ben)).toHaveAccessibleName("Nobody is building", soon);
  await banner(ben).getByRole("button", { name: "Start building" }).click();
  await expect(chip(ben)).toHaveAccessibleName("Building: you");
  await expect(chip(ada)).toHaveAccessibleName(/^Building: Ben/, soon);
});

test("one computer, two windows: only one window builds, and building moves without a takeover", async ({ context }) => {
  const first = await context.newPage();
  await first.goto(moduleUrl());
  const second = await context.newPage();
  await second.goto(moduleUrl());

  await chooseInChip(first, "Start building");
  await expect(chip(first)).toHaveAccessibleName("Building: you");
  const lock = await readLockFile();

  await expect(chip(second)).toHaveAccessibleName("Building: you, in another window", soon);
  await expect(banner(second)).toContainText("You are building in another window.");
  await expect(main(second).getByRole("button", { name: "Import STEP" })).toBeDisabled();
  await expect(main(second).getByRole("button", { name: "Save version" })).toBeDisabled();

  await banner(second).getByRole("button", { name: "Build in this window" }).click();
  await expect(chip(second)).toHaveAccessibleName("Building: you");
  await expect(banner(second)).toBeHidden();
  await expect(chip(first)).toHaveAccessibleName("Building: you, in another window", soon);
  expect(await readLockFile()).toEqual(lock);
});

test("a lock.json left empty by a crash shows an unknown builder, and a countdown to take over", async ({ page }) => {
  await writeFile(lockFile(), "");
  await page.goto(moduleUrl());
  await expect(chip(page)).toHaveAccessibleName(/^Building: unknown [12]:\d\d$/);
  await expect(banner(page)).toContainText("Someone is building this module.");
  await expect(banner(page).getByRole("button", { name: /^Take over in [12]:\d\d$/ })).toBeDisabled();
});
