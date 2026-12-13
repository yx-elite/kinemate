import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { realClaude, testWorkspaces } from "../playwright.config";
import { closeWindows, makeLine } from "./helpers";
import { bar, card, findButton, footer, hintBox, machineFiles, makeMachine, newestChat, openMotion, scoreProposal, welcome } from "./motion-page";
import { changeSettings } from "./provider";

// Kinora on a machine that is no conveyor: the test cell, a pick-and-place cell with an index table,
// a gantry with a lift and a gripper, a swing clamp, a pusher and a lift that carries a belt. A real
// run, so it costs money: KINEMATE_E2E_REAL_CLAUDE=1 pnpm e2e:local.

const cell = machineFiles("cell");
const line = { parent: path.join(testWorkspaces, "kinora-cell"), workspace: { id: "", path: "" } };

test.beforeAll(() => {
  makeMachine("cell");
});

test.beforeEach(async ({ baseURL }) => {
  line.workspace = await makeLine(baseURL!, line.parent);
  await changeSettings({ provider: { kind: "claude-code" } });
});

test.afterEach(async ({ browser }) => {
  await closeWindows(browser);
  await rm(line.parent, { recursive: true, force: true });
  await changeSettings({ provider: null });
});

test("@local your real Claude Code finds what moves on the test cell, a machine that is no conveyor", async ({ page, baseURL }) => {
  test.skip(!realClaude, "Set KINEMATE_E2E_REAL_CLAUDE=1 to pay for a real run");
  await openMotion(page, line.workspace.id, cell.step);
  test.setTimeout(20 * 60_000);
  const motion = card(page);
  await hintBox(page).click();
  await bar(page).getByRole("button", { name: "Open the chat" }).click();
  await findButton(welcome(motion)).click();
  const stop = motion.getByRole("button", { name: "Stop", exact: true });
  await expect(stop).toBeVisible();
  // Each question gets "use your best guess": the part list must be enough.
  const skip = motion.getByRole("button", { name: "Skip, use your best guess" });
  while (await stop.isVisible()) {
    if (await skip.count()) await skip.first().click();
    await page.waitForTimeout(1_000);
  }
  await expect(footer(motion)).toContainText("Done");

  const [saved] = await (await fetch(`${baseURL}/api/workspaces/${line.workspace.id}/modules/infeed/proposals`)).json();
  const folder = path.resolve("..", "..", ".cache", "real-runs", `cell-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  await mkdir(folder, { recursive: true });
  const scored = await scoreProposal(folder, saved.proposal, cell.truth);
  // The whole run's cost, from the chat: the proposal only knows the cost up to its hand-in.
  const { chats } = await newestChat(baseURL!, line.workspace.id);
  console.log(`${saved.run.model}: ${saved.run.seconds.toFixed(0)} s, US $${chats[0].ended.usd.toFixed(2)}, ${saved.questions.length} questions\n${scored.words}Kept in ${folder}`);
  expect(scored.right, "not every point is right").toBe(true);
});
