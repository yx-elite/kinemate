import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { inDesktopApp } from "./desktop-app";
import { ask, freshLine } from "./helpers";
import { conveyor, makeConveyor } from "./machines";
import { script, type Step } from "./motion-page";
import { changeSettings, fakeSays } from "./provider";

// Kinora on several machines at once, and the sign of what it does on each: on its tab in the desktop
// app, and in the side panel. The runs start as another window would start them, so the page only watches.

const line = freshLine("signs");
test.beforeAll(() => makeConveyor());
test.beforeEach(async () => {
  await fakeSays("ok");
  await changeSettings({ provider: { kind: "claude-code" } });
});

const MACHINES = ["Infeed", "Outfeed", "Gripper", "Lift"] as const;
type Machine = (typeof MACHINES)[number];

const WORKS = "Kinora is working";
const ASKS = "Kinora needs your answer";
const DONE = "Kinora is done";
const STOPPED = "Kinora stopped";

/** The window that builds, which is none of the test's pages. */
const window = randomUUID();
const route = (machine: Machine) => `workspaces/${line.workspace.id}/modules/${machine.toLowerCase()}`;
const href = (machine: Machine) => `/${route(machine)}`;

/** Makes these machines ready for Kinora: a module each, with the conveyor's part list. */
async function makeReady(helper: string, machines: readonly Machine[]) {
  const file = await readFile(conveyor);
  for (const machine of machines) {
    if (machine !== "Infeed") await ask(helper, `workspaces/${line.workspace.id}/modules`, { name: machine });
    await ask(helper, `${route(machine)}/lock`, { window, action: "take" });
    const sent = await fetch(`${helper}/api/${route(machine)}/revisions?window=${window}&name=test.step`, { method: "POST", headers: { origin: helper }, body: file });
    expect(sent.ok, await sent.text()).toBe(true);
    const parts = async () => (await (await fetch(`${helper}/api/${route(machine)}/revisions`)).json())[0]?.parts;
    await expect.poll(parts, { timeout: 60_000 }).toBeTruthy();
  }
}

/** What the helper says Kinora does on `machine` now. */
const signOf = async (helper: string, machine: Machine) => (await (await fetch(`${helper}/api/ai/signs`)).json()).find((one: { workspace: string; module: string }) => one.workspace === line.workspace.id && one.module === machine.toLowerCase())?.sign;

/** Starts Kinora on `machine`, and waits until the sign there is `sign`: the stand-in reads its script as it starts, so the next run may have another. */
async function start(helper: string, machine: Machine, steps: Step[], sign: string, end: "success" | "budget" = "success") {
  await script(steps, end);
  await ask(helper, `${route(machine)}/ai/runs`, { window, message: "What moves?" });
  if (sign === "work") await expect.poll(async () => JSON.stringify((await (await fetch(`${helper}/api/${route(machine)}/ai/runs/current`)).json()).events), { timeout: 20_000 }).toContain("I look at it.");
  await expect.poll(() => signOf(helper, machine), { timeout: 20_000 }).toBe(sign);
}
const works = (helper: string, machine: Machine) => start(helper, machine, [{ say: "I look at it." }, { hang: true }], "work");
const asks = (helper: string, machine: Machine) => start(helper, machine, [{ call: "ask_engineer", args: { question: "Does it rise?", options: ["Yes", "No"] } }, { say: "Thank you." }], "ask");
const ends = (helper: string, machine: Machine) => start(helper, machine, [{ say: "Nothing moves." }], "done");
const fails = (helper: string, machine: Machine) => start(helper, machine, [{ say: "I look at it." }], "bad", "budget");

/** Stops what Kinora does on `machine`, if anything, as its Stop button does. */
async function stop(helper: string, machine: Machine) {
  const runs = `${helper}/api/${route(machine)}/ai/runs`;
  const { run } = await (await fetch(`${runs}/current`)).json();
  if (run && !run.ended) await fetch(`${runs}/${run.id}`, { method: "DELETE", headers: { origin: helper, "content-type": "application/json" }, body: JSON.stringify({ window }) });
}

/** Runs left working would go on into the next test. */
test.afterEach(async ({ baseURL }) => {
  for (const machine of MACHINES) await stop(baseURL!, machine);
  await changeSettings({ provider: null });
});

const panel = (page: Page) => page.getByRole("complementary", { name: "Side panel" });
const sign = (place: Locator, name: string) => place.getByRole("img", { name, exact: true });
/** The row of a module in the side panel's list. */
const row = (page: Page, machine: Machine) => panel(page).getByRole("link", { name: new RegExp(`^${machine}\\b`) });
const tab = (page: Page, machine: Machine) => page.locator("[data-desktop-row]").getByRole("tab", { name: new RegExp(`^${machine}, Line`) });

