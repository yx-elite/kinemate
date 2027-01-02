import { access, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import { fakeTrashFail, testTrashDir, testWorkspaces } from "../playwright.config";
import { heldAnswer, stillBox, tile } from "./helpers";

type Made = { id: string; name: string; path: string };

let parent: string;

// Each test starts with an empty recent list and its own folder for new workspaces.
test.beforeEach(async ({ request, baseURL }, testInfo) => {
  parent = path.join(testWorkspaces, testInfo.title.replace(/\W+/g, "-").slice(0, 60));
  await rm(parent, { recursive: true, force: true });
  await mkdir(parent, { recursive: true });
  await send(request, baseURL!, "DELETE", "workspaces/recent");
  await send(request, baseURL!, "POST", "settings", { defaultFolder: parent });
});

test.afterEach(async ({ request, baseURL }) => {
  await send(request, baseURL!, "POST", "settings", { defaultFolder: null });
});

async function send(request: APIRequestContext, baseURL: string, method: "POST" | "DELETE", route: string, data?: object) {
  const response = await request.fetch(`/api/${route}`, { method, data, headers: { origin: baseURL } });
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}

const makeWorkspace = (request: APIRequestContext, baseURL: string, name: string): Promise<Made> =>
  send(request, baseURL, "POST", "workspaces", { parent, name });

const onDisk = (target: string) => access(target).then(() => true, () => false);
const main = (page: Page) => page.getByRole("main");
const dialog = (page: Page) => page.getByRole("dialog");
/** The line of New workspace that says where it goes, as you select and copy it. The second one is the same, drawn in pieces. */
const savedIn = (page: Page, folder: string) => dialog(page).getByText(`Saved in ${folder}`, { exact: true }).first();

test("a new workspace is still there after a restart, and opens from the list", { tag: ["@home"] }, async ({ page, browser }) => {
  await page.goto("/");
  await expect(main(page).getByText("No workspaces yet")).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Browse library" })).toHaveAttribute("href", "/library");

  await main(page).getByRole("button", { name: "New workspace" }).click();
  await dialog(page).getByLabel("Name").fill("Test Line");
  // Its folder shows the name as you type, and the foot says where it goes, with the whole path when you point at it.
  await expect(dialog(page).getByText("Test Line", { exact: true })).toBeVisible();
  await expect(savedIn(page, parent)).toBeVisible();
  await dialog(page).getByRole("button", { name: "Create workspace" }).click();

  await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}$/);
  await expect(main(page).getByRole("heading", { name: "Test Line" })).toBeVisible();
  expect(await onDisk(path.join(parent, "Test Line.kinemate", "workspace.json"))).toBe(true);

  // The helper keeps nothing in memory, so a fresh browser on the same settings file is a restart.
  const fresh = await browser.newPage();
  await fresh.goto("/");
  await expect(main(fresh).getByRole("link", { name: "Open Test Line" })).toBeVisible();
  await expect(main(fresh).getByRole("link", { name: "Browse library" })).toHaveCount(0);
  await fresh.getByRole("link", { name: "Open Test Line" }).click();
  await expect(fresh).toHaveURL(page.url());
  await expect(main(fresh).getByRole("heading", { name: "Test Line" })).toBeVisible();
  await fresh.close();
});

