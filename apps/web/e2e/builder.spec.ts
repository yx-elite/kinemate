import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { secondHelper, testWorkspaces } from "../playwright.config";
import { ask, closeWindows, makeLine, post } from "./helpers";

// The first helper runs as Engineer A on Computer A, the second as Engineer B on Computer B (playwright.config.ts).
let workspace: { id: string; path: string };

test.beforeEach(async ({ baseURL }, testInfo) => {
  const parent = path.join(testWorkspaces, `builder-${testInfo.title.replace(/\W+/g, "-").slice(0, 40)}`);
  workspace = await makeLine(baseURL!, parent);
  // The second computer opens the same folder, as on a shared drive.
  await ask(secondHelper, "workspaces/open", { path: workspace.path });
});

test.afterEach(({ browser }) => closeWindows(browser));

const moduleUrl = () => `/workspaces/${workspace.id}/modules/infeed`;
const lockFile = () => path.join(workspace.path, "modules", "infeed", "lock.json");
const readLockFile = async () => JSON.parse(await readFile(lockFile(), "utf8"));
const main = (page: Page) => page.getByRole("main");
const chip = (page: Page) => main(page).getByRole("button", { name: /^(Building:|Viewing ·)/ });
const startBuilding = (page: Page) => main(page).getByRole("button", { name: "Start building" });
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
  await page.getByRole("dialog").getByRole("button", { name: action }).click();
}

test("two computers: while Engineer A builds, Engineer B sees their name and can't change the module", { tag: ["@teamwork"] }, async ({ browser, baseURL }) => {
  const engineerA = await openOn(browser, baseURL!);
  const engineerB = await openOn(browser, secondHelper);
  await expect(startBuilding(engineerA)).toBeVisible();
  await expect(banner(engineerA)).toBeHidden();
  await startBuilding(engineerA).click();
  await expect(chip(engineerA)).toHaveAccessibleName("Building: you");
  await expect(banner(engineerA)).toBeHidden();

  await expect(chip(engineerB)).toHaveAccessibleName(/^Viewing · Engineer A is building/, soon);
  await expect(banner(engineerB)).toContainText("Engineer A is building this module.");
  await expect(main(engineerB).getByRole("button", { name: "Import STEP" })).toBeDisabled();
  // The empty place for the machine takes no click either, so it never opens the file picker.
  await expect(main(engineerB).getByRole("button", { name: /^No machine yet/ })).toBeDisabled();
  await chip(engineerB).click();
  await expect(engineerB.getByRole("dialog")).toContainText("On Computer A");
  await expect(engineerB.getByRole("dialog").getByRole("button", { name: "Start building" })).toHaveCount(0);
  await engineerB.keyboard.press("Escape");
  const refused = await post(secondHelper, `workspaces/${workspace.id}/modules/infeed/lock`, { window: crypto.randomUUID(), action: "take" });
  expect(refused.status).toBe(409);
  expect((await refused.json()).error.message).toContain("Engineer A on Computer A is building");

  await chooseInChip(engineerA, "Stop building");
  await expect(startBuilding(engineerB)).toBeVisible(soon);
  await expect(banner(engineerB)).toBeHidden();
  await startBuilding(engineerB).click();
  await expect(chip(engineerB)).toHaveAccessibleName("Building: you");
  await expect(chip(engineerA)).toHaveAccessibleName(/^Viewing · Engineer B is building/, soon);
});

test("one computer, two windows: only one window builds, and building moves without a takeover", { tag: ["@teamwork"] }, async ({ context }) => {
  const first = await context.newPage();
  await first.goto(moduleUrl());
  const second = await context.newPage();
  await second.goto(moduleUrl());

  await startBuilding(first).click();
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

test("a lock.json left empty by a crash shows an unknown builder, and a countdown to take over", { tag: ["@teamwork"] }, async ({ page }) => {
  await writeFile(lockFile(), "");
  await page.goto(moduleUrl());
  await expect(chip(page)).toHaveAccessibleName(/^Building: unknown [12]:\d\d$/);
  await expect(banner(page)).toContainText("Someone is building this module.");
  await expect(banner(page).getByRole("button", { name: /^Take over in [12]:\d\d$/ })).toBeDisabled();
});

test("after Engineer A's Kinemate crashed, Engineer A resumes building within seconds, without the 2-minute wait", { tag: ["@teamwork"] }, async ({ browser, baseURL }) => {
  // Most of this test is waiting: about 20 s pass before a silent builder counts as stopped.
  test.setTimeout(60_000);
  // What a crash leaves: a lock naming Engineer A on Computer A, and no heartbeat.
  const crashed = { format: 1, token: crypto.randomUUID(), builder: { user: "Engineer A", computer: "Computer A" }, since: new Date().toISOString(), takenOverFrom: null };
  await writeFile(lockFile(), JSON.stringify(crashed));
  const engineerA = await openOn(browser, baseURL!);
  const engineerB = await openOn(browser, secondHelper);

  // First one beat's wait, in case another Kinemate of Engineer A's still builds.
  await expect(chip(engineerA)).toHaveAccessibleName(/^Building: you, checking 0:\d\d$/);
  await expect(banner(engineerA).getByRole("button", { name: /^Resume building in 0:\d\d$/ })).toBeDisabled();
  await expect(chip(engineerA)).toHaveAccessibleName("Building: you, stopped", { timeout: 30_000 });
  await expect(banner(engineerA)).toContainText("Your last session stopped while you were building.");
  await expect(chip(engineerB)).toHaveAccessibleName(/^Viewing · Engineer A is building/);

  await banner(engineerA).getByRole("button", { name: "Resume building" }).click();
  await expect(chip(engineerA)).toHaveAccessibleName("Building: you");
  await expect(banner(engineerA)).toBeHidden();
  expect(await readLockFile()).toMatchObject({ builder: crashed.builder, takenOverFrom: crashed.builder });
  await expect(chip(engineerB)).toHaveAccessibleName("Viewing · Engineer A is building");
});