test("Kinora works on two machines at once, and the side panel shows what it does on each until you look", { tag: ["@home", "@chat"] }, async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  const helper = baseURL!;
  await makeReady(helper, MACHINES);
  await page.goto(`/workspaces/${line.workspace.id}`);
  await expect(row(page, "Infeed")).toBeVisible();
  const before = await row(page, "Infeed").boundingBox();

  await works(helper, "Infeed");
  await asks(helper, "Outfeed");
  await ends(helper, "Gripper");
  await fails(helper, "Lift");
  await expect(sign(row(page, "Infeed"), WORKS)).toBeVisible({ timeout: 10_000 });
  await expect(sign(row(page, "Outfeed"), ASKS)).toBeVisible();
  await expect(sign(row(page, "Gripper"), DONE)).toBeVisible();
  await expect(sign(row(page, "Lift"), STOPPED)).toBeVisible();
  // The row keeps its place and its size.
  expect(await row(page, "Infeed").boundingBox()).toEqual(before);

  // Shut, the workspace's own icon says what needs you most, in words too.
  await page.getByRole("button", { name: "Hide side panel" }).click();
  const home = page.getByRole("navigation", { name: "Main" });
  await expect(home.getByRole("link", { name: "Current workspace: Line" })).toHaveAccessibleDescription(ASKS);
  await page.getByRole("button", { name: "Show side panel" }).click();

  // A second run on the same machine is refused, and says why.
  const second = await fetch(`${helper}/api/${route("Infeed")}/ai/runs`, { method: "POST", headers: { origin: helper, "content-type": "application/json" }, body: JSON.stringify({ window, message: "And now?" }) });
  expect(second.status).toBe(409);
  expect(JSON.stringify(await second.json())).toContain("already working on Infeed");

  // Once you look at a machine, that it is done shows no more. The others keep their signs.
  await row(page, "Gripper").click();
  await page.waitForURL(`**${href("Gripper")}`);
  await expect.poll(() => signOf(helper, "Gripper")).toBeUndefined();
  await page.goto(`/workspaces/${line.workspace.id}`);
  await expect(sign(row(page, "Lift"), STOPPED)).toBeVisible();
  await expect(sign(row(page, "Infeed"), WORKS)).toBeVisible();
  await expect(sign(row(page, "Gripper"), DONE)).toHaveCount(0);
});

test("each tab shows what Kinora does on its machine, and its close button takes the sign's place under the pointer", { tag: ["@desktop", "@chat"] }, async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  const helper = baseURL!;
  await makeReady(helper, MACHINES);
  await ask(helper, `workspaces/${line.workspace.id}/modules`, { name: "Table" });
  await inDesktopApp(page);
  // You look at Table, which has no STEP file, so no 3D view slows the test.
  const tabs = ["Table", ...MACHINES].map((name) => ({ workspace: line.workspace.id, module: name.toLowerCase(), name, workspaceName: "Line", href: `/workspaces/${line.workspace.id}/modules/${name.toLowerCase()}` }));
  await page.addInitScript((kept) => localStorage.getItem("km-tabs") ?? localStorage.setItem("km-tabs", kept), JSON.stringify({ home: "/", tabs }));
  await page.goto(tabs[0].href);
  await expect(tab(page, "Infeed")).toBeVisible();
  const before = await tab(page, "Infeed").boundingBox();

  await works(helper, "Infeed");
  await asks(helper, "Outfeed");
  await ends(helper, "Gripper");
  await fails(helper, "Lift");
  await expect(sign(tab(page, "Infeed"), WORKS)).toBeVisible({ timeout: 10_000 });
  await expect(sign(tab(page, "Outfeed"), ASKS)).toBeVisible();
  await expect(sign(tab(page, "Gripper"), DONE)).toBeVisible();
  await expect(sign(tab(page, "Lift"), STOPPED)).toBeVisible();
  await expect(tab(page, "Outfeed")).toHaveAccessibleName(`Outfeed, Line, ${ASKS}`);
  expect(await tab(page, "Infeed").boundingBox()).toEqual(before);

  await tab(page, "Outfeed").hover();
  await expect(tab(page, "Outfeed").getByRole("button", { name: "Close Outfeed" })).toHaveCSS("opacity", "1");
  await expect(sign(tab(page, "Outfeed"), ASKS)).toHaveCSS("opacity", "0");

  await stop(helper, "Outfeed");
  // You stopped it yourself, so no sign says so. The other machine works on.
  await expect(sign(tab(page, "Outfeed"), ASKS)).toHaveCount(0);
  await expect(tab(page, "Outfeed")).toHaveAccessibleName("Outfeed, Line");
  await expect(sign(tab(page, "Infeed"), WORKS)).toBeVisible();

  // You look at the machine that stopped: its red dot goes.
  await tab(page, "Lift").click();
  await expect(sign(tab(page, "Lift"), STOPPED)).toHaveCount(0);
  await expect.poll(() => signOf(helper, "Lift")).toBeUndefined();
});
