import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";
import { fakeClaudeScript } from "../playwright.config";
import { choose, modelUrl, onSecondComputer, openAndBuild, preview, ready, viewReady } from "./helpers";
import { conveyor, conveyorTruth } from "./machines";

// The Motion page as the browser tests see it: the chat with Kinora, the timeline and the step card.
// Shared by the stand-in tests (motion.spec.ts) and the real tries (kinora-real.spec.ts).

/**
 * Scores a proposal against a truth file, the conveyor's unless another is given (`kinemate-score`),
 * keeps it and its score in `folder`, and says whether every point is right, with the score's words.
 */
export async function scoreProposal(folder: string, proposal: unknown, truth = conveyorTruth): Promise<{ right: boolean; words: string }> {
  await writeFile(path.join(folder, "proposal.json"), JSON.stringify(proposal, null, 2));
  const scored = spawnSync("uv", ["run", "kinemate-score", path.join(folder, "proposal.json"), truth], { cwd: path.resolve("..", ".."), encoding: "utf8" });
  await writeFile(path.join(folder, "score.txt"), scored.stdout);
  return { right: scored.status === 0, words: scored.stdout };
}

/** One step the stand-in plays: see packages/ai/test/fake-claude-run.mjs. */
export type Step = { say: string } | { call: string; args?: object } | { permission: string } | { hang: true } | { writes: string; pieces: number; every: number } | { together: Step[] };

/** What the stand-in plays in the next run. "budget" ends it at the spending limit. */
export const script = (steps: Step[], end: "success" | "budget" = "success") => writeFile(fakeClaudeScript, JSON.stringify({ steps, end }));

/** The paths of a moving group of the conveyor, from its answer key, as the parts tree names them. */
export async function truthGroup(group: "stop1" | "pulleyTop" | "pulleyBottom" | "popup"): Promise<string[]> {
  const truth = JSON.parse(await readFile(conveyorTruth, "utf8"));
  return (truth.groups[group] as string[]).map((part) => `${truth.name}/${part}`);
}

/** A proposal with one belt, one moving group, one station and one step, of parts that exist. */
export async function proposal() {
  const [stopper, pulleys] = await Promise.all([truthGroup("stop1"), truthGroup("pulleyTop")]);
  return {
    belts: [{ id: "top", name: "Top belt", parts: pulleys, evidence: "Its pulleys turn.", sure: "medium", direction: [-1, 0, 0], surface: 900 }],
    groups: [{ id: "stop1", name: "Stopper 1", parts: stopper, evidence: "A rod in a cylinder.", sure: "high", kind: "slide", axis: [0, 1, 0], travel: 25, modelledAt: 0 }],
    stations: [{ name: "Station 1", at: [1000, 900, 0] }],
    cycle: [{ id: "lift", do: "move", group: "stop1", to: 25, start: { first: true }, time: 0.5, why: "It stops the pallet." }],
  };
}

export const card = (page: Page) => page.getByRole("region", { name: "Chat", exact: true });
/** The bar where you ask Kinora: on the dock at the bottom of the stage while the chat is shut, then in the chat. */
export const bar = (place: Page | Locator) => place.getByRole("form", { name: "Ask Kinora" });
export const hintBox = (place: Page | Locator) => place.getByRole("textbox", { name: "Message Kinora" });
export const sendButton = (place: Page | Locator) => place.getByRole("button", { name: "Send" });
/** The quick button in the welcome, which asks Kinora to find what moves. */
export const findButton = (place: Page | Locator) => place.getByRole("button", { name: "Detect motion" });
/** What the chat card says before a chat starts. */
export const welcome = (place: Locator) => place.getByRole("region", { name: "About Kinora" });
/** The line under the chat: what it cost so far, or how the run ended. */
export const footer = (place: Locator) => place.getByRole("status");
/** Waits until the line under the chat says that the run is done. A run first starts two programs, which takes a slow computer some seconds. */
export const runDone = (place: Locator) => expect(footer(place)).toContainText("Done", { timeout: 20_000 });
export const steps = (place: Locator) => place.getByRole("list", { name: "What Kinora did" });
/** The step bars on the timeline, without each row's "Add a step" button. */
export const stepBars = (dock: Locator) => dock.getByRole("group", { name: "Steps on the timeline" }).getByRole("button", { name: /^(?!Add a step)/ });

/**
 * Imports the conveyor, or the STEP file given, into the fresh Infeed module of `workspaceId` and waits until the real worker
 * has processed it, then opens the Motion page from the side panel. The worker starts Python and
 * builds every shape, so this gets twice the usual time.
 */
export async function openMotion(page: Page, workspaceId: string, step = conveyor) {
  test.setTimeout(60_000);
  await openAndBuild(page, workspaceId);
  await choose(page, step);
  await expect(ready(page)).toBeVisible({ timeout: 60_000 });
  await page.getByRole("complementary", { name: "Side panel" }).getByRole("link", { name: "Motion" }).click();
  await page.waitForURL(/view=motion$/);
  await viewReady(preview(page));
  await expect(page.getByRole("navigation", { name: "Module pages" }).getByRole("link", { name: "Motion" })).toHaveAttribute("aria-current", "page");
}

/** The address of the Infeed module's Motion page. */
export const motionPage = (workspaceId: string) => `${modelUrl(workspaceId)}?view=motion`;