test("a module is added from its dialog, and the same name twice is refused", { tag: ["@home", "@model"] }, async ({ page, request, baseURL }) => {
  const workspace = await makeWorkspace(request, baseURL!, "Packer");
  await page.goto(`/workspaces/${workspace.id}`);
  await expect(main(page).getByText("No modules yet")).toBeVisible();

  await main(page).getByRole("button", { name: "Add module" }).click();
  await dialog(page).getByLabel("Name").fill("Infeed");
  await expect(dialog(page).getByText("modules/infeed")).toBeVisible();
  await dialog(page).getByRole("button", { name: "Add module" }).click();

  await expect(page).toHaveURL(new RegExp(`/workspaces/${workspace.id}/modules/infeed$`));
  await expect(main(page).getByRole("heading", { name: "Infeed" })).toBeVisible();
  // The person who adds a module builds it at once, so they can import straight away.
  await expect(main(page).getByRole("button", { name: /^Building: you/ })).toHaveAccessibleName("Building: you");
  await expect(main(page).getByRole("button", { name: "Import STEP" })).toBeEnabled();
  expect(await onDisk(path.join(workspace.path, "modules", "infeed", "module.json"))).toBe(true);
  expect(await onDisk(path.join(workspace.path, "modules", "infeed", "lock.json"))).toBe(true);

  // The browser's Back leads to the workspace as it is now, with the new module in it.
  await page.goBack();
  await expect(tile(page, "Infeed")).toBeVisible();
  await page.goForward();
  await expect(main(page).getByRole("heading", { name: "Infeed" })).toBeVisible();

  // The workspace's own row in the sidebar leads back to it, and its menu adds a module too.
  const row = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Current workspace: Packer" });
  await row.click();
  await expect(tile(page, "Infeed")).toBeVisible();

  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Add module…" }).click();
  await dialog(page).getByLabel("Name").fill("INFEED");
  await dialog(page).getByRole("button", { name: "Add module" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("already has a module");
  await expect(dialog(page)).toBeVisible();
});

test("Add module takes the STEP file too, and its name from it", { tag: ["@home", "@model"] }, async ({ page, request, baseURL }) => {
  const workspace = await makeWorkspace(request, baseURL!, "Filler");
  await page.goto(`/workspaces/${workspace.id}`);
  await main(page).getByRole("button", { name: "Add module" }).click();
  const picker = dialog(page).getByLabel("STEP file");
  await picker.setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from("x") });
  await expect(dialog(page).getByRole("alert")).toContainText(".step or .stp");
  await picker.setInputFiles({ name: "Infeed_belt.step", mimeType: "application/step", buffer: Buffer.from("ISO-10303-21;\r\nHEADER;\r\nENDSEC;\r\nDATA;\r\n") });
  await expect(dialog(page).getByRole("alert")).toHaveCount(0);
  await expect(dialog(page).getByLabel("Name")).toHaveValue("Infeed belt");
  await expect(dialog(page).getByRole("button", { name: /^Infeed_belt\.step/ })).toBeVisible();
  await dialog(page).getByRole("button", { name: "Add module" }).click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${workspace.id}/modules/infeed-belt$`));
  await expect(page.getByRole("region", { name: "Source files" })).toContainText("Infeed_belt.step");
});

test("a module named in any language opens its own pages", { tag: ["@home", "@model"] }, async ({ page, request, baseURL }) => {
  const workspace = await makeWorkspace(request, baseURL!, "Linie");
  await send(request, baseURL!, "POST", `workspaces/${workspace.id}/modules`, { name: "Förderband" });
  await page.goto(`/workspaces/${workspace.id}`);
  await tile(page, "Förderband").click();
  await expect(main(page).getByRole("heading", { name: "Förderband" })).toBeVisible();
  await page.getByRole("link", { name: "Model" }).click();
  await expect(page.getByText("No STEP file yet")).toBeVisible();
});

test("opening a pasted folder puts that workspace once, at the top of the list", { tag: ["@home"] }, async ({ page, request, baseURL }) => {
  const line = await makeWorkspace(request, baseURL!, "Test Line");
  await makeWorkspace(request, baseURL!, "Other job");
  await page.goto("/");
  await expect(page.getByRole("link", { name: /^Open / }).first()).toHaveAccessibleName("Open Other job");

  await main(page).getByRole("button", { name: "Open folder…" }).click();
  const pathBox = dialog(page).getByLabel("Folder path");
  await pathBox.fill(path.join(parent, "Not here"));
  await pathBox.press("Enter");
  await expect(dialog(page).getByRole("alert")).toContainText("Not here");

  await pathBox.fill(line.path);
  await pathBox.press("Enter");
  await expect(pathBox).toHaveValue(line.path);
  await dialog(page).getByRole("button", { name: "Open workspace" }).click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${line.id}$`));

  await page.getByRole("link", { name: "Workspace", exact: true }).click();
  const cards = page.getByRole("link", { name: /^Open / });
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toHaveAccessibleName("Open Test Line");
});

test("removing a workspace from the list keeps its folder", { tag: ["@home"] }, async ({ page, request, baseURL }) => {
  const workspace = await makeWorkspace(request, baseURL!, "Old job");
  await page.goto("/");
  await main(page).getByRole("button", { name: "More actions for Old job" }).click();
  await page.getByRole("menuitem", { name: "Remove from list" }).click();

  await expect(main(page).getByText("No workspaces yet")).toBeVisible();
  await expect(page.getByText("Old job removed from the list")).toBeVisible();
  expect(await onDisk(path.join(workspace.path, "workspace.json"))).toBe(true);
});

