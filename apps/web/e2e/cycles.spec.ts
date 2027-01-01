import { readFile, writeFile } from "node:fs/promises";
import { type CyclesFile, cyclesOf, LookFile, mergeProposal, type MotionFile, type MotionStep, Proposal, type SavedMotion } from "@kinemate/schema";
import { modulePaths } from "@kinemate/workspace";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { choose, freshLine, openAndBuild, preview, ready, viewReady } from "./helpers";
import { conveyor, makeConveyor } from "./machines";
import { bar, card, hintBox, motionPage, proposal, runDone, script, sendButton, stepBars, stopLeftRun, stopperTakesOneSecond, teammateOnMotion } from "./motion-page";
import { changeSettings, fakeSays } from "./provider";

// The cycles of a machine with several, such as its normal one and one for bad parts: the last row of the timeline, and the
// pages that show one of them.

const line = freshLine("cycles");
test.beforeAll(makeConveyor);
test.beforeEach(async () => {
  await fakeSays("ok");
  await changeSettings({ provider: { kind: "claude-code" } });
});
test.afterEach(async ({ page, baseURL }) => {
  // A run a failed test left going would go on beside the next test.
  await stopLeftRun(page, baseURL!, line.workspace.id).catch(() => undefined);
  await changeSettings({ provider: null });
});

const motionFile = () => modulePaths(line.workspace.path, "infeed").motion;
const saved = async (): Promise<SavedMotion> => JSON.parse(await readFile(motionFile(), "utf8"));
const savedCycles = async () => cyclesOf(await saved());

/** The stopper's cycle of 0.5 s, as you accepted it from Kinora. */
const accepted = async () => mergeProposal(null, "p001", Proposal.parse(await proposal()));
/** The same machine with a cycle for each of `cycles`: its name and how many seconds the stopper takes, or none for one with no steps. */
async function withCycles(cycles: [string, number | undefined][]): Promise<CyclesFile> {
  const { belts, groups, stations, steps } = await accepted();
  const taking = (time: number): MotionStep[] => steps.map((step) => ({ ...step, time }));
  return { format: 2, belts, groups, stations, cycles: cycles.map(([name, time], at) => ({ id: `c${at + 1}`, name, steps: time === undefined ? [] : taking(time) })) };
}