/** Makes the stopper's step take 1 s in the window that builds. */
export async function stopperTakesOneSecond(page: Page) {
  await stepBars(page.getByRole("region", { name: "Timeline" })).last().click();
  const time = page.getByRole("region", { name: "Step: Stopper 1 to 25 mm" }).getByRole("textbox", { name: "Time", exact: true });
  await time.fill("1");
  await time.press("Enter");
}

/** Engineer B on Computer B opens the same folder `workspace`, as on a shared drive, and its Motion page: they only watch. */
export async function teammateOnMotion(browser: Browser, workspace: { id: string; path: string }) {
  const teammate = await onSecondComputer(browser, workspace);
  await teammate.goto(motionPage(workspace.id));
  return teammate;
}

/**
 * Asks Kinora to find what moves through the welcome's quick button, as a person starts, and waits
 * until the run is done. Each question gets "Let Kinora decide": the part list must be enough.
 * `watch` is called once a second while the run goes on.
 */
export async function findForReal(page: Page, watch: () => Promise<void> = async () => {}) {
  const motion = card(page);
  await hintBox(page).click();
  await bar(page).getByRole("button", { name: "Open chat" }).click();
  await findButton(welcome(motion)).click();
  await untilDone(page, watch);
}

/**
 * Waits until Kinora's run is done, and skips each question it asks: a lone question by its skip
 * button, a set of questions by skipping each one, then sending them. `watch` is called once a
 * second meanwhile.
 */
export async function untilDone(page: Page, watch: () => Promise<void> = async () => {}) {
  const motion = card(page);
  const stop = motion.getByRole("button", { name: "Stop", exact: true });
  await expect(stop).toBeVisible();
  const skipOne = motion.getByRole("button", { name: "Let Kinora decide" });
  const asks = motion.getByRole("region", { name: "Kinora asks" });
  const skipInSet = asks.getByRole("button", { name: "Skip", exact: true });
  const sendSet = asks.getByRole("button", { name: "Send answers" });
  while (await stop.isVisible()) {
    if (await skipOne.count()) await skipOne.first().click();
    else if (await skipInSet.count()) {
      if (await skipInSet.first().isEnabled()) await skipInSet.first().click();
      if ((await sendSet.count()) && (await sendSet.first().isEnabled())) await sendSet.first().click();
    }
    await watch();
    await page.waitForTimeout(1_000);
  }
  await runDone(motion);
}

/**
 * Scores the module's newest saved proposal of a real run against `truth`, keeps it in a new folder
 * under .cache/real-runs/ named after `name`, and prints the run's model, time and score.
 */
export async function scoreRealRun(helper: string, workspaceId: string, name: string, truth?: string) {
  const [saved] = await (await fetch(`${helper}/api/workspaces/${workspaceId}/modules/infeed/proposals`)).json();
  const folder = path.resolve("..", "..", ".cache", "real-runs", `${name}-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  await mkdir(folder, { recursive: true });
  const scored = await scoreProposal(folder, saved.proposal, truth);
  console.log(`${saved.run.model}: ${saved.run.seconds.toFixed(0)} s, ${saved.questions.length} questions\n${scored.words}Kept in ${folder}`);
  return { saved, folder, scored };
}

/** Stops the run of the Infeed module of `workspaceId` if it still goes on, as the page's Stop does. */
export async function stopLeftRun(page: Page, helper: string, workspaceId: string) {
  const runs = `${helper}/api/workspaces/${workspaceId}/modules/infeed/ai/runs`;
  const { run } = await (await fetch(`${runs}/current`)).json();
  if (!run || run.ended) return;
  const window = await page.evaluate(() => sessionStorage.getItem("kinemate.window"));
  await fetch(`${runs}/${run.id}`, { method: "DELETE", headers: { origin: helper, "content-type": "application/json" }, body: JSON.stringify({ window }) });
}

/** Drags `bar` to the start of the cycle, by the mouse, past where it would snap to another step. */
export async function dragToStart(page: Page, dock: Locator, bar: Locator) {
  const box = (await bar.boundingBox())!;
  const ruler = (await dock.getByRole("group", { name: "Ruler" }).boundingBox())!;
  await page.mouse.move(box.x + 6, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x - 40, box.y + box.height / 2, { steps: 4 });
  await page.mouse.move(ruler.x + 9, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
}

type ChatEvent = { type: string; text?: string };

/** The module's newest chat on this computer, as the helper keeps it, with its events. */
export async function newestChat(helper: string, workspaceId: string) {
  const chats = await (await fetch(`${helper}/api/workspaces/${workspaceId}/modules/infeed/ai/chats`)).json();
  const chat: { events: ChatEvent[] } = await (await fetch(`${helper}/api/workspaces/${workspaceId}/modules/infeed/ai/chats/${chats[0].id}`)).json();
  return { chats, chat };
}

/** What Kinora said in the newest turn of `chat`, all its words in one string. */
export const lastWords = (chat: { events: ChatEvent[] }) =>
  chat.events
    .slice(chat.events.findLastIndex((event) => event.type === "turn"))
    .filter((event) => event.type === "text")
    .map((event) => event.text)
    .join(" ");

/** Starts the showcase tour with `start`, sees it play, and ends it with Escape. */
export async function playTourOnce(page: Page, start: Locator) {
  await start.click();
  const tour = page.getByRole("region", { name: "Showcase tour" });
  await expect(tour).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tour).toBeHidden();
}