const trashNameOf = async (page: Page) => ((await page.evaluate(() => navigator.userAgent.includes("Windows"))) ? "Recycle Bin" : "Trash");

test("a workspace is deleted from its card menu once its name is typed", { tag: ["@home"] }, async ({ page, request, baseURL }) => {
  await rm(testTrashDir, { recursive: true, force: true });
  const workspace = await makeWorkspace(request, baseURL!, "Old line");
  await send(request, baseURL!, "POST", `workspaces/${workspace.id}/modules`, { name: "Infeed" });
  await page.goto("/");
  const trashName = await trashNameOf(page);
  await main(page).getByRole("button", { name: "More actions for Old line" }).click();
  await page.getByRole("menuitem", { name: "Delete workspace" }).click();

  const remove = dialog(page).getByRole("button", { name: `Move to ${trashName}` });
  await expect(remove).toBeDisabled();
  await dialog(page).getByLabel("Type Old line to confirm").fill("Old line");
  await remove.click();

  await expect(main(page).getByText("No workspaces yet")).toBeVisible();
  await expect(page.getByText(`Moved Old line to the ${trashName}`)).toBeVisible();
  expect(await onDisk(workspace.path)).toBe(false);
  expect(await onDisk(path.join(testTrashDir, "Old line.kinemate", "workspace.json"))).toBe(true);
});

test("when Trash is unavailable, deleting a workspace keeps it until permanent delete is confirmed", { tag: ["@home"] }, async ({ page, request, baseURL }) => {
  await rm(testTrashDir, { recursive: true, force: true });
  const workspace = await makeWorkspace(request, baseURL!, "Network job");
  await writeFile(fakeTrashFail, "unavailable");
  try {
    await page.goto("/");
    const askToDelete = async () => {
      await main(page).getByRole("button", { name: "More actions for Network job" }).click();
      await page.getByRole("menuitem", { name: "Delete workspace" }).click();
      const input = dialog(page).getByLabel("Type Network job to confirm");
      await input.fill("Network job");
      await input.press("Enter");
      await expect(dialog(page).getByRole("heading", { name: "Delete Network job permanently?" })).toBeVisible();
    };

    // Pressing Enter again right after the second question shows must never delete permanently: Cancel has focus.
    await askToDelete();
    await expect(dialog(page).getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog(page)).toBeHidden();
    await expect(main(page).getByRole("link", { name: "Open Network job" })).toBeVisible();
    expect(await onDisk(path.join(workspace.path, "workspace.json"))).toBe(true);

    await askToDelete();
    await dialog(page).getByRole("button", { name: "Delete permanently" }).click();
    await expect(main(page).getByText("No workspaces yet")).toBeVisible();
    await expect(page.getByText("Deleted Network job permanently")).toBeVisible();
    expect(await onDisk(workspace.path)).toBe(false);
    expect(await onDisk(path.join(testTrashDir, "Network job.kinemate"))).toBe(false);
  } finally {
    await rm(fakeTrashFail, { force: true });
  }
});

test("a module is deleted from its menu on its page, or with a right-click on its row", { tag: ["@home", "@model"] }, async ({ page, request, baseURL }) => {
  const workspace = await makeWorkspace(request, baseURL!, "Packer");
  await send(request, baseURL!, "POST", `workspaces/${workspace.id}/modules`, { name: "Infeed" });
  await send(request, baseURL!, "POST", `workspaces/${workspace.id}/modules`, { name: "Gripper" });
  await page.goto(`/workspaces/${workspace.id}/modules/infeed`);
  await main(page).getByRole("button", { name: "More actions for Infeed" }).click();
  await page.getByRole("menuitem", { name: "Delete module…" }).click();
  await dialog(page).getByLabel("Type Infeed to confirm").fill("Infeed");
  await dialog(page).getByRole("button", { name: "Delete module" }).click();

  await expect(page).toHaveURL(new RegExp(`/workspaces/${workspace.id}$`));
  await expect(page.getByText("Deleted Infeed")).toBeVisible();
  await expect(main(page).getByRole("link", { name: /Infeed/ })).toHaveCount(0);
  expect(await onDisk(path.join(workspace.path, "modules", "infeed"))).toBe(false);

  await tile(page, "Gripper").click({ button: "right" });
  // It has no STEP file, so its menu has nothing to open in 3D.
  await expect(page.getByRole("menuitem", { name: "Open", exact: true })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Open in 3D" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Delete module…" }).click();
  await dialog(page).getByLabel("Type Gripper to confirm").fill("Gripper");
  await dialog(page).getByRole("button", { name: "Delete module" }).click();
  await expect(page.getByText("Deleted Gripper")).toBeVisible();
  await expect(main(page).getByText("No modules yet")).toBeVisible();
  expect(await onDisk(path.join(workspace.path, "modules", "gripper"))).toBe(false);
});