/** Opens the Motion page of the conveyor with `motion`, and gives its timeline. */
async function openWith(page: Page, motion: MotionFile | CyclesFile) {
  test.setTimeout(60_000);
  await openAndBuild(page, line.workspace.id);
  await choose(page, conveyor);
  await expect(ready(page)).toBeVisible({ timeout: 60_000 });
  await writeFile(motionFile(), JSON.stringify(motion));
  await page.goto(motionPage(line.workspace.id));
  await viewReady(preview(page));
  return page.getByRole("region", { name: "Timeline" });
}
const cycleTime = (dock: Locator) => dock.getByLabel("Cycle time");
const tabs = (dock: Locator) => dock.getByRole("tablist", { name: "Cycles" }).getByRole("tab");
async function deleteCleaning(page: Page, dock: Locator) {
  await tabs(dock).filter({ hasText: "Cleaning" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete…" }).click();
  await page.getByRole("dialog", { name: "Delete Cleaning?" }).getByRole("button", { name: "Delete cycle" }).click();
}
/** The names all fit, so the row has nothing to scroll, also after the tabs slid to their places. */
async function nothingToScroll(dock: Locator) {
  await expect(tabs(dock).last()).toHaveCSS("transform", "none");
  await expect(dock.locator(".cycle-strip [data-has-overflow-x]")).toHaveCount(0);
}
const newCycle = (page: Page, how: string) => page.getByRole("menu", { name: "New cycle" }).getByRole("menuitem", { name: how });

test("a copy of the cycle starts the row of cycles: a change of it leaves the first one alone, and Undo opens the cycle it changes, back to one cycle", { tag: ["@motion"] }, async ({ page }) => {
  const one = await accepted();
  const dock = await openWith(page, one);
  // One cycle has no row: the second starts in the card of the cycle time.
  await expect(tabs(dock)).toHaveCount(0);
  await cycleTime(dock).click();
  await page.getByRole("dialog", { name: "Target cycle time" }).getByRole("button", { name: "New cycle" }).click();
  await newCycle(page, "Copy of this cycle").click();
  const name = dock.getByRole("textbox", { name: "New name of Cycle 2" });
  await expect(name).toBeFocused();
  await name.fill("Reject");
  await name.press("Enter");
  await expect(tabs(dock)).toHaveText(["Cycle 10.5 s", "Reject0.5 s"]);
  await expect(tabs(dock).nth(1)).toHaveAttribute("aria-selected", "true");

  await stopperTakesOneSecond(page);
  await expect(tabs(dock)).toHaveText(["Cycle 10.5 s", "Reject1 s"]);
  await expect.poll(async () => (await savedCycles()).map(({ name, steps }) => [name, steps[0]?.time])).toEqual([["Cycle 1", 0.5], ["Reject", 1]]);
  expect((await savedCycles())[0]!.steps).toEqual(one.steps);

  // The other cycle, then Undo: you see what it takes back.
  await tabs(dock).first().click();
  await expect(cycleTime(dock)).toContainText("Cycle 0.5 s");
  const undo = page.getByRole("button", { name: "Undo" });
  await undo.click();
  await expect(tabs(dock).nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(tabs(dock)).toHaveText(["Cycle 10.5 s", "Reject0.5 s"]);
  await expect(async () => {
    if ((await tabs(dock).count()) > 0) await undo.click();
    await expect(tabs(dock)).toHaveCount(0, { timeout: 500 });
  }).toPass();
  await expect.poll(async () => (await saved()).format).toBe(1);
  expect((await savedCycles())[0]!.steps).toEqual(one.steps);
  await expect(cycleTime(dock)).toContainText("Cycle 0.5 s");
});

test("you drag a cycle to the front, set another as main and delete one, and a teammate who only watches sees it and opens the cycle they like", { tag: ["@motion", "@teamwork"] }, async ({ page, browser }) => {
  const dock = await openWith(page, await withCycles([["Normal", 0.5], ["Reject", 1], ["Cleaning", 2]]));
  await expect(tabs(dock)).toHaveText(["Normal0.5 s", "Reject1 s", "Cleaning2 s"]);
  const names = async () => (await savedCycles()).map(({ name }) => name);

  const [first, last] = [(await tabs(dock).first().boundingBox())!, (await tabs(dock).last().boundingBox())!];
  await page.mouse.move(last.x + 12, last.y + last.height / 2);
  await page.mouse.down();
  await page.mouse.move(last.x - 30, last.y + last.height / 2, { steps: 5 });
  await page.mouse.move(first.x + 2, last.y + last.height / 2, { steps: 15 });
  await page.mouse.up();
  await expect.poll(names).toEqual(["Cleaning", "Normal", "Reject"]);
  // A drag opens nothing, and the keys work on after it.
  await expect(tabs(dock).filter({ hasText: "Normal" })).toHaveAttribute("aria-selected", "true");
  for (const name of ["Reject", "Normal"]) {
    await tabs(dock).filter({ hasText: name }).press("Enter");
    await expect(tabs(dock).filter({ hasText: name })).toHaveAttribute("aria-selected", "true");
  }

  await tabs(dock).filter({ hasText: "Normal" }).dblclick();
  await dock.getByRole("textbox", { name: "New name of Normal" }).press("Escape");
  await expect(tabs(dock)).toHaveCount(3);
  await nothingToScroll(dock);

  await tabs(dock).filter({ hasText: "Reject" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Set as main" }).click();
  await expect.poll(names).toEqual(["Reject", "Cleaning", "Normal"]);

  const teammate = await teammateOnMotion(browser, line.workspace);
  const theirs = teammate.getByRole("region", { name: "Timeline" });
  await expect(tabs(theirs)).toHaveText(["Reject1 s", "Cleaning2 s", "Normal0.5 s"], { timeout: 30_000 });
  await expect(theirs.getByRole("button", { name: "New cycle" })).toHaveCount(0);
  await tabs(theirs).filter({ hasText: "Normal" }).click();
  await expect(cycleTime(theirs)).toContainText("Cycle 0.5 s");

  await deleteCleaning(page, dock);
  await expect.poll(names).toEqual(["Reject", "Normal"]);
  await nothingToScroll(dock);
  await expect(tabs(theirs)).toHaveText(["Reject1 s", "Normal0.5 s"], { timeout: 10_000 });
  await expect(tabs(theirs).last()).toHaveAttribute("aria-selected", "true");
});

test("Undo brings a deleted cycle back to its place with its tour, also after the page was read again", { tag: ["@motion"] }, async ({ page }) => {
  const film = { id: "film", cycle: "c2", name: "Cleaning film" };
  const look = modulePaths(line.workspace.path, "infeed").look;
  const tours = async () => LookFile.parse(JSON.parse(await readFile(look, "utf8"))).tours;
  const dock = await openWith(page, await withCycles([["Normal", 0.5], ["Cleaning", 2], ["Reject", 1]]));
  await writeFile(look, JSON.stringify({ format: 2, tours: [film] }));
  await page.reload();
  await expect(tabs(dock)).toHaveCount(3, { timeout: 30_000 });
  await deleteCleaning(page, dock);
  await expect.poll(tours).toBeUndefined();

  // The page is read again, as after Back: it knows that tour no more. Undo still brings the cycle back with it, to its place.
  const readAgain = page.waitForResponse((response) => response.url().includes("_rsc="));
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await (await readAgain).finished();
  // So does a look at another page of the module.
  await page.getByRole("link", { name: "Look", exact: true }).click();
  await expect(page).toHaveURL(/view=look/);
  await page.getByRole("link", { name: "Motion", exact: true }).click();
  await expect(dock).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await savedCycles()).map(({ name }) => name)).toEqual(["Normal", "Cleaning", "Reject"]);
  await expect.poll(tours).toEqual([film]);
  await expect(dock.getByRole("button", { name: /: Cleaning film$/ })).toBeVisible();
});

test("the keys open a cycle and its menu, and move no cycle but through the menu", { tag: ["@motion"] }, async ({ page }) => {
  const dock = await openWith(page, await withCycles([["Normal", 0.5], ["Reject", 1], ["Cleaning", 2]]));
  const names = async () => (await savedCycles()).map(({ name }) => name);
  const [normal, reject] = [tabs(dock).filter({ hasText: "Normal" }), tabs(dock).filter({ hasText: "Reject" })];
  await expect(normal).toHaveAttribute("aria-haspopup", "menu");
  await expect(reject).not.toHaveAttribute("aria-haspopup");
  await normal.focus();
  await page.keyboard.press("ArrowRight");
  await expect(reject).toBeFocused();
  await page.keyboard.press("Space");
  await expect(reject).toHaveAttribute("aria-selected", "true");
  // Space picks nothing up: the arrow only goes on.
  await page.keyboard.press("ArrowRight");
  await expect(tabs(dock)).toHaveText(["Normal0.5 s", "Reject1 s", "Cleaning2 s"]);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: "Menu of Reject" });
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(reject).toBeFocused();
  await page.keyboard.press("Enter");
  await menu.getByRole("menuitem", { name: "Move right" }).press("Enter");
  await expect.poll(names).toEqual(["Normal", "Cleaning", "Reject"]);
});

test("a step you chose for a message leaves the chat as you open another cycle, whose steps have the same ids", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const dock = await openWith(page, await withCycles([["Normal", 0.5], ["Reject", 1]]));
  await stepBars(dock).first().click();
  await page.getByRole("region", { name: /^Step: Stopper/ }).getByRole("button", { name: "Chat with Kinora" }).click();
  const chips = bar(page).getByRole("list", { name: "Chosen for the message" });
  await expect(chips).toHaveText(/^Stopper 1/);
  await hintBox(page).fill("Make it faster.");
  await tabs(dock).filter({ hasText: "Reject" }).click();
  await expect(tabs(dock).filter({ hasText: "Reject" })).toHaveAttribute("aria-selected", "true");
  // The bar opens again with your words, and without the step.
  await hintBox(page).click();
  await expect(hintBox(page)).toHaveValue("Make it faster.");
  await expect(hintBox(page)).toBeFocused();
  await expect(chips).toHaveCount(0);
});

