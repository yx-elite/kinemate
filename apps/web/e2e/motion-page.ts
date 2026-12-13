import { execFileSync, spawnSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { testMachines } from "../playwright.config";
import { choose, openAndBuild, preview, ready } from "./helpers";

// The Motion page as the browser tests see it: the chat with Kinora, the timeline and the step card.
// Shared by the stand-in tests (motion.spec.ts) and the real tries (kinora-real.spec.ts).

/** A test machine built from code: "conveyor", or "cell", the pick-and-place cell that is no conveyor. */
type Machine = "conveyor" | "cell";

/** A test machine's STEP file and its truth file. */
export const machineFiles = (machine: Machine) => ({ step: path.join(testMachines, `test-${machine}.step`), truth: path.join(testMachines, `test-${machine}.truth.json`) });

export const { step: conveyor, truth: conveyorTruth } = machineFiles("conveyor");

/** Builds a test machine and its truth file from code, so no customer file is needed. */
export const makeMachine = (machine: Machine) => execFileSync("uv", ["run", "kinemate-make-test-machine", machine, "--out", testMachines], { cwd: path.resolve("..", ".."), stdio: "inherit" });
export const makeConveyor = () => makeMachine("conveyor");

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

export const card = (page: Page) => page.getByRole("region", { name: "Chat", exact: true });
/** The bar where you ask Kinora: on the dock at the bottom of the stage while the chat is shut, then in the chat. */
export const bar = (place: Page | Locator) => place.getByRole("form", { name: "Ask Kinora" });
export const hintBox = (place: Page | Locator) => place.getByRole("textbox", { name: "Message Kinora" });
export const sendButton = (place: Page | Locator) => place.getByRole("button", { name: "Send" });
/** The quick button in the welcome, which asks Kinora to find what moves. */
export const findButton = (place: Page | Locator) => place.getByRole("button", { name: "Find what moves" });
/** What the chat card says before a chat starts. */
export const welcome = (place: Locator) => place.getByRole("region", { name: "Meet Kinora" });
/** The line under the chat: what it cost so far, or how the run ended. */
export const footer = (place: Locator) => place.getByRole("status");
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
  await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  await expect(page.getByRole("navigation", { name: "Module pages" }).getByRole("link", { name: "Motion" })).toHaveAttribute("aria-current", "page");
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