test("a module is renamed from its row in the sidebar, keeps its folder, and never takes another module's name", { tag: ["@home"] }, async ({ page, request, baseURL }) => {
  const workspace = await makeWorkspace(request, baseURL!, "Labeller");
  await send(request, baseURL!, "POST", `workspaces/${workspace.id}/modules`, { name: "Infeed" });
  await send(request, baseURL!, "POST", `workspaces/${workspace.id}/modules`, { name: "Gripper" });
  await page.goto(`/workspaces/${workspace.id}`);
  const panel = page.getByRole("complementary", { name: "Side panel" });
  await panel.getByRole("link", { name: "Infeed" }).hover();
  await panel.getByRole("button", { name: "More actions for Infeed" }).click();
  await page.getByRole("menuitem", { name: "Rename…" }).click();

  await dialog(page).getByLabel("Name").fill("GRIPPER");
  await dialog(page).getByRole("button", { name: "Rename" }).click();
  await expect(dialog(page).getByText('already has a module called "GRIPPER"')).toBeVisible();

  await dialog(page).getByLabel("Name").fill("Pallet infeed");
  await dialog(page).getByRole("button", { name: "Rename" }).click();
  await expect(page.getByText("Renamed to Pallet infeed")).toBeVisible();
  await expect(panel.getByRole("link", { name: "Pallet infeed" })).toBeVisible();
  await panel.getByRole("link", { name: "Pallet infeed" }).click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${workspace.id}/modules/infeed$`));
});

test("the card menu works with the keyboard only", { tag: ["@home"] }, async ({ page, context, request, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const workspace = await makeWorkspace(request, baseURL!, "Keyboard job");
  await page.goto("/");
  const more = main(page).getByRole("button", { name: "More actions for Keyboard job" });
  for (let i = 0; i < 30 && !(await more.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(more).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Open" })).toBeFocused();
  const copy = page.getByRole("menuitem", { name: "Copy path" });
  for (let i = 0; i < 6 && !(await copy.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("ArrowDown");
  await expect(copy).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Path copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(workspace.path);

  await more.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Open" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/workspaces/${workspace.id}$`));
});

test("Settings sets the default folder and clears the recent list", { tag: ["@home", "@settings"] }, async ({ page, request, baseURL }) => {
  const workspace = await makeWorkspace(request, baseURL!, "Settings job");
  const elsewhere = path.join(parent, "Elsewhere");
  await mkdir(elsewhere);
  await page.goto("/settings/workspaces");

  await page.getByRole("button", { name: "Change…" }).click();
  await dialog(page).getByLabel("Folder path").fill(elsewhere);
  await dialog(page).getByLabel("Folder path").press("Enter");
  await expect(dialog(page).getByText("No subfolders.")).toBeVisible();
  await dialog(page).getByRole("button", { name: "Use this folder" }).click();
  await expect(main(page).getByText(elsewhere, { exact: true })).toBeVisible();

  await main(page).getByRole("button", { name: "Clear recent list" }).click();
  await dialog(page).getByRole("button", { name: "Clear recent list" }).click();
  // Local copies can say "Empty" too, so the cleared list shows by its button.
  await expect(main(page).getByRole("button", { name: "Clear recent list" })).toBeDisabled();
  await expect(dialog(page)).toHaveCount(0);
  await page.goto("/");
  await expect(main(page).getByText("No workspaces yet")).toBeVisible();
  expect(await onDisk(path.join(workspace.path, "workspace.json"))).toBe(true);

  await main(page).getByRole("button", { name: "New workspace" }).click();
  await expect(savedIn(page, elsewhere)).toBeVisible();
});