test("a message about a step of the open cycle and a part is kept when a phone is turned, and opening another cycle takes only the step out", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const dock = await openWith(page, await withCycles([["Normal", 0.5], ["Reject", 1]]));
  const open = (name: string) => tabs(dock).filter({ hasText: name });
  await open("Reject").click();
  await expect(open("Reject")).toHaveAttribute("aria-selected", "true");
  await stepBars(dock).first().click();
  await page.getByRole("region", { name: /^Step: Stopper/ }).getByRole("button", { name: "Chat with Kinora" }).click();
  await page.getByRole("region", { name: "Parts tree" }).getByRole("listitem").nth(1).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Add to chat" }).click();
  const chips = page.getByRole("list", { name: "Chosen for the message" }).getByRole("listitem");
  await expect(chips).toHaveCount(2);
  await hintBox(page).fill("Make it faster.");

  // Upright the chat is a drawer, and across it is a panel again.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(hintBox(page)).toHaveValue("Make it faster.");
  await expect(chips).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Chat" })).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(open("Reject")).toHaveAttribute("aria-selected", "true");
  await hintBox(page).click();
  await expect(hintBox(page)).toHaveValue("Make it faster.");
  await expect(chips).toHaveCount(2);

  await open("Normal").click();
  await expect(open("Normal")).toHaveAttribute("aria-selected", "true");
  await hintBox(page).click();
  await expect(hintBox(page)).toHaveValue("Make it faster.");
  await expect(chips).toHaveText([/Frame/]);
});