test("New workspace shows the whole path of its folder, and cuts a long one in its middle", { tag: ["@home"] }, async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  /** Opens the dialog with new workspaces going in `folder`. Gives how much of each piece of its path doesn't show. */
  const cutIn = async (folder: string) => {
    await page.route("**/api/folders", (route) => route.fulfill({ json: { path: folder, parent: null, workspace: false, folders: [], places: [] } }));
    await page.goto("/");
    await main(page).getByRole("button", { name: "New workspace" }).click();
    await expect(savedIn(page, folder)).toBeVisible();
    return dialog(page).locator("[data-says] [aria-hidden] span span").evaluateAll((pieces) => pieces.map((piece) => ({ words: piece.textContent, cut: piece.scrollWidth > piece.clientWidth })));
  };
  expect((await cutIn("C:\\Users\\alexandra\\Documents")).filter(({ cut }) => cut)).toEqual([]);
  const long = "C:\\Users\\alexandra.wolfeschlegelstein\\Documents";
  expect(await cutIn(long)).toEqual([
    { words: "C:\\Users\\", cut: false },
    { words: "alexandra.wolfeschlegelstein", cut: true },
    { words: "\\Documents", cut: false },
  ]);
  // One click takes the whole path, also the part that doesn't show, and so does marking a few letters near its end.
  const line = await stillBox(savedIn(page, long));
  const copied = async () => {
    await page.keyboard.press("ControlOrMeta+c");
    return page.evaluate(() => navigator.clipboard.readText());
  };
  await page.mouse.click(line.x + line.width - 20, line.y + line.height / 2);
  expect(await copied()).toBe(long);
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await dialog(page).getByLabel("Name").click();
  await page.mouse.move(line.x + line.width - 60, line.y + line.height / 2);
  await page.mouse.down();
  await page.mouse.move(line.x + line.width - 15, line.y + line.height / 2, { steps: 5 });
  await page.mouse.up();
  expect(await copied()).toBe(long);
  await page.mouse.move(0, 0);
  await savedIn(page, long).hover();
  await expect(page.getByRole("tooltip").or(page.locator("[data-slot=tooltip-content]")).first()).toHaveText(long);
});

test("New workspace turns to the folders and back, and keeps the name", { tag: ["@home"] }, async ({ page }) => {
  const elsewhere = path.join(parent, "Elsewhere");
  await mkdir(elsewhere);
  await page.goto("/");
  await main(page).getByRole("button", { name: "New workspace" }).click();
  await dialog(page).getByLabel("Name").fill("Line 9");
  await dialog(page).getByRole("button", { name: "Change" }).click();
  await expect(dialog(page).getByRole("heading", { name: "Choose a folder" })).toBeVisible();
  await dialog(page).getByRole("button", { name: "Back" }).click();
  await expect(dialog(page).getByLabel("Name")).toHaveValue("Line 9");

  await dialog(page).getByRole("button", { name: "Change" }).click();
  await dialog(page).getByRole("group", { name: "Folders" }).getByRole("button", { name: "Elsewhere" }).click();
  // The foot names the folder you are in.
  await expect(dialog(page).locator(`[data-says=${JSON.stringify(elsewhere)}]`)).toHaveText("Elsewhere");
  await dialog(page).getByRole("button", { name: "Use this folder" }).click();
  await expect(savedIn(page, elsewhere)).toBeVisible();
  await dialog(page).getByRole("button", { name: "Create workspace" }).click();
  await expect(main(page).getByRole("heading", { name: "Line 9" })).toBeVisible();
  expect(await onDisk(path.join(elsewhere, "Line 9.kinemate", "workspace.json"))).toBe(true);
});

test("a workspace whose folder is gone says so instead of crashing", { tag: ["@home"] }, async ({ page, request, baseURL }) => {
  const workspace = await makeWorkspace(request, baseURL!, "Gone job");
  await rm(workspace.path, { recursive: true });
  await page.goto("/");
  await expect(main(page).getByText("No workspaces yet")).toBeVisible();

  await page.goto(`/workspaces/${workspace.id}`);
  await expect(main(page).getByRole("alert")).toContainText("can't open this workspace");
  await expect(main(page).getByRole("alert")).toContainText("Gone job.kinemate");
});

/** Presses Cancel once the helper has done what the dialog asked, and only then lets its answer through. */
async function cancelBeforeAnswer(page: Page, held: Awaited<ReturnType<typeof heldAnswer>>) {
  await held.asked;
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(dialog(page)).toBeHidden();
  held.answer();
}

test("Cancel while a workspace is still being made or opened leaves you where you are, with it on your list", { tag: ["@home"] }, async ({ page, request, baseURL }) => {
  const shared = await makeWorkspace(request, baseURL!, "Shared job");
  await send(request, baseURL!, "DELETE", "workspaces/recent");
  await page.goto("/");

  const making = await heldAnswer(page, "**/api/workspaces");
  await main(page).getByRole("button", { name: "New workspace" }).click();
  await dialog(page).getByLabel("Name").fill("Slow job");
  await dialog(page).getByRole("button", { name: "Create workspace" }).click();
  await cancelBeforeAnswer(page, making);
  await expect(page.getByRole("link", { name: "Open Slow job" })).toBeVisible();
  await expect(page).toHaveURL("/");

  const opening = await heldAnswer(page, "**/api/workspaces/open");
  await main(page).getByRole("button", { name: "Open folder…" }).click();
  await dialog(page).getByRole("button", { name: "Shared job Workspace" }).click();
  await dialog(page).getByRole("button", { name: "Open workspace" }).click();
  await cancelBeforeAnswer(page, opening);
  await expect(page.getByRole("link", { name: "Open Shared job" })).toBeVisible();
  await expect(page).toHaveURL("/");
  expect(await onDisk(shared.path)).toBe(true);
});

const stepFile = (name: string) => ({ name, mimeType: "application/step", buffer: Buffer.from("ISO-10303-21;\r\nHEADER;\r\nENDSEC;\r\nDATA;\r\n") });

/** Adds a module from a STEP file, up to the click that makes it. */
async function addInfeed(page: Page) {
  await main(page).getByRole("button", { name: "Add module" }).click();
  await dialog(page).getByLabel("STEP file").setInputFiles(stepFile("Infeed.step"));
  await dialog(page).getByRole("button", { name: "Add module" }).click();
}

test("Cancel while a module is still being made sends no file, and leaves you where you are", { tag: ["@home", "@model"] }, async ({ page, request, baseURL }) => {
  const workspace = await makeWorkspace(request, baseURL!, "Packer");
  await page.goto(`/workspaces/${workspace.id}`);
  const sent: string[] = [];
  page.on("request", (asked) => void (asked.method() === "POST" && asked.url().includes("/revisions") && sent.push(asked.url())));
  const making = await heldAnswer(page, "**/modules");
  await addInfeed(page);
  await cancelBeforeAnswer(page, making);
  await expect(tile(page, "Infeed")).toBeVisible();
  await expect(page).toHaveURL(`/workspaces/${workspace.id}`);
  expect(sent).toEqual([]);
});

test("another file after one that failed goes into the module already made, under the name the dialog shows", { tag: ["@home", "@model"] }, async ({ page, request, baseURL }) => {
  const workspace = await makeWorkspace(request, baseURL!, "Packer");
  await page.goto(`/workspaces/${workspace.id}`);
  let failing = true;
  await page.route("**/revisions**", (route) => (failing && route.request().method() === "POST" ? route.fulfill({ status: 500, json: { error: { code: "TEST", message: "The disk is full." } } }) : route.fallback()));
  await addInfeed(page);
  await expect(dialog(page).getByRole("alert")).toContainText("The disk is full.");

  failing = false;
  await dialog(page).getByLabel("STEP file").setInputFiles(stepFile("Outfeed.step"));
  await expect(dialog(page).getByRole("button", { name: /^Outfeed\.step/ })).toBeVisible();
  await expect(dialog(page).getByText("modules/infeed")).toBeVisible();
  await expect(dialog(page).getByLabel("Name")).toHaveValue("Infeed");
  await dialog(page).getByRole("button", { name: "Add module" }).click();
  await expect(page).toHaveURL(`/workspaces/${workspace.id}/modules/infeed`);
  await expect(page.getByRole("region", { name: "Source files" })).toContainText("Outfeed.step");
});