test.describe("on a phone", () => {
  test.use({ hasTouch: true, isMobile: true });

  test("a swipe scrolls the cycles and moves none, and a finger has 32 pixels to touch", { tag: ["@motion"] }, async ({ page, context }) => {
    const all = ["Normal", "Reject", "Cleaning", "Empty run", "Service", "Changeover", "Night"];
    await openWith(page, await withCycles(all.map((name) => [name, 1])));
    await page.setViewportSize({ width: 390, height: 844 });
    const row = page.getByRole("tablist", { name: "Cycles" });
    const cycle = (name: string) => row.getByRole("tab").filter({ hasText: name });
    const { x, y } = (await cycle("Cleaning").boundingBox())!;
    const touch = await context.newCDPSession(page);
    const finger = (type: "touchStart" | "touchMove" | "touchEnd", at?: number) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: at === undefined ? [] : [{ x: at, y: y + 16 }] });
    await finger("touchStart", x + 10);
    for (let step = 1; step <= 15; step++) await finger("touchMove", x + 10 - step * 9);
    await finger("touchEnd");
    await expect.poll(async () => (await cycle("Cleaning").boundingBox())!.x).toBeLessThan(x - 60);
    await expect(row.getByRole("tab")).toHaveText(all.map((name) => `${name}1 s`));

    await expect(cycle("Cleaning")).toHaveCSS("height", "32px");
    // A tap opens one, and its arrow the menu with the way to move it.
    await cycle("Empty run").tap();
    await expect(cycle("Empty run")).toHaveAttribute("aria-selected", "true");
    const arrow = (await cycle("Empty run").locator("[data-more]").boundingBox())!;
    expect(arrow.width).toBeGreaterThanOrEqual(32);
    // The row still slides as a cycle opens: this waits until the arrow stands.
    await cycle("Empty run").locator("[data-more]").tap();
    await page.getByRole("menuitem", { name: "Move left" }).tap();
    await expect.poll(async () => (await savedCycles()).map(({ name }) => name)).toEqual(["Normal", "Reject", "Empty run", "Cleaning", "Service", "Changeover", "Night"]);
  });
});

test("Ask Kinora in the menu of a new cycle makes an empty one and begins your message, and what Kinora finds goes into that cycle alone", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const one = await accepted();
  const dock = await openWith(page, one);
  const found = await proposal();
  await script([{ call: "submit_proposal", args: { proposal: { ...found, cycle: found.cycle.map((step) => ({ ...step, time: 1.5 })) } } }]);
  await cycleTime(dock).click();
  await page.getByRole("dialog", { name: "Target cycle time" }).getByRole("button", { name: "New cycle" }).click();
  await newCycle(page, "Ask Kinora").click();
  await expect(tabs(dock).nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(hintBox(page)).toHaveValue(/^Make the steps of this cycle/);
  await hintBox(page).press("End");
  await page.keyboard.type("a bad pallet goes out.");
  await sendButton(page).click();
  await runDone(card(page));
  await dock.getByRole("button", { name: "Accept all" }).click({ timeout: 30_000 });
  await expect(tabs(dock)).toHaveText(["Cycle 10.5 s", "Cycle 21.5 s"]);
  await expect.poll(async () => (await savedCycles())[1]?.steps.length).toBe(1);
  const [first] = await savedCycles();
  expect([first!.steps, first!.fromProposal]).toEqual([one.steps, "p001"]);
});

test("the Overview plays the cycle you choose and opens Motion with it, a video starts with the open one and an HTML file with all, and a module says how many cycles it has", { tag: ["@motion", "@home", "@sharing"] }, async ({ page }) => {
  await openWith(page, await withCycles([["Normal", 0.5], ["Reject", 1]]));
  await page.goto(`/workspaces/${line.workspace.id}/modules/infeed`);
  const cycles = page.getByRole("group", { name: "Cycles" });
  await expect(cycles.getByRole("button")).toHaveText(["Normal0.5 s", "Reject1.0 s"], { timeout: 30_000 });
  await cycles.getByRole("button", { name: /^Reject/ }).click();
  await expect(cycles.getByRole("button", { name: /^Reject/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("main").getByRole("link", { name: "Motion", exact: true }).click();
  await expect(cycleTime(page.getByRole("region", { name: "Timeline" }))).toContainText("Cycle 1 s", { timeout: 30_000 });

  await viewReady(preview(page));
  await page.getByRole("button", { name: "Share" }).click();
  const share = page.getByRole("dialog", { name: "Share" });
  await expect(share.getByRole("button", { name: "Cycle: All 2 cycles" })).toBeVisible({ timeout: 20_000 });
  await share.getByRole("radio", { name: "Video", exact: true }).click();
  await expect(share.getByRole("button", { name: "Cycle: Reject" })).toBeVisible();
  await page.goto(`/workspaces/${line.workspace.id}`);
  await expect(page.getByRole("article").filter({ hasText: "Infeed" })).toContainText("2 cycles");
});