test("why a workspace didn't open goes away once you pick another one or another folder", { tag: ["@home"] }, async ({ page, request, baseURL }) => {
  const newer = await makeWorkspace(request, baseURL!, "Newer job");
  await makeWorkspace(request, baseURL!, "Other job");
  await writeFile(path.join(newer.path, "workspace.json"), JSON.stringify({ format: 999 }));
  await page.goto("/");
  await main(page).getByRole("button", { name: "Open folder…" }).click();
  const refused = dialog(page).getByRole("alert");
  const openNewer = async () => {
    await dialog(page).getByRole("button", { name: "Newer job Workspace" }).click();
    await dialog(page).getByRole("button", { name: "Open workspace" }).click();
    await expect(refused).toContainText("format 999");
  };
  await openNewer();
  await dialog(page).getByRole("button", { name: "Other job Workspace" }).click();
  await expect(refused).toBeHidden();

  await openNewer();
  await dialog(page).getByRole("button", { name: "Up one folder" }).click();
  await expect(dialog(page).getByLabel("Folder path")).not.toHaveValue(parent);
  await expect(refused).toBeHidden();
});

test("a module whose look can't be read says which file and why, on its Overview and on its 3D pages, and its other pages stay a click away", { tag: ["@home", "@model", "@look"] }, async ({ page, request, baseURL }) => {
  const workspace = await makeWorkspace(request, baseURL!, "Packer");
  await send(request, baseURL!, "POST", `workspaces/${workspace.id}/modules`, { name: "Infeed" });
  await writeFile(path.join(workspace.path, "modules", "infeed", "look.json"), "{ cut");
  for (const address of ["/model", "/model?view=look", "/model?view=motion", ""]) {
    await page.goto(`/workspaces/${workspace.id}/modules/infeed${address}`);
    await expect(main(page).getByRole("alert"), address).toContainText("Kinemate can't open this module");
    await expect(main(page).getByRole("alert"), address).toContainText(/look\.json.*is not valid JSON/);
  }
  await page.getByRole("link", { name: "Versions", exact: true }).click();
  await expect(main(page).getByRole("heading", { name: "Versions", exact: true })).toBeVisible();
});

test("a workspace is renamed from its menu on Home, and its folder shows the name as you type", { tag: ["@home"] }, async ({ page, request, baseURL }) => {
  const workspace = await makeWorkspace(request, baseURL!, "Test Line");
  await page.goto("/");
  await page.getByRole("link", { name: "Open Test Line" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rename…" }).click();
  await dialog(page).getByLabel("Name").fill("Line/4");
  await expect(dialog(page).getByRole("alert")).toBeVisible();
  await expect(dialog(page).getByRole("button", { name: "Rename", exact: true })).toBeDisabled();
  await dialog(page).getByLabel("Name").fill("Line 4");
  await expect(dialog(page).getByText("Line 4", { exact: true })).toBeVisible();
  await expect(dialog(page)).toContainText("Folder: Line 4.kinemate");
  await dialog(page).getByLabel("Name").press("Enter");
  await expect(page.getByRole("link", { name: "Open Line 4" })).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(() => onDisk(path.join(parent, "Line 4.kinemate", "workspace.json"))).toBe(true);
  expect(await onDisk(workspace.path)).toBe(false);
});

test("a workspace is renamed in its own title, and never over a name someone else gave it", { tag: ["@home"] }, async ({ page, request, baseURL }) => {
  const workspace = await makeWorkspace(request, baseURL!, "Packer");
  await page.goto(`/workspaces/${workspace.id}`);
  const title = (name: string) => main(page).getByRole("heading", { name, exact: true });
  const edit = async (from: string) => {
    await title(from).hover();
    await main(page).getByRole("button", { name: `Rename ${from}` }).click();
    return main(page).getByRole("textbox", { name: `New name for ${from}` });
  };

  await (await edit("Packer")).press("Escape");
  await expect(title("Packer")).toBeVisible();

  const box = await edit("Packer");
  await box.fill("Pack/er");
  await box.press("Enter");
  await expect(main(page).getByRole("alert")).toBeVisible();
  await box.fill("Packer 2");
  await expect(main(page).getByRole("alert")).toHaveCount(0);
  await box.press("Enter");
  await expect(title("Packer 2")).toBeVisible();
  await expect(page.getByText("Renamed to Packer 2")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Current workspace: Packer 2" })).toBeVisible();

  // Someone else renames it while this page still shows the old name.
  await send(request, baseURL!, "POST", `workspaces/${workspace.id}`, { seen: "Packer 2", name: "Theirs" });
  const late = await edit("Packer 2");
  await late.fill("Mine");
  await late.press("Enter");
  await expect(main(page).getByRole("alert")).toContainText("Theirs");
  await expect(title("Theirs")).toBeVisible();
});
