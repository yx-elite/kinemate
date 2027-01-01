import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { fakeClaudeScript, fakeHeard, fakeRunRecord, realClaude, testHome } from "../playwright.config";
import { ask, drift, freshLine, leftToSystem, preview, ready, stillBox, stillModel, viewReady } from "./helpers";
import { conveyorTruth, makeConveyor } from "./machines";
import { bar, card, dragToStart, findButton, findForReal, footer, hintBox, lastWords, motionPage, newestChat, openMotion, playTourOnce, proposal, runDone, scoreRealRun, script, sendButton, type Step, stepBars, steps, stopLeftRun, stopperTakesOneSecond, teammateOnMotion, truthGroup, untilDone, welcome } from "./motion-page";
import { changeSettings, fakeFinishesSignIn, fakeSays, readSettings } from "./provider";

// The Motion page, with the stand-in Claude Code: it plays a script against the real tool box, so
// no test spends money. Each test writes its script before it sends.

test.beforeAll(() => {
  // Built from code with its answer key, so no customer file is needed.
  makeConveyor();
});

// A run a failed test left going would go on beside the next test. Before `freshLine`, which closes the windows after a test:
// the hooks run from the top down, and this one needs the page.
test.afterEach(({ page, baseURL }) => stopLeftRun(page, baseURL!, line.workspace.id).catch(() => undefined));
const line = freshLine("motion", { perTest: true });

test.beforeEach(async () => {
  await fakeSays("ok");
  await changeSettings({ provider: { kind: "claude-code" } });
  await rm(fakeRunRecord, { force: true });
});

test.afterEach(() => changeSettings({ provider: null, voice: undefined, askBeforeChange: undefined, models: undefined }));

const PAD = 8;
const motionUrl = () => motionPage(line.workspace.id);
const onMotion = (page: Page) => openMotion(page, line.workspace.id);
type SavedTour = { name?: string; look?: string; hides?: string[]; shots?: { title: string; hides?: string[]; step?: string; seconds?: number; move?: string; transition?: string; seeThrough?: string | string[]; camera?: { start?: { position: number[] }; follow?: string; points?: { at: number[]; looks?: string }[]; eye?: number } }[] };
/** The module's tours as look.json keeps them, the main one first, without the ids: none while there is only the one made from the motion. */
const savedTours = async (): Promise<SavedTour[]> => (JSON.parse(await readFile(path.join(line.workspace.path, "modules", "infeed", "look.json"), "utf8").catch(() => "{}")).tours ?? []).map(({ name, look, hides, shots }: SavedTour) => ({ ...(name && { name }), ...(look && { look }), ...(hides && { hides }), ...(shots && { shots }) }));
/** The main one: empty while it is made from the motion. */
const savedTour = async () => (await savedTours())[0] ?? {};

/** The first shot of that tour. */
const firstShot = async () => (await savedTour()).shots?.[0] ?? { title: "" };

/** An answer of the helper's that refuses what the page asked, and says why. */
const refused = (message: string) => ({ status: 409, json: { error: { code: "REFUSED", message } } });
/** The short notes at the edge of the window that say what went wrong. */
const toastOf = (page: Page) => page.locator("[data-sonner-toast]");

/** Asks Kinora to find what moves with `/find` and the hint, and sends, wherever the bar is. */
async function startRun(place: Page | Locator, hint: string) {
  await hintBox(place).fill(`/find ${hint}`);
  await sendButton(place).click();
}

/**
 * Starts a run in which Kinora looks at a stopper rod and goes on working. Returns the chat card, and
 * the picture of the whole machine from before.
 */
async function lookAtStopper(page: Page) {
  const [rod] = await truthGroup("stop1");
  await script([{ say: "First the stopper." }, { call: "part_info", args: { path: rod } }, { hang: true }]);
  await onMotion(page);
  const motion = card(page);
  const whole = await stillModel(page);
  await startRun(page, "");
  // Two real programs start first, the stand-in AI and its tool box: over 5 s on a slow computer.
  await expect(steps(motion)).toContainText("First the stopper.", { timeout: 20_000 });
  return { motion, whole };
}

test("Kinora looks at a stopper, the camera follows, it asks you, and the group it hands in marks its parts", { tag: ["@motion", "@chat"] }, async ({ page, baseURL }) => {
  const [rod] = await truthGroup("stop1");
  await script([
    { say: "First I look at a stopper." },
    { call: "part_info", args: { path: rod } },
    { call: "ask_engineer", args: { question: "Does the stopper rise to stop a pallet?", options: ["Yes, it rises", "No, it is fixed"] } },
    { call: "submit_proposal", args: { proposal: await proposal() } },
  ]);
  await onMotion(page);
  const motion = card(page);
  const whole = await stillModel(page);
  await startRun(page, "The stoppers rise.");

  await expect(steps(motion)).toContainText("First I look at a stopper.", { timeout: 20_000 });
  await expect(steps(motion).getByRole("button", { name: /^Looking at Stopper Rod/ })).toBeVisible();
  // The camera follows what Kinora looks at: it marks the rod and frames it.
  await expect(preview(page)).toHaveAttribute("data-marked", "1");
  await expect(async () => expect(drift(await stillModel(page), whole)).toBeGreaterThan(40)).toPass({ timeout: 15_000 });

  const asks = motion.getByRole("region", { name: "Kinora asks" });
  await expect(asks).toContainText("Does the stopper rise to stop a pallet?");
  await expect(motion.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  await asks.getByRole("button", { name: "Yes, it rises" }).click();
  await expect(asks).toContainText("You: Yes, it rises");

  for (const section of ["Belts", "Moving groups", "Stations", "Draft cycle"]) await expect(motion.getByRole("region", { name: section })).toBeVisible();
  await runDone(motion);
  await expect(motion.getByRole("button", { name: "Stop", exact: true })).toHaveCount(0);

  // The group's row marks its two parts.
  const group = motion.getByRole("region", { name: "Moving groups" }).getByRole("button", { name: /^Stopper 1/ });
  await group.click();
  await expect(group).toHaveAttribute("aria-pressed", "true");
  await expect(preview(page)).toHaveAttribute("data-marked", "2");

  // Saved into the module for everyone, with your answer.
  const saved = await (await fetch(`${baseURL}/api/workspaces/${line.workspace.id}/modules/infeed/proposals`)).json();
  expect(saved).toMatchObject([{ hint: "The stoppers rise.", questions: [{ question: "Does the stopper rise to stop a pallet?", answer: "Yes, it rises" }] }]);
});

test("the bar waits small on the dock, opens wide over the tools while you use it, flows into the chat when you send, and what you say is written into it", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  // A speech service is set up, so the microphone works. The speech stand-in writes down every recording, so nothing is sent to it.
  await changeSettings({ voice: { model: "compatible", service: { baseUrl: "https://speech.example/v1", model: "stand-in" } } });
  await script([{ say: "I heard you." }, { call: "part_info", args: { path: (await truthGroup("stop1"))[0] } }, { say: "The stopper rod slides up to stop a pallet." }, { call: "submit_proposal", args: { proposal: await proposal() } }]);
  await onMotion(page);
  await page.getByRole("navigation", { name: "Module pages" }).getByRole("link", { name: "Model" }).click();
  const parts = page.getByRole("region", { name: "Parts tree" });
  const motion = card(page);
  const tools = page.getByRole("button", { name: "Fit to screen" });
  await expect(parts).toBeVisible();
  await expect(tools).toBeVisible();
  await expect(motion).toBeHidden();
  const small = (await bar(page).boundingBox())!;

  // Clicking the bar opens it wide, and the tools it then covers step aside until you leave it. The parts stay.
  await hintBox(page).click();
  await expect(async () => expect((await bar(page).boundingBox())!.height).toBeGreaterThan(small.height + 40)).toPass();
  expect((await bar(page).boundingBox())!.width).toBeGreaterThan(small.width);
  await expect(tools).toBeHidden();
  await expect(parts).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tools).toBeVisible();
  await expect(async () => expect((await bar(page).boundingBox())!.height).toBe(small.height)).toPass();

  // The microphone records Chromium's pretend microphone, and the helper writes down what it heard
  // while it hears it: the stand-in hears one more word for each piece of sound.
  await bar(page).getByRole("button", { name: "Speak" }).click();
  const recording = page.getByRole("group", { name: "Recording" });
  await expect(recording).toBeVisible();
  await expect(hintBox(page)).toHaveValue(/^The two belts/);
  await expect(hintBox(page)).not.toHaveValue(fakeHeard);
  await recording.getByRole("button", { name: "Use recording" }).click();
  await expect(recording).toBeHidden();
  await expect(hintBox(page)).toHaveValue(fakeHeard);

  await sendButton(page).click();
  await expect(hintBox(motion)).toBeVisible();
  await expect(bar(page)).toHaveCount(1);
  await expect(motion).toContainText("The two belts run right to left on top");
  await expect(steps(motion)).toContainText("I heard you.");
  await runDone(motion);
  await expect(motion.getByRole("button", { name: "New chat" })).toBeVisible();
  // The chat has its own side, so the parts stay. Closed, the bar flows back to the foot of the free part.
  await expect(parts).toBeVisible();
  await motion.getByRole("button", { name: "Close chat" }).click();
  await expect(motion).toBeHidden();
  await expect(hintBox(page)).toBeVisible();
});

test("words you spoke stay when a recording ends badly, and a recording nothing was written down of is sent again with Try again", { tag: ["@chat"] }, async ({ page, baseURL }) => {
  await changeSettings({ voice: { model: "compatible", service: { baseUrl: "https://speech.example/v1", model: "stand-in" } } });
  await onMotion(page);
  const box = hintBox(page);
  const speak = bar(page).getByRole("button", { name: "Speak" });
  const recording = page.getByRole("group", { name: "Recording" });
  // Next.js keeps an empty alert of its own on every page.
  const problem = page.getByRole("alert").filter({ hasText: /\w/ });

  // Another window starts a recording, so the helper lets go of this one.
  await box.fill("Listen:");
  await speak.click();
  await expect(box).toHaveValue(/^Listen: The two belts/);
  await ask(baseURL!, "speech/live", { names: [] });
  await expect(recording).toBeHidden();
  await expect(problem).toContainText("This recording has ended.");
  await expect(box).toHaveValue(/^Listen: The two belts/);
  await expect(box).toBeEditable();
  await expect(page.getByRole("button", { name: "Try again" })).toBeHidden();

  // A cloud service shows no words while you speak, and the internet is gone just as you press the check.
  await box.fill("");
  await page.route("**/api/speech/live/*", (route) => route.fulfill({ json: { committed: "", tentative: "" } }));
  await page.route("**/api/speech/live/*/end", (route) => route.fulfill({ status: 409, json: { error: { code: "SPEECH", message: "Kinemate can't reach speech.example." } } }), { times: 1 });
  await speak.click();
  await recording.getByRole("button", { name: "Use recording" }).click();
  await expect(problem).toContainText("Kinemate can't reach speech.example.");
  await expect(box).toHaveValue("");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(box).toHaveValue(fakeHeard);
  await expect(problem).toBeHidden();
});

test("you choose the model, effort and tool use of the next run from your Claude Code's own models, the run gets them, and settings.json remembers the model", { tag: ["@motion", "@chat", "@settings"] }, async ({ page }) => {
  await script([{ say: "A quick look." }]);
  await onMotion(page);
  await hintBox(page).click();
  const choice = bar(page).getByRole("button", { name: /^Model and effort/ });
  await expect(choice).toHaveAccessibleName("Model and effort: Opus 5.5, High");
  await choice.click();
  // The models the stand-in's menu lists, Fable too, and no "Default" twice. A search finds one.
  const models = page.getByRole("radiogroup", { name: "Model" }).getByRole("radio");
  await expect(models).toHaveText([/^Opus 5\.5/, /^Fable 5\.2/, /^Sonnet 5\.5/, /^Haiku 5\.5/]);
  const search = page.getByRole("searchbox", { name: "Search models" });
  await search.fill("son");
  await expect(models).toHaveText([/^Sonnet 5\.5/]);
  await search.fill("");
  // The effort slides along the efforts the model takes.
  const effort = page.getByRole("slider", { name: "Effort" });
  await effort.focus();
  await page.keyboard.press("End");
  await expect(effort).toHaveAttribute("aria-valuetext", "Max");
  await models.filter({ hasText: "Haiku 5.5" }).click();
  // Haiku takes no Max, so the effort steps down to the highest it takes.
  await expect(choice).toHaveAccessibleName("Model and effort: Haiku 5.5, High");
  await expect(models.filter({ hasText: "Haiku 5.5" })).toBeChecked();
  await models.filter({ hasText: "Sonnet 5.5" }).click();
  await effort.focus();
  await page.keyboard.press("Home");
  await expect(effort).toHaveAttribute("aria-valuetext", "Low");
  await page.keyboard.press("Escape");
  await expect(choice).toHaveAccessibleName("Model and effort: Sonnet 5.5, Low");

  const asking = bar(page).getByRole("button", { name: /^Tool use/ });
  await expect(asking).toHaveAccessibleName("Tool use: Auto");
  await asking.click();
  await page.getByRole("menuitemradio", { name: /^Ask first/ }).click();
  await expect(asking).toHaveAccessibleName("Tool use: Ask first");

  const sent = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith("/ai/runs"));
  await startRun(page, "");
  expect((await sent).postDataJSON()).toMatchObject({ model: "claude-sonnet-5-5", effort: "low", ask: true });
  await runDone(card(page));

  // The model is saved for the AI you use, where Settings › AI shows it too.
  expect((await readSettings()).models).toEqual({ "claude-code": "claude-sonnet-5-5" });

  // After a reload the chat is shut, and the bar waits on the dock with the same choices.
  await page.reload();
  await hintBox(page).click();
  await expect(choice).toHaveAccessibleName("Model and effort: Sonnet 5.5, Low");
  await expect(asking).toHaveAccessibleName("Tool use: Ask first");
});

test("the model menu of an AI Kinemate knows no models of says it is asking until its list comes, and with none says it picks its own", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  // No Codex or Gemini CLI is installed here, so their model lists are stood in: Codex's comes slowly, Gemini CLI has none.
  let answer!: () => void;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/ai/models?kind=codex", async (route) => {
    await held;
    await route.fulfill({ json: [{ id: "gpt-6.2-sol", name: "GPT-6.2 Sol", about: "", efforts: ["low", "high"] }] });
  });
  await page.route("**/api/ai/models?kind=gemini-cli", (route) => route.fulfill({ json: [] }));
  await changeSettings({ provider: { kind: "codex" } });
  await onMotion(page);
  await hintBox(page).click();
  await bar(page).getByRole("button", { name: /^Model and effort/ }).click();
  const menu = page.getByRole("dialog", { name: "Model and effort" });
  await expect(menu).toContainText("Asking Codex for its models…");
  await expect(menu).not.toContainText("Uses its own default model.");
  await expect(menu.getByRole("searchbox", { name: "Search models" })).toHaveCount(0);
  answer();
  await expect(menu.getByRole("radiogroup", { name: "Model" }).getByRole("radio")).toHaveText([/^GPT-6\.2 Sol/]);
  await expect(menu.getByRole("searchbox", { name: "Search models" })).toBeVisible();
  await expect(menu).not.toContainText("Asking Codex");

  await changeSettings({ provider: { kind: "gemini-cli" } });
  await page.reload();
  await hintBox(page).click();
  await bar(page).getByRole("button", { name: /^Model and effort/ }).click();
  await expect(menu).toContainText("Uses its own default model.");
  await expect(menu.getByRole("searchbox", { name: "Search models" })).toHaveCount(0);
});

test("a hint you ask three times this week is offered as a skill: Not now puts it off, Yes keeps it, and / writes it in", { tag: ["@motion", "@chat"] }, async ({ page, baseURL }) => {
  // Six short runs, each a real start of the stand-in.
  test.setTimeout(90_000);
  await script([{ say: "A quick look." }]);
  await onMotion(page);
  const motion = card(page);
  const note = page.getByRole("region", { name: "Skill" });
  // Skills count chats that start by finding what moves, so each ask starts a new chat in the card.
  const ask = async (hint: string) => {
    if (!(await motion.isVisible())) {
      await hintBox(page).click();
      await bar(page).getByRole("button", { name: "Open chat" }).click();
      await expect(motion.getByRole("button", { name: "Past chats" })).toBeVisible();
    }
    const fresh = motion.getByRole("button", { name: "New chat" });
    if (await fresh.isVisible()) await fresh.click();
    await startRun(motion, hint);
    await runDone(motion);
  };
  try {
    await ask("Only the stoppers move.");
    await ask("Only the stoppers move.");
    await expect(note).toBeHidden();
    await ask("only the STOPPERS move");
    await expect(note).toContainText("Save as skill?");
    await expect(note).toContainText("You asked this 3 times this week: “only the STOPPERS move”");
    await note.getByRole("button", { name: "Not now" }).click();
    await expect(note).toBeHidden();
    await page.reload();
    await expect(hintBox(page)).toBeVisible();
    await expect(note).toBeHidden();

    await ask("The belts run right to left.");
    for (let time = 0; time < 2; time++) await ask("The belts run right to left.");
    // A skill that can't be saved says why, and the note asks again.
    await page.route("**/api/skills", (route) => route.fulfill(refused("The disk is full.")), { times: 1 });
    await note.getByRole("button", { name: "Yes" }).click();
    await expect(toastOf(page)).toContainText("The disk is full.");
    await note.getByRole("button", { name: "Yes" }).click();
    await expect(note).toContainText("/belts-run-right");
    await expect(note).toContainText("Saved. Type / to use it.");

    // Type / and the skill shows above the bar: Enter writes it in, to find what moves with its hint.
    await hintBox(motion).fill("/bel");
    const list = page.getByRole("listbox", { name: "Commands" });
    await expect(list.getByRole("option")).toHaveText([/\/belts-run-right/]);
    await page.keyboard.press("Enter");
    await expect(list).toBeHidden();
    await expect(hintBox(motion)).toHaveValue("/find The belts run right to left.");
    // A / alone lists the built-in commands first, /find leading, then the skills.
    await hintBox(motion).fill("/");
    await expect(list.getByRole("option")).toHaveText([/^\/find/, /^\/real/, /^\/check/, /^\/fill/, /^\/views/, /^\/tour/, /\/belts-run-right/]);
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
  } finally {
    await fetch(`${baseURL}/api/skills`, { method: "DELETE", headers: { origin: baseURL!, "content-type": "application/json" }, body: JSON.stringify({ name: "belts-run-right" }) });
  }
});

test("Detect motion starts a chat, a follow-up resumes its Claude Code session, an edit rewinds it to that message, and a reload keeps it", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await script([{ say: "First I look at the stopper." }, { call: "submit_proposal", args: { proposal: await proposal() } }]);
  await onMotion(page);
  const motion = card(page);
  await hintBox(page).click();
  await bar(page).getByRole("button", { name: "Open chat" }).click();
  // Nothing to send yet, so only the welcome's button starts.
  await expect(sendButton(motion)).toBeDisabled();
  await findButton(welcome(motion)).click();
  await expect(steps(motion)).toContainText("Detect motion");
  await runDone(motion);

  await script([{ say: "**The top belt** is the only one: part `Belt:1`, at $v = 0.2$ m/s." }]);
  await expect(hintBox(motion)).toHaveAttribute("placeholder", "Ask a follow-up, / for commands, @ for parts");
  await hintBox(motion).fill("which belt is faster?");
  await sendButton(motion).click();
  await expect(steps(motion)).toContainText("which belt is faster?");
  // Kinora's words show as it formatted them: bold, code and maths, never the marks themselves.
  await expect(steps(motion).locator("strong", { hasText: "The top belt" })).toBeVisible();
  await expect(steps(motion).locator("code", { hasText: "Belt:1" })).toBeVisible();
  await expect(steps(motion).locator(".katex")).toBeVisible();
  await expect(steps(motion)).not.toContainText("**");
  await expect(steps(motion)).toContainText("First I look at the stopper.");
  await runDone(motion);
  // The second run resumed the first one's Claude Code session, in the same folder, so Claude Code
  // remembers the chat itself: only the timeline now and the new words went.
  const started = (await readFile(fakeRunRecord, "utf8")).trim().split("\n").map((record) => JSON.parse(record)).filter((record) => record.prompt !== undefined);
  expect(started[0].prompt).toMatch(/^This turn's code: \[[0-9a-f]{12}\]\n\nNow: Find what moves in this machine\.$/);
  expect(started[0].resume).toBeNull();
  expect(started[1].resume).toEqual(expect.any(String));
  expect(started[1].cwd).toBe(started[0].cwd);
  expect(started[1].prompt).toMatch(/^This turn's code: \[[0-9a-f]{12}\]\n\nThe timeline now: /);
  expect(started[1].prompt).not.toContain("The chat so far:");
  expect(started[1].prompt).toMatch(/Now: The engineer says: which belt is faster\?$/);
  // Kinora's answers and your messages each have Copy while you point at them.
  const answer = steps(motion).getByRole("listitem").filter({ has: page.locator("strong", { hasText: "The top belt" }) });
  await answer.hover();
  await expect(answer.getByRole("button", { name: "Copy" })).toBeVisible();

  // Editing the follow-up rewinds the chat to it: the answer after it is gone, and Kinora answers the new words.
  await script([{ say: "The top belt runs at 0.2 m/s." }]);
  const asked = steps(motion).getByRole("listitem").filter({ hasText: "which belt is faster?" });
  await asked.hover();
  await asked.getByRole("button", { name: "Edit" }).click();
  await motion.getByRole("textbox", { name: "Edit your message" }).fill("how fast is the top belt?");
  await motion.getByRole("button", { name: "Send the edited message" }).click();
  await expect(steps(motion)).toContainText("The top belt runs at 0.2 m/s.");
  await runDone(motion);
  await expect(steps(motion)).toContainText("First I look at the stopper.");
  await expect(steps(motion)).not.toContainText("which belt is faster?");
  await expect(steps(motion)).not.toContainText("is the only one");
  // The edit starts a new session from the chat so far, without the turns after it.
  const edited = (await readFile(fakeRunRecord, "utf8")).trim().split("\n").map((record) => JSON.parse(record)).filter((record) => record.prompt !== undefined)[2];
  expect(edited.resume).toBeNull();
  expect(edited.prompt).toContain("You said: First I look at the stopper.");
  expect(edited.prompt).not.toContain("which belt is faster?");

  await page.reload();
  await hintBox(page).click();
  await bar(page).getByRole("button", { name: "Open chat" }).click();
  await expect(steps(motion).getByText("how fast is the top belt?")).toBeVisible();
  await expect(steps(motion)).toContainText("First I look at the stopper.");
  await motion.getByRole("button", { name: "Past chats" }).click();
  await expect(motion.getByRole("region", { name: "Past chats" }).getByRole("listitem")).toHaveCount(1);
});

/** Kinora hands in `handedIn` on the Motion page: its draft waits on the timeline, which this gives. */
async function proposedOnTimeline(page: Page, handedIn: object) {
  await script([{ call: "submit_proposal", args: { proposal: handedIn } }]);
  await onMotion(page);
  await startRun(page, "");
  return page.getByRole("region", { name: "Timeline" });
}

/** Accepts Kinora's whole draft on the timeline. */
async function acceptAll(dock: Locator) {
  await dock.getByRole("button", { name: "Accept all" }).click({ timeout: 30_000 });
  await expect(dock.getByText("Kinora\u2019s draft")).toHaveCount(0);
  // It shows as accepted a moment before it is saved.
  await savedMotion((motion) => motion.fromProposal !== undefined);
}

/** Takes the keys out of the chat's box, goes to the draft's second step with the arrow key, and gives the time readout. */
async function atSecondStep(page: Page, dock: Locator) {
  const time = dock.getByLabel("Time in the cycle");
  await dock.getByLabel("Cycle time").click();
  await page.keyboard.press("ArrowRight");
  await expect(time).toHaveText("0.40 / 0.9 s");
  return time;
}

/** Kinora's draft on the Motion page, with its timeline: the belt runs first, then the stopper rises, 0.4 s and 0.5 s, a cycle of 0.9 s, or as long as `run` and `lift` say. */
async function draftOnTimeline(page: Page, { run, lift } = { run: 0.4, lift: 0.5 }) {
  const found = await proposal();
  const cycle = [{ id: "run", do: "run", belt: "top", start: { first: true }, time: run, why: "The pallet comes in." }, { ...found.cycle[0], start: { after: "run" }, time: lift }];
  return proposedOnTimeline(page, { ...found, cycle });
}

/** Kinora's draft on the timeline, accepted whole: the stopper's step after the belt's, a 0.9 s cycle. */
async function acceptedOnTimeline(page: Page) {
  const dock = await draftOnTimeline(page);
  await acceptAll(dock);
  const cycleTime = dock.getByRole("button", { name: "Cycle time" });
  await expect(cycleTime).toContainText("Cycle 0.9 s");
  return { dock, cycleTime };
}

/**
 * The camera's row on the timeline of a 24 s cycle, long enough for shots to stand in it, with the parts
 * of the page its tests use.
 */
async function onCameraRow(page: Page) {
  const dock = await draftOnTimeline(page, { run: 16, lift: 8 });
  await acceptAll(dock);
  await expect(dock.getByRole("button", { name: "Cycle time" })).toContainText("Cycle 24 s");
  await card(page).getByRole("button", { name: "Close chat" }).click();
  const line = dock.getByRole("group", { name: "Shots on the timeline" });
  return {
    dock,
    line,
    shots: line.getByRole("button", { name: /^Shot \d/ }),
    /** The chosen shot's card. */
    shot: page.getByRole("region", { name: /^Shot: / }),
    /** The film's picture on the stage. */
    film: page.getByRole("group", { name: "Camera view" }),
    view: (name: "Camera view" | "Free view") => dock.getByRole("radio", { name, exact: true }),
    /** Picks `entry` of the menu of the tours, such as one of them, and `then` of the list it opens. */
    async choose(entry: string, then?: string) {
      await dock.getByRole("button", { name: /^Tours: / }).click();
      await page.getByRole("menuitem", { name: entry }).or(page.getByRole("menuitemradio", { name: entry })).click();
      if (then) await page.getByRole("menuitem", { name: then }).click();
    },
    /** Puts the playhead at `at` of the cycle, from 0 to 1, with a click on the ruler. */
    async seek(at: number) {
      const ruler = (await dock.getByRole("group", { name: "Ruler" }).boundingBox())!;
      await page.mouse.click(ruler.x + PAD + at * (ruler.width - 2 * PAD), ruler.y + ruler.height / 2);
    },
  };
}

/** The roller of Stopper 1 in the parts tree, found by its name. */
async function stopperRoller(page: Page) {
  const tree = page.getByRole("region", { name: "Parts tree" });
  await tree.getByRole("button", { name: "Search parts" }).click();
  await tree.getByRole("searchbox", { name: "Search parts" }).fill("stopper roller");
  // The line has more than one stopper unit, and Stopper 1 moves the parts of the first.
  await tree.getByRole("button", { name: "Stopper Unit (SUB) ×2", exact: true }).click();
  return tree.getByRole("listitem", { name: "Stopper Roller:1", exact: true }).first().getByRole("button").first();
}

/** How many different colours each picture in `within` holds. A picture that was never drawn holds one. */
const coloursOf = (within: Locator) =>
  within.locator('[style*="data:image"]').evaluateAll((pictures) =>
    Promise.all(
      pictures.map(async (element) => {
        const address = getComputedStyle(element).backgroundImage.match(/url\("(data:image[^"]+)"\)/)![1];
        const image = await createImageBitmap(await (await fetch(address)).blob());
        const context = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
        context.drawImage(image, 0, 0);
        return new Set(new Uint32Array(context.getImageData(0, 0, image.width, image.height).data.buffer)).size;
      }),
    ),
  );

test("picking a face keeps the timeline, with the tools over it and beside the chat", { tag: ["@motion"] }, async ({ page }) => {
  const dock = await draftOnTimeline(page);
  // The timeline comes with the draft, at the end of the run: the first run on a slow computer takes a while.
  await expect(dock).toBeVisible({ timeout: 20_000 });
  const hint = page.getByRole("status", { name: "Section" });
  await page.getByRole("button", { name: "Section", exact: true }).click();
  await expect(hint).toBeVisible();
  await expect(dock).toBeVisible();
  const [tools, chat, timeline] = await Promise.all([stillBox(page.getByRole("toolbar", { name: "View" })), stillBox(card(page)), stillBox(dock)]);
  expect(tools.x + tools.width).toBeLessThan(chat.x);
  expect(tools.y + tools.height).toBeLessThan(timeline.y);
  await page.keyboard.press("Escape");
  await expect(hint).toBeHidden();
  await expect(dock).toBeVisible();
});

test("you make a move by hand from a part's menu: click parts to add them, pick a face for its way, and it is saved as a slide that Undo takes away", { tag: ["@motion"] }, async ({ page, baseURL }) => {
  await onMotion(page);
  const tree = page.getByRole("region", { name: "Parts tree" });
  const rows = tree.getByRole("list").getByRole("listitem");
  const search = tree.getByRole("searchbox", { name: "Search parts" });
  const card = page.getByRole("region", { name: "New motion" });
  const way = card.getByRole("radiogroup", { name: "Direction axis" });
  const popup = (await truthGroup("popup")).filter((part) => !part.includes("Sensor"));
  await tree.getByRole("button", { name: "Search parts" }).click();
  await search.fill("lift carriage");
  await rows.filter({ hasText: "Lift Carriage" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Add motion" }).click();
  await expect(card.getByLabel("Motion name")).toHaveValue("Lift Carriage:1");
  // The menu never scrolls the stage aside: the panels waiting off its right edge stay clipped.
  expect((await tree.boundingBox())!.x - (await page.locator("main").boundingBox())!.x).toBe(0);
  // It starts going up: the test conveyor is drawn with Y up.
  await expect(way.getByRole("radio", { name: "Y" })).toBeChecked();
  await expect(preview(page)).toHaveAttribute("data-marked", "1");

  // A click on a part adds it, and a click on it again takes it away.
  await search.fill("cylinder rod");
  const rod = (n: number) => tree.getByRole("listitem", { name: `Cylinder Rod 16:${n}`, exact: true }).getByRole("button").first();
  // The two rods are copies of one part: their row opens to show each.
  await tree.getByRole("button", { name: "Cylinder Rod 16 ×2", exact: true }).click();
  await rod(1).click();
  await rod(2).click();
  await expect(card.getByRole("list", { name: "Parts in this motion" }).getByRole("listitem")).toHaveCount(3);
  await rod(2).click();
  await expect(card.getByRole("list", { name: "Parts in this motion" }).getByRole("listitem")).toHaveCount(2);
  await rod(2).click();
  await expect(preview(page)).toHaveAttribute("data-marked", "3");
  await card.getByLabel("Motion name").fill("Pop-up");

  // Along X, then a face seen from above sets its way back to up, square to the face.
  await way.getByRole("radio", { name: "X" }).click();
  await expect(way.getByRole("radio", { name: "X" })).toBeChecked();
  await page.keyboard.press("5");
  // Seen from above, the middle of the machine is the top of the lift carriage.
  const machine = await stillModel(page);
  await card.getByRole("button", { name: "Pick face" }).click();
  await expect(page.getByRole("status", { name: "Direction" })).toHaveText(/^Click a face\. Its normal sets the direction\./);
  await page.mouse.click((machine.left + machine.right) / 2, (machine.top + machine.bottom) / 2);
  await expect(way.getByRole("radio", { name: "Y" })).toBeChecked();
  // The bar under the numbers drags where it is drawn, from one end of its stroke to the other.
  const drawnAt = card.getByRole("slider", { name: "Drawn at" });
  await drawnAt.press("End");
  await expect(card.getByRole("textbox", { name: "Drawn at" })).toHaveValue("100");
  await drawnAt.press("Home");
  await expect(card.getByRole("textbox", { name: "Drawn at" })).toHaveValue("0");
  await card.getByRole("textbox", { name: "Max stroke" }).fill("80");
  await card.getByRole("textbox", { name: "Max stroke" }).press("Enter");

  const saved = await savedMotion((motion) => motion.groups.length === 1);
  expect(saved.groups[0]).toEqual({ id: "pop-up", name: "Pop-up", parts: expect.arrayContaining(popup), evidence: "Made by hand on the Motion page.", sure: "high", kind: "slide", axis: [0, 1, 0], travel: 80, modelledAt: 0 });
  await expect(card).toBeHidden();
  const dock = page.getByRole("region", { name: "Timeline" });
  await expect(dock.getByRole("list", { name: "Rows" })).toContainText("Pop-up");
  // Its parts move with it now, so their menu shows it instead.
  await search.fill("lift carriage");
  await rows.filter({ hasText: "Lift Carriage" }).click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Show Pop-up" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Add motion" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.keyboard.press("ControlOrMeta+z");
  await savedMotion((motion) => motion.groups.length === 0);

  // Another window of yours builds while a new move is open: the card keeps it, and says why it can't be made.
  await rows.filter({ hasText: "Lift Carriage" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Add motion" }).click();
  await expect(card.getByRole("button", { name: "Add motion" })).toBeEnabled();
  await ask(baseURL!, `workspaces/${line.workspace.id}/modules/infeed/lock`, { window: crypto.randomUUID(), action: "take" });
  await expect(card.getByRole("button", { name: "Add motion" })).toBeDisabled({ timeout: 10_000 });
  await expect(card).toContainText("Only the builder can change the motion.");
  // A face you were to pick for it is not asked for on another page.
  await card.getByRole("button", { name: "Pick face" }).click();
  const hint = page.getByRole("status", { name: "Direction" });
  await expect(hint).toBeVisible();
  const pages = page.getByRole("navigation", { name: "Module pages" });
  await pages.getByRole("link", { name: "Model", exact: true }).click();
  await expect(pages.getByRole("link", { name: "Model", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(hint).toBeHidden();
});

test("you edit a motion from its row: its step that went to the end goes to the new end, a cancel changes nothing, and Undo puts both back", { tag: ["@motion"] }, async ({ page }) => {
  const { dock } = await acceptedOnTimeline(page);
  const before = await savedMotion((motion) => motion.steps.length === 2);
  const card = page.getByRole("region", { name: "Edit motion" });
  const stroke = card.getByRole("textbox", { name: "Max stroke" });
  const edit = async () => {
    await dock.getByRole("list", { name: "Rows" }).getByText("Stopper 1", { exact: true }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Edit motion" }).click();
    await expect(stroke).toHaveValue("25");
  };

  // The card holds what is there. Its tab says what it is, and its kind stays, as a step uses it.
  await edit();
  await expect(card.getByLabel("Motion name")).toHaveValue("Stopper 1");
  await expect(rightPanel(page, "Motion")).toBeVisible();
  await expect(card.getByRole("radio", { name: "Belt" })).toBeDisabled();
  await stroke.fill("40");
  await stroke.press("Tab");
  await expect(card).toContainText("was 25 mm");
  await expect(card).toContainText("1 step now ends at 40 mm.");
  await card.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(card).toBeHidden();
  await expect(rightPanel(page, "Step")).toBeVisible();
  expect(await savedMotion(() => true)).toEqual(before);

  // Enter saves. The step goes all the way still, and needs a new check.
  await edit();
  await stroke.fill("40");
  await stroke.press("Enter");
  await expect(card).toBeHidden();
  const saved = await savedMotion((motion) => motion.steps[1].to === 40);
  expect(saved.groups).toEqual([{ ...before.groups[0], travel: 40 }]);
  expect(saved.steps[0]).toEqual(before.steps[0]);
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await savedMotion((motion) => motion.steps[1].to === 25)).toEqual(before);
});

test("on a phone the card of a motion takes the timeline's place, and the parts drawer makes room for it", { tag: ["@motion"] }, async ({ page }) => {
  const { dock } = await acceptedOnTimeline(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: /^Parts/ }).click();
  const drawer = page.getByRole("dialog", { name: "Parts tree" });
  await drawer.getByRole("button", { name: "Search parts" }).click();
  await drawer.getByRole("searchbox", { name: "Search parts" }).fill("stopper roller");
  await drawer.getByRole("button", { name: "Stopper Unit (SUB) ×2", exact: true }).click();
  await drawer.getByRole("listitem", { name: "Stopper Roller:1", exact: true }).first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Edit motion" }).click();

  // Nothing stands over the card or behind it, and its buttons can be reached.
  const card = page.getByRole("region", { name: "Edit motion" });
  await expect(card.getByLabel("Motion name")).toHaveValue("Stopper 1");
  await expect(drawer).toBeHidden();
  await expect(dock).toBeHidden();
  await expect(page.getByRole("group", { name: "View cube" })).toBeHidden();
  await card.getByRole("textbox", { name: "Max stroke" }).fill("40");
  await card.getByRole("button", { name: "Save motion" }).click();
  await expect(card).toBeHidden();
  await expect(dock).toBeVisible();
  await savedMotion((motion) => motion.steps[1].to === 40);
});

test("Home goes to the start of the cycle, and ? lists the Motion page's shortcuts first", { tag: ["@motion"] }, async ({ page }) => {
  const dock = await draftOnTimeline(page);
  await expect(dock.getByLabel("Cycle time")).toHaveText("Cycle 0.9 s", { timeout: 30_000 });
  const time = await atSecondStep(page, dock);
  await page.keyboard.press("Home");
  await expect(time).toHaveText("0.00 / 0.9 s");

  await page.keyboard.press("?");
  const panel = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(panel).toContainText("For the Motion page, and for every page.");
  // This page's groups stand first, then the ones for every page.
  expect(await panel.getByRole("region").evaluateAll((groups) => groups.map((group) => group.getAttribute("aria-label")))).toEqual(["Timeline", "Chat with Kinora", "3D view", "Parts", "Module", "Versions", "Showcase tour", "Everywhere"]);
  await expect(panel.getByRole("region", { name: "Timeline" })).toContainText("Go to startHome");
  await expect(panel.getByRole("region", { name: "Parts" })).toContainText("Find a partCtrl+F");
});

test("the draft cycle plays on the timeline: scrub the ruler, step with the keys and Next step, read it as a list, and Accept all saves it", { tag: ["@motion"] }, async ({ page }) => {
  const dock = await draftOnTimeline(page);
  await expect(dock.getByLabel("Cycle time")).toHaveText("Cycle 0.9 s", { timeout: 30_000 });
  await expect(dock.getByText("Kinora\u2019s draft")).toBeVisible();
  // A row for the belt, and the stopper under the station nearest to it, one bar for each step.
  const rows = dock.getByRole("list", { name: "Rows" });
  await expect(rows).toContainText("Belts");
  await expect(rows).toContainText("Station 1");
  const bars = stepBars(dock);
  await expect(bars).toHaveCount(2);
  await expect(bars.nth(1)).toHaveAccessibleName("Stopper 1 to 25 mm, 0.5 s, after Top belt");
  await expect(preview(page)).not.toHaveAttribute("data-moved");

  // Click the ruler near its end: the stopper has risen.
  const ruler = dock.getByRole("group", { name: "Ruler" });
  const box = (await ruler.boundingBox())!;
  await page.mouse.click(box.x + box.width - 9, box.y + box.height / 2);
  await expect(preview(page)).toHaveAttribute("data-moved", "1");
  await page.mouse.click(box.x + 9, box.y + box.height / 2);
  await expect(preview(page)).not.toHaveAttribute("data-moved");

  // The arrows go from step to step; Next step plays the next one and stops at its end.
  const time = await atSecondStep(page, dock);
  await page.keyboard.press("ArrowLeft");
  await expect(time).toHaveText("0.00 / 0.9 s");
  await dock.getByRole("button", { name: "Next step" }).click();
  await expect(time).toHaveText("0.90 / 0.9 s");
  await expect(dock.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await expect(preview(page)).toHaveAttribute("data-moved", "1");
  // Space plays from the start again, and goes round until Space pauses it.
  await dock.getByLabel("Cycle time").click();
  await page.keyboard.press(" ");
  await expect(dock.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await page.keyboard.press(" ");
  await expect(dock.getByRole("button", { name: "Play", exact: true })).toBeVisible();

  // The same cycle as a numbered list.
  await dock.getByRole("radio", { name: "Steps" }).click();
  const list = dock.getByRole("list", { name: "Steps" }).getByRole("listitem");
  await expect(list).toHaveCount(2);
  await expect(list.first()).toContainText("Top belt runs · first");
  await dock.getByRole("radio", { name: "Timeline" }).click();

  // Accept all saves it as the module's motion: it stays after a reload, no longer a draft.
  await dock.getByRole("button", { name: "Accept all" }).click();
  await expect(dock.getByText("Kinora\u2019s draft")).toHaveCount(0);
  const saved = await savedMotion(() => true);
  expect(saved).toMatchObject({ fromProposal: "p001", steps: [{ id: "run", by: "kinora", guess: true }, { id: "lift" }] });
  await page.reload();
  await expect(dock.getByLabel("Cycle time")).toHaveText("Cycle 0.9 s", { timeout: 30_000 });
  await expect(dock.getByRole("button", { name: "Accept all" })).toHaveCount(0);

  // The Model page shows the machine as drawn, with no timeline.
  await page.getByRole("navigation", { name: "Module pages" }).getByRole("link", { name: "Model" }).click();
  await expect(dock).toHaveCount(0);
  await expect(preview(page)).not.toHaveAttribute("data-moved");
});

/** The module's motion.json as saved on disk, once it holds what `check` waits for. */
type SavedMotion = {
  fromProposal?: string;
  belts: { id: string; speed?: number }[];
  groups: { id: string; carries?: { from: number; way?: string }; startsAt?: number; copies?: { id: string }[] }[];
  steps: { id: string; do: string; to?: unknown; time: number; by: string; guess?: boolean; start: object; profile?: unknown; approved?: object }[];
  target?: number;
};

async function savedMotion(check: (motion: SavedMotion) => boolean, timeout = 5_000) {
  const file = path.join(line.workspace.path, "modules", "infeed", "motion.json");
  let found: SavedMotion | undefined;
  await expect
    .poll(
      async () => {
        // Before the first save there is no file.
        const text = await readFile(file, "utf8").catch(() => null);
        found = text === null ? undefined : (JSON.parse(text) as SavedMotion);
        return found !== undefined && check(found);
      },
      { timeout },
    )
    .toBe(true);
  return found!;
}

test("you change the accepted cycle on the timeline and in the step card, each change is saved, and Undo and Redo take it back and forth", { tag: ["@motion"] }, async ({ page }) => {
  const { dock, cycleTime } = await acceptedOnTimeline(page);

  // Choose the stopper's step: its card shows Kinora's guessed time.
  const bars = stepBars(dock);
  await bars.nth(1).click();
  const card = page.getByRole("region", { name: "Step: Stopper 1 to 25 mm" });
  await expect(card.getByText("est.", { exact: true })).toBeVisible();
  await card.getByRole("textbox", { name: "Time", exact: true }).fill("1");
  await card.getByRole("textbox", { name: "Time", exact: true }).press("Enter");
  await expect(cycleTime).toContainText("Cycle 1.4 s");
  await expect(card.getByText("est.", { exact: true })).toHaveCount(0);
  await savedMotion((motion) => motion.steps[1].time === 1 && motion.steps[1].by === "you" && motion.steps[1].guess === undefined);

  // Undo puts Kinora's guess back, on the timeline and in the file; Redo brings the change again.
  const [undo, redo] = ["Undo", "Redo"].map((name) => page.getByRole("button", { name }));
  await undo.click();
  await expect(cycleTime).toContainText("Cycle 0.9 s");
  await savedMotion((motion) => motion.steps[1].time === 0.5 && motion.steps[1].guess === true && motion.steps[1].by === "kinora");
  await redo.click();
  await expect(cycleTime).toContainText("Cycle 1.4 s");

  // Shift and an arrow nudge the chosen step: it waits 0.05 s longer.
  await card.getByRole("heading").click();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(card.getByRole("textbox", { name: "Wait" })).toHaveValue("0.05");
  await savedMotion((motion) => JSON.stringify(motion.steps[1].start) === JSON.stringify({ after: "run", wait: 0.05 }));

  // Drag the stopper's bar to the start: it snaps to start first, at 0 s.
  await dragToStart(page, dock, bars.nth(1));
  await expect(card.getByRole("radio", { name: "First" })).toBeChecked();
  await expect(cycleTime).toContainText("Cycle 1 s");

  // The speed graph's corner: it speeds up for longer, its own profile.
  await card.getByRole("slider", { name: "Acceleration" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(card.getByRole("radio", { name: "Custom" })).toBeChecked();
  await savedMotion((motion) => JSON.stringify(motion.steps[1].profile) === JSON.stringify({ speedUp: 0.45, slowDown: 0.4, soft: 1 }));

  // A target cycle time: the timeline says how far over it is.
  await cycleTime.click();
  const target = page.getByRole("dialog", { name: "Target cycle time" }).getByRole("textbox", { name: "Target" });
  await target.fill("0.8");
  await target.press("Enter");
  await page.keyboard.press("Escape");
  await expect(cycleTime).toContainText("0.2 s over target");
  await savedMotion((motion) => motion.target === 0.8);

  // Chat with Kinora opens the chat with the step as a chip above the box, ready for your words.
  await card.getByRole("button", { name: "Chat with Kinora" }).click();
  const ask = page.locator("[data-ask]");
  await expect(bar(page).getByRole("list", { name: "Chosen for the message" })).toHaveText("Stopper 1: Extends 0 \u2192 25 mm");
  await expect(ask).toHaveValue("");
  await expect(ask).toBeFocused();
});

test("a click on a corner of the speed graph changes nothing, and a drag of it changes only that corner", { tag: ["@motion"] }, async ({ page }) => {
  // Kinora's own profile, in thirds: finer than the hundredth a corner you drag lands on.
  const found = await proposal();
  const third = { speedUp: 0.333, slowDown: 0.333, soft: 0.333 };
  const dock = await proposedOnTimeline(page, { ...found, cycle: [{ ...found.cycle[0], profile: third }] });
  await acceptAll(dock);
  await stepBars(dock).first().click();
  const step = page.getByRole("region", { name: "Step: Stopper 1 to 25 mm" });
  const approved = step.getByRole("button", { name: "Approve step" });
  await approved.click();
  await savedMotion((motion) => motion.steps[0].approved !== undefined);

  /** Takes the corner where the move stops speeding up, moves it `by` pixels, and lets go. */
  const take = async (by: number) => {
    const corner = step.getByRole("slider", { name: "Acceleration" });
    await corner.scrollIntoViewIfNeeded();
    const box = (await corner.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    if (by) await page.mouse.move(x + by, y, { steps: 3 });
    await page.mouse.up();
    // The page shows a change at once, by its next picture.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  };
  await take(0);
  await expect(approved).toHaveAttribute("aria-pressed", "true");
  await take(20);
  await expect(approved).toHaveAttribute("aria-pressed", "false");
  const { steps } = await savedMotion((motion) => motion.steps[0].approved === undefined);
  expect(steps[0].profile).toEqual({ ...third, speedUp: expect.any(Number) });
  expect((steps[0].profile as typeof third).speedUp).toBeGreaterThan(0.36);

  // Undo takes back the drag, the one change since the approval.
  await page.getByRole("button", { name: "Undo" }).click();
  await savedMotion((motion) => motion.steps[0].approved !== undefined && JSON.stringify(motion.steps[0].profile) === JSON.stringify(third));

  // As far as it goes, up to the other corner: both ramps still fit in the move.
  await take(200);
  const far = await savedMotion((motion) => motion.steps[0].approved === undefined);
  expect(far.steps[0].profile).toEqual({ ...third, speedUp: 0.667 });
});

/** Moves building to `page` from another window of yours, through the builder chip. */
async function buildInThisWindow(page: Page) {
  const chip = page.getByRole("main").getByRole("button", { name: "Building: you, in another window" });
  await chip.click({ timeout: 10_000 });
  await page.getByRole("dialog").getByRole("button", { name: "Build in this window" }).click();
  await expect(page.getByRole("main").getByRole("button", { name: "Building: you" })).toBeVisible();
}

test("a version you restore plays its own motion and you can change it, though you accepted another proposal of Kinora's since", { tag: ["@motion", "@versions"] }, async ({ page, baseURL }) => {
  const { dock, cycleTime } = await acceptedOnTimeline(page);
  const window = await page.evaluate(() => sessionStorage.getItem("kinemate.window"));
  await ask(baseURL!, `workspaces/${line.workspace.id}/modules/infeed/versions`, { window });

  // Kinora's next proposal, as its run saves it: the stopper takes longer. You accept it too.
  const proposals = path.join(line.workspace.path, "modules", "infeed", "proposals");
  const next = JSON.parse(await readFile(path.join(proposals, "p001", "proposal.json"), "utf8"));
  const handIn = async (id: string, time: number) => {
    next.proposal.cycle[1].time = time;
    await mkdir(path.join(proposals, id));
    await writeFile(path.join(proposals, id, "proposal.json"), JSON.stringify(next));
  };
  await handIn("p002", 2.5);
  await page.reload();
  await acceptAll(dock);
  await expect(cycleTime).toContainText("Cycle 2.9 s");

  // The window that asks before a restore says that a draft goes, only while one waits for you.
  const restore = page.getByRole("dialog", { name: "Restore v001?" });
  const draftGoes = restore.getByText("Kinora\u2019s draft isn\u2019t kept.");
  const askToRestore = async () => {
    await page.goto(`${motionUrl()}&version=v001`);
    const asked = page.waitForResponse(async (response) => response.url().endsWith("/proposals") && (await restore.isVisible()));
    await page.getByRole("status", { name: "Viewing v001" }).getByRole("button", { name: "Restore" }).click();
    await asked;
  };
  await askToRestore();
  await expect(draftGoes).toHaveCount(0);
  await handIn("p003", 3.5);
  await askToRestore();
  await expect(draftGoes).toBeVisible();
  await restore.getByRole("button", { name: "Restore v001" }).click();
  await page.waitForURL(/view=motion$/);
  await expect(cycleTime).toContainText("Cycle 0.9 s");
  await expect(dock.getByText("Kinora\u2019s draft")).toHaveCount(0);

  await stopperTakesOneSecond(page);
  await expect(cycleTime).toContainText("Cycle 1.4 s");
  await savedMotion((motion) => motion.fromProposal === "p001" && motion.steps[1].time === 1);
});

test("a window that builds again reads what another window changed meanwhile, its next change is made on it, and Undo never goes past it", { tag: ["@motion", "@look", "@teamwork"] }, async ({ page, context }) => {
  const { cycleTime } = await acceptedOnTimeline(page);
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const open = (on: Page, name: string) => on.getByRole("navigation", { name: "Module pages" }).getByRole("link", { name }).click();
  const light = (on: Page, name: string) => on.getByRole("region", { name: "Look" }).getByRole("radio", { name, exact: true });
  await open(page, "Look");
  await light(page, "Back").click();
  await expect(page.getByRole("status", { name: "Look" })).toHaveText("Saved");
  await expect(undo).toBeEnabled();

  // A second window of yours builds now, makes the stopper's step take 1 s and chooses another light.
  const other = await context.newPage();
  await other.goto(motionUrl());
  await buildInThisWindow(other);
  await stopperTakesOneSecond(other);
  await savedMotion((motion) => motion.steps[1].time === 1);
  await open(other, "Look");
  await light(other, "Side").click();
  await expect(light(page, "Side")).toBeChecked({ timeout: 10_000 });

  // Building here again shows both changes, and Undo leaves them alone.
  await buildInThisWindow(page);
  await expect(undo).toBeDisabled();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(light(page, "Side")).toBeChecked();
  await open(page, "Motion");
  await expect(cycleTime).toContainText("Cycle 1.4 s");

  // A change made here keeps the other window's, and Undo takes back only the change made here.
  await cycleTime.click();
  const target = page.getByRole("dialog", { name: "Target cycle time" }).getByRole("textbox", { name: "Target" });
  await target.fill("2");
  await target.press("Enter");
  await savedMotion((motion) => motion.target === 2 && motion.steps[1].time === 1);
  // It stands at the ruler's end, and its words are whole there.
  const [words, ruler] = await Promise.all([page.getByText("Target 2 s", { exact: true }), page.getByRole("group", { name: "Ruler", exact: true })].map(async (each) => (await each.boundingBox())!));
  expect(words.x + words.width).toBeLessThanOrEqual(ruler.x + ruler.width);
  await page.keyboard.press("Escape");
  await undo.click();
  await savedMotion((motion) => motion.target === undefined && motion.steps[1].time === 1);
  await expect(undo).toBeDisabled();
});

test("a teammate's open page shows the builder's changes as they happen, and a look they only try stays theirs until Reset", { tag: ["@motion", "@look", "@teamwork"] }, async ({ page, browser }) => {
  const { cycleTime } = await acceptedOnTimeline(page);
  const teammate = await teammateOnMotion(browser, line.workspace);
  const theirCycle = teammate.getByRole("region", { name: "Timeline" }).getByLabel("Cycle time");
  await expect(theirCycle).toContainText("Cycle 0.9 s", { timeout: 30_000 });
  // A mark on the teammate's 3D view, which stays only while the view is never drawn anew.
  const theirView = preview(teammate).locator("canvas");
  await theirView.evaluate((canvas) => canvas.setAttribute("data-e2e-kept", ""));

  // The builder makes the stopper's step take 1 s: the teammate's timeline shows it, with no reload.
  await stopperTakesOneSecond(page);
  await expect(cycleTime).toContainText("Cycle 1.4 s");
  await expect(theirCycle).toContainText("Cycle 1.4 s", { timeout: 10_000 });

  // Both open the Look page, and the teammate tries a light of their own.
  const look = (on: Page) => on.getByRole("region", { name: "Look" });
  for (const each of [page, teammate]) {
    await each.getByRole("navigation", { name: "Module pages" }).getByRole("link", { name: "Look" }).click();
    await expect(look(each)).toBeVisible();
  }
  await look(teammate).getByRole("radio", { name: "Side" }).click();
  const trying = teammate.getByRole("status").filter({ hasText: "Look preview" });
  await expect(trying).toBeVisible();

  // The builder chooses another light and another quality. The teammate's quality follows at once;
  // their light stays the one they try.
  await look(page).getByRole("radio", { name: "Back", exact: true }).click();
  await look(page).getByRole("radio", { name: "Quality" }).click();
  await look(page).getByRole("radio", { name: "Standard" }).click();
  await expect(look(page).getByRole("status", { name: "Look" })).toHaveText("Saved");
  await look(teammate).getByRole("radio", { name: "Quality" }).click();
  await expect(look(teammate).getByRole("radio", { name: "Standard" })).toBeChecked({ timeout: 10_000 });
  await look(teammate).getByRole("radio", { name: "Scene", exact: true }).click();
  await expect(look(teammate).getByRole("radio", { name: "Side" })).toBeChecked();

  // Reset brings back the builder's newest light.
  await trying.getByRole("button", { name: "Reset" }).click();
  await expect(trying).toBeHidden();
  await expect(look(teammate).getByRole("radio", { name: "Back", exact: true })).toBeChecked();
  await expect(theirView).toHaveAttribute("data-e2e-kept", "");
});

test("a bar you drag past another row's step moves its row, and is saved where you let go, even over the ruler", { tag: ["@motion"] }, async ({ page }) => {
  const found = await proposal();
  const low = { id: "low", name: "Bottom belt", parts: await truthGroup("pulleyBottom"), evidence: "Its pulleys turn.", sure: "medium", direction: [1, 0, 0], surface: 900 };
  const cycle = [
    { id: "top-run", do: "run", belt: "top", start: { first: true }, time: 0.4, why: "The pallet comes in." },
    { id: "low-run", do: "run", belt: "low", start: { first: true, wait: 0.2 }, time: 0.4, why: "The pallet goes back." },
  ];
  const dock = await proposedOnTimeline(page, { ...found, belts: [...found.belts, low], cycle });
  await acceptAll(dock);
  const rows = dock.getByRole("list", { name: "Rows" }).getByRole("listitem");
  await expect(rows.nth(1)).toContainText("Top belt");

  // Drag the top belt's bar past the bottom belt's start: its row goes under the bottom belt's.
  const top = (await dock.getByRole("group", { name: "Steps on the timeline" }).getByRole("button", { name: /^Top belt runs/ }).boundingBox())!;
  const ruler = (await dock.getByRole("group", { name: "Ruler" }).boundingBox())!;
  const y = top.y + top.height / 2;
  await page.mouse.move(top.x + 6, y);
  await page.mouse.down();
  await page.mouse.move(top.x + 6 + top.width, y, { steps: 6 });
  await expect(rows.nth(1)).toContainText("Bottom belt");

  // Let go over the ruler: the step is saved where it was dragged.
  await page.mouse.move(top.x + 6 + top.width, ruler.y + ruler.height / 2, { steps: 3 });
  await page.mouse.up();
  await savedMotion((motion) => !("first" in motion.steps.find((step) => step.id === "top-run")!.start));

  // A quick drag that lets go before the next animation frame still saves its final place, and cancels its pending preview frame.
  const lowBar = (await dock.getByRole("group", { name: "Steps on the timeline" }).getByRole("button", { name: /^Bottom belt runs/ }).boundingBox())!;
  const ly = lowBar.y + lowBar.height / 2;
  await page.mouse.move(lowBar.x + 6, ly);
  await page.evaluate(() => {
    const held = new Map<number, FrameRequestCallback>();
    const rawRaf = window.requestAnimationFrame.bind(window);
    const rawCancel = window.cancelAnimationFrame.bind(window);
    let nextId = 1_000_000;
    window.requestAnimationFrame = (cb: FrameRequestCallback) => {
      const id = nextId++;
      held.set(id, cb);
      return id;
    };
    window.cancelAnimationFrame = (id: number) => {
      if (!held.delete(id)) rawCancel(id);
    };
    (window as unknown as { __releaseDragRaf: () => void }).__releaseDragRaf = () => {
      window.requestAnimationFrame = rawRaf;
      window.cancelAnimationFrame = rawCancel;
      for (const cb of held.values()) rawRaf(cb);
    };
  });
  await page.mouse.down();
  await page.mouse.move(lowBar.x + 6 + lowBar.width, ly);
  await page.mouse.up();
  await page.evaluate(() => (window as unknown as { __releaseDragRaf: () => void }).__releaseDragRaf());
  await savedMotion((motion) => JSON.stringify(motion.steps.find((step) => step.id === "low-run")!.start) !== JSON.stringify({ first: true, wait: 0.2 }));
});

test("a drag that would move one group two ways at the same time is refused, and the motion stays as saved", { tag: ["@motion"] }, async ({ page }) => {
  const found = await proposal();
  const lower = { id: "lower", do: "move", group: "stop1", to: 0, start: { after: "lift" }, time: 0.5, why: "It lets the pallet go." };
  const dock = await proposedOnTimeline(page, { ...found, cycle: [...found.cycle, lower] });
  await acceptAll(dock);

  // Drag the lowering to the start, where the stopper still rises.
  await dragToStart(page, dock, stepBars(dock).nth(1));
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: 'Steps "lift" and "lower" both move "stop1" at the same time.' })).toBeVisible();
  await expect(dock.getByRole("button", { name: "Cycle time" })).toContainText("Cycle 1 s");
  await savedMotion((motion) => JSON.stringify(motion.steps[1].start) === JSON.stringify({ after: "lift" }));
});

test("you approve the cycle row by row, an edit of a step's time takes its approval away and a move of its start keeps it, and Kinora must ask before it changes an approved step", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const dock = await draftOnTimeline(page);
  await expect(dock.getByLabel("Cycle time")).toHaveText("Cycle 0.9 s", { timeout: 30_000 });
  const stopper = dock.getByRole("checkbox", { name: "Approve Stopper 1" });
  const belt = dock.getByRole("checkbox", { name: "Approve Top belt" });

  // Approving a row of the draft takes its step into the motion, approved, with the belt's step it waits for: here
  // that is every step, so the draft is the motion.
  await stopper.click();
  await expect(stopper).toBeChecked();
  await expect(stopper.locator("[data-approved]")).toHaveAttribute("data-approved", "all");
  await expect(belt).not.toBeChecked();
  await expect(dock.getByText("Kinora\u2019s draft")).toHaveCount(0);
  await savedMotion((motion) => motion.fromProposal === "p001" && motion.steps[0].approved === undefined && motion.steps[1].approved !== undefined);
  // Undo takes it back, through the same path as an edit, and the draft shows again; Redo brings it again.
  const [undo, redo] = ["Undo", "Redo"].map((name) => page.getByRole("button", { name }));
  await undo.click();
  await expect(stopper).not.toBeChecked();
  await expect(dock.getByText("Kinora\u2019s draft")).toBeVisible();
  await redo.click();
  await expect(stopper).toBeChecked();
  await expect(dock.getByText("Kinora\u2019s draft")).toHaveCount(0);
  await belt.click();
  await expect(belt).toBeChecked();
  await savedMotion((motion) => motion.steps.every((step) => step.approved));

  // A new time takes the approval away; the bar's quiet check goes with it.
  const bars = stepBars(dock);
  await expect(bars.nth(1)).toHaveAccessibleName(/, approved$/);
  await bars.nth(1).click();
  const card = page.getByRole("region", { name: "Step: Stopper 1 to 25 mm" });
  await expect(card.getByText("0 \u2192 25 mm")).toBeVisible();
  await expect(card.getByRole("button", { name: "Approve step" })).toHaveAttribute("aria-pressed", "true");
  await card.getByRole("textbox", { name: "Time", exact: true }).fill("1");
  await card.getByRole("textbox", { name: "Time", exact: true }).press("Enter");
  await expect(stopper).not.toBeChecked();
  await expect(bars.nth(1)).not.toHaveAccessibleName(/approved/);
  await savedMotion((motion) => motion.steps[1].time === 1 && motion.steps[1].approved === undefined);

  // Approved again in its card, then dragged to the start of the cycle: only its start moved, so it stays approved.
  await card.getByRole("button", { name: "Approve step" }).click();
  await expect(stopper).toBeChecked();
  await dragToStart(page, dock, bars.nth(1));
  await expect(card.getByRole("radio", { name: "First" })).toBeChecked();
  await expect(stopper).toBeChecked();
  await savedMotion((motion) => "first" in motion.steps[1].start && motion.steps[1].approved !== undefined);

  // Kinora tries to make the approved step faster: refused, so it asks, you allow it, and the change goes into the
  // motion at once, as a line in the chat: you said yes already. Its approval goes with it.
  const faster = { changes: [{ step: "lift", time: 0.3, why: "The pallet is light." }] };
  await script([
    { call: "change_steps", args: faster },
    { call: "ask_to_change_approved", args: { step: "lift", change: { time: 0.3 }, why: "The pallet is light." } },
    { call: "change_steps", args: faster },
  ]);
  // The step's card stands in front of the chat, so the words go into the bar at the foot. Sent, the chat comes to the front.
  const motion = page.getByRole("region", { name: "Chat", exact: true });
  await hintBox(page).fill("Make the stopper faster.");
  await sendButton(page).click();
  await steps(motion).getByRole("button", { name: "Why" }).click();
  await expect(steps(motion)).toContainText('Step "lift" is approved by the engineer. You may only move its start, not change "time".');
  const asks = motion.getByRole("region", { name: "Kinora asks first" });
  await expect(asks).toContainText('Kinora asks to change a step you approved, "Stopper 1 to 25 mm": time 1 s \u2192 0.3 s.');
  await asks.getByRole("button", { name: "Allow" }).click();
  await expect(asks).toContainText("You allowed it.");
  await runDone(motion);
  await expect(motion.getByRole("region", { name: "Kinora\u2019s change" })).toContainText("Stopper 1: time 1 \u2192 0.3 s");
  await expect(dock.getByText("Kinora\u2019s draft")).toHaveCount(0);
  await expect(bars.nth(1)).toHaveAccessibleName(/^Stopper 1 to 25 mm, 0\.3 s/);
  await expect(stopper).not.toBeChecked();
  await savedMotion((motion) => motion.steps[1].time === 0.3 && motion.steps[1].approved === undefined);
});

test("@ adds a moving group and a part to the message with numbers, pins stand on them in 3D, and Kinora's numbers in its answer light the pin and show the part", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await acceptedOnTimeline(page);
  await hintBox(page).click();
  // Type @ and the groups whose name fits show, the belts and groups before the parts. Enter takes the first.
  await hintBox(page).pressSequentially("Why does @sto");
  const list = page.getByRole("listbox", { name: "Parts and groups" });
  await expect(list.getByRole("option").first()).toContainText("Stopper 1");
  await expect(list.getByRole("option").first()).toContainText("Moving group");
  await page.keyboard.press("Enter");
  await expect(hintBox(page)).toHaveValue("Why does @1 ");
  const chips = bar(page).getByRole("list", { name: "Chosen for the message" });
  await expect(chips).toHaveText("1Stopper 1");
  // What waits above the bar is pinned in 3D already.
  await expect(preview(page)).toHaveAttribute("data-pins", "1");
  // A part is one copy, by its path. The same thing twice keeps its number and stays one chip.
  await hintBox(page).pressSequentially("stop @Pallet (SUB):6");
  await expect(list.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await hintBox(page).pressSequentially("and @sto");
  await expect(list.getByRole("option").first()).toContainText("1Stopper 1");
  await page.keyboard.press("Enter");
  await expect(hintBox(page)).toHaveValue("Why does @1 stop @2 and @1 ");
  await expect(chips.getByRole("listitem")).toHaveText(["1Stopper 1", "2Pallet (SUB):6"]);
  await expect(preview(page)).toHaveAttribute("data-pins", "2");

  await script([{ say: "The stopper @1 is up, so pallet @2 waits. @7 is nothing." }]);
  await sendButton(page).click();
  const motion = card(page);
  // Your message shows the chips and the numbers in your words; Kinora is told what each number is.
  await expect(steps(motion).getByRole("list", { name: "Chosen for the message" }).getByRole("listitem")).toHaveText(["1Stopper 1", "2Pallet (SUB):6"]);
  // A number the chat doesn't have stays words.
  await expect(steps(motion)).toContainText("@7 is nothing.");
  const started = (await readFile(fakeRunRecord, "utf8")).trim().split("\n").map((record) => JSON.parse(record)).filter((record) => record.prompt !== undefined).at(-1);
  expect(started.prompt).toContain("- @1: Stopper 1 (stop1), a moving group");
  expect(started.prompt).toMatch(/- @2: the part .*Pallet \(SUB\):6, its middle at \[-?\d+, -?\d+, -?\d+\] mm in the drawing/);
  expect(started.prompt).toContain("This message is about @1, @2.");
  expect(started.prompt).toContain("Now: The engineer says: Why does @1 stop @2 and @1");

  // Kinora's numbers are marks: pointing at one lights its pin, a click shows the thing in 3D.
  // The number shows in your words too, and in the answer after them.
  const mark = steps(motion).getByRole("button", { name: "2: Pallet (SUB):6" }).last();
  await expect(preview(page)).toHaveAttribute("data-pins", "2");
  await mark.hover();
  await mark.click();
  await expect(preview(page)).toHaveAttribute("data-marked", "1");
  // The next message goes on counting, and a thing the chat knows keeps its number.
  await hintBox(motion).pressSequentially("@Pallet (SUB):5");
  await page.keyboard.press("Enter");
  await expect(hintBox(motion)).toHaveValue("@3 ");
  // A number of the chat written by hand is that thing, not the start of a name: no list.
  await hintBox(motion).pressSequentially("or @2?");
  await expect(list).toHaveCount(0);

  // As a past chat, its numbers still show their things: the group's two parts.
  await motion.getByRole("button", { name: "Past chats" }).click();
  await motion.getByRole("region", { name: "Past chats" }).getByRole("button", { name: /^Detect motion/ }).click();
  await steps(motion).getByRole("button", { name: "1: Stopper 1" }).last().click();
  await expect(preview(page)).toHaveAttribute("data-marked", "2");
});

/** The upright names of the panels that share the right side: a click brings one to the front. */
const rightPanel = (page: Page, name: "Step" | "Motion" | "Look" | "Chat") => page.getByRole("navigation", { name: "Right panels" }).getByRole("button", { name });

/** Kinora's step tool that changes how long step `step` takes. */
const timeOf = (step: string, time: number, why: string): Step => ({ call: "change_steps", args: { changes: [{ step, time, why }] } });
/** Kinora's cursor on the timeline. */
const kinoraCursor = (dock: Locator) => dock.locator("[data-kinora-cursor]");

test("the steps you chat about reach Kinora as chips; with Ask before on its change waits as a card with a preview on the timeline, Reject leaves the motion, Accept makes it, and Undo takes it back", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const { dock } = await acceptedOnTimeline(page);
  // A button while you may change the cycle, plain words while Kinora's change waits.
  const cycleTime = dock.getByLabel("Cycle time");
  await stepBars(dock).nth(1).click();
  await page.getByRole("region", { name: "Step: Stopper 1 to 25 mm" }).getByRole("button", { name: "Chat with Kinora" }).click();
  // The step's card stays in front, and the bar at the foot opens wide with the step as a chip.
  const motion = card(page);
  const chips = bar(page).getByRole("list", { name: "Chosen for the message" });
  await expect(chips).toHaveText("Stopper 1: Extends 0 \u2192 25 mm");

  await script([timeOf("lift", 0.3, "The pallet is light."), timeOf("lift", 0.2, "The cylinder is quick.")]);
  await hintBox(page).fill("Make it faster.");
  await sendButton(page).click();
  // Your message shows its chip, and the run is told which step, with its fields as they are now.
  await expect(steps(motion).getByRole("list", { name: "Chosen for the message" })).toHaveText("Stopper 1: Extends 0 \u2192 25 mm");
  await expect(chips).toHaveCount(0);

  // The change waits for you, and the timeline plays it meanwhile: the step see-through where it would be, its old place dashed.
  const asks = motion.getByRole("region", { name: "Kinora asks to change the motion" });
  await expect(asks).toContainText("Stopper 1: time 0.5 \u2192 0.3 s");
  await expect(asks).toContainText("Because the pallet is light.");
  await expect(dock.locator("[data-ghost]")).toHaveCount(1);
  await expect(dock.locator("[data-was]")).toHaveCount(1);
  await expect(cycleTime).toContainText("Cycle 0.7 s");
  const started = (await readFile(fakeRunRecord, "utf8")).trim().split("\n").map((record) => JSON.parse(record)).filter((record) => record.prompt !== undefined).at(-1);
  expect(started.prompt).toContain("The engineer chose this step on the timeline, and the message is about it. Change only it, with the step tools:");
  expect(started.prompt).toContain('"id": "lift"');

  await asks.getByRole("button", { name: "Reject" }).click();
  const changes = motion.getByRole("region", { name: "Kinora\u2019s change" });
  await expect(changes.first()).toContainText("You rejected it.");
  await expect(asks).toContainText("Stopper 1: time 0.5 \u2192 0.2 s");
  // An Accept that doesn't reach the builder says why, and you can send it again.
  await page.route("**/ai/runs/*/answer", (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: { code: "AI_RUN_NOT_FOUND", message: "The builder didn't get it." } }) }), { times: 1 });
  await asks.getByRole("button", { name: "Accept" }).click();
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "The builder didn't get it." })).toBeVisible();
  await asks.getByRole("button", { name: "Accept" }).click();
  await runDone(motion);
  await expect(cycleTime).toContainText("Cycle 0.6 s");
  await expect(dock.locator("[data-ghost]")).toHaveCount(0);
  await savedMotion((saved) => saved.steps[1].time === 0.2);

  // Undo in the chat takes back only that change.
  await changes.nth(1).getByRole("button", { name: "Undo this change" }).click();
  await expect(changes.nth(1)).toContainText("Undone.");
  await expect(cycleTime).toContainText("Cycle 0.9 s");
  await savedMotion((saved) => saved.steps[1].time === 0.5);
});

/** The card of Kinora's that waits over the timeline stands under the page's tabs, in the window, with all of its `kept` in sight. */
async function cardFits(page: Page, asks: Locator, kept: Locator[]) {
  const tabs = (await page.getByRole("navigation", { name: "Module pages" }).boundingBox())!;
  // It rises and the panels glide first.
  await expect.poll(async () => (await asks.boundingBox())!.y).toBeGreaterThanOrEqual(tabs.y + tabs.height);
  for (const one of kept) await expect(one).toBeInViewport({ ratio: 1 });
}

/** Send, beside the box for your own words, stands inside its question's card, as far from its side as the words are. */
async function sendInside(question: Locator) {
  const side = async (one: Locator) => {
    const box = (await one.boundingBox())!;
    return { left: box.x, right: box.x + box.width };
  };
  // Again and again while the card still slides in: its parts are measured one after the other.
  await expect(async () => {
    const [around, own, send] = await Promise.all([question, question.getByRole("textbox"), question.getByRole("button", { name: /^Send/ })].map(side));
    expect(around!.right - send!.right).toBeCloseTo(own!.left - around!.left, 0);
  }).toPass({ timeout: 5000 });
}

test("a card of Kinora's with much in it stays under the page's tabs: its lines and a long question scroll, its title and its buttons stay in sight", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const { dock } = await acceptedOnTimeline(page);
  await page.setViewportSize({ width: 1100, height: 700 });
  const rounds = Array.from({ length: 12 }, (_, at) => ({ name: `r${at + 2}` }));
  const options = Array.from({ length: 12 }, (_, at) => `Station ${at + 1}, where the pallet waits until the one before it has left the lift`);
  await script([{ call: "change_steps", args: { repeat: { first: "run", last: "lift", rounds }, why: "Twelve more pallets." } }, { call: "ask_engineer", args: { question: "Which stations stop a pallet? ".repeat(6).trim(), options, several: true } }]);
  await hintBox(page).fill("Run it 12 more times.");
  await sendButton(page).click();
  const shut = card(page).getByRole("button", { name: "Close chat" });
  await shut.or(page.getByRole("region", { name: "Kinora asks to change the motion" })).first().waitFor();
  if (await shut.isVisible()) await shut.click();

  const asks = page.getByRole("region", { name: "Kinora asks to change the motion" });
  const accept = asks.getByRole("button", { name: "Accept" });
  await expect(asks).toContainText("and 14 more steps");
  await cardFits(page, asks, [asks.getByText("Kinora asks", { exact: true }), accept, asks.getByRole("button", { name: "Reject" })]);
  await asks.getByText("Because twelve more pallets.").scrollIntoViewIfNeeded();
  await cardFits(page, asks, [asks.getByText("Because twelve more pallets."), accept]);
  await accept.click();

  const question = page.getByRole("region", { name: "Kinora needs your answer" });
  await cardFits(page, question, [question.getByRole("textbox"), question.getByRole("button", { name: "Let Kinora decide" })]);
  await sendInside(question);
  // The same question in the chat, a slimmer card, keeps what you ticked.
  await question.getByRole("button", { name: "Station 12" }).click();
  await question.getByRole("button", { name: "Open chat" }).click();
  const inChat = card(page).getByRole("region", { name: "Kinora asks" });
  await sendInside(inChat);
  await inChat.getByRole("button", { name: /^Send/ }).click();
  await expect(inChat).toContainText("You: Station 12");
  await expect(dock).toBeVisible();
});

test("a message you edit is still about the step and the numbered group you chose for it", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const { dock } = await acceptedOnTimeline(page);
  await stepBars(dock).nth(1).click();
  await page.getByRole("region", { name: "Step: Stopper 1 to 25 mm" }).getByRole("button", { name: "Chat with Kinora" }).click();
  await hintBox(page).pressSequentially("Make @sto");
  await expect(page.getByRole("listbox", { name: "Parts and groups" }).getByRole("option").first()).toContainText("Stopper 1");
  await page.keyboard.press("Enter");
  await hintBox(page).pressSequentially("faster.");
  await script([{ say: "It is quick already." }]);
  await sendButton(page).click();
  const motion = card(page);
  await runDone(motion);

  await script([{ say: "Now it takes half the time." }]);
  const yours = steps(motion).getByRole("listitem").filter({ hasText: "faster." }).first();
  await yours.hover();
  await yours.getByRole("button", { name: "Edit" }).click();
  await motion.getByRole("textbox", { name: "Edit your message" }).fill("Make @1 twice as fast.");
  await motion.getByRole("button", { name: "Send the edited message" }).click();
  await expect(steps(motion)).toContainText("Now it takes half the time.", { timeout: 20_000 });
  await expect(steps(motion).getByRole("list", { name: "Chosen for the message" }).getByRole("listitem")).toHaveText(["Stopper 1: Extends 0 \u2192 25 mm", "1Stopper 1"]);
  await expect(steps(motion).getByRole("button", { name: "1: Stopper 1" })).toBeVisible();
  const started = (await readFile(fakeRunRecord, "utf8")).trim().split("\n").map((record) => JSON.parse(record)).filter((record) => record.prompt !== undefined).at(-1);
  expect(started.prompt).toContain('"id": "lift"');
  expect(started.prompt).toContain("- @1: Stopper 1 (stop1), a moving group");
  expect(started.prompt).toContain("Now: The engineer says: Make @1 twice as fast.");
});

test("Kinora changes how a group carries with change_group: the card names it, Accept saves it in motion.json, and Undo takes it back", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const { dock } = await acceptedOnTimeline(page);
  await script([{ call: "change_group", args: { id: "stop1", change: { carries: { from: 10, way: "pushes" } }, why: "The stopper pushes the pallet off." } }]);
  const motion = card(page);
  await hintBox(page).fill("The stopper pushes the pallet off.");
  await sendButton(page).click();

  const asks = motion.getByRole("region", { name: "Kinora asks to change the motion" });
  await expect(asks).toContainText("Stopper 1: pushes from 10 mm", { timeout: 20_000 });
  await expect(asks).toContainText("Because the stopper pushes the pallet off.");
  await asks.getByRole("button", { name: "Accept" }).click();
  await runDone(motion);
  await savedMotion((saved) => JSON.stringify(saved.groups.find((group) => group.id === "stop1")?.carries) === JSON.stringify({ from: 10, way: "pushes" }));
  // The stopper's card says so too.
  await stepBars(dock).nth(1).click();
  const carries = page.getByRole("region", { name: "Step: Stopper 1 to 25 mm" }).getByRole("radiogroup", { name: "Carries what stands on it" });
  await expect(carries.getByRole("radio", { checked: true })).toHaveText("Pushes");

  // The step's card and the chat share the right side: their names bring one or the other to the front.
  await rightPanel(page, "Chat").click();
  const change = motion.getByRole("region", { name: "Kinora\u2019s change" });
  await change.getByRole("button", { name: "Undo this change" }).click();
  await expect(change).toContainText("Undone.");
  await savedMotion((saved) => saved.groups.find((group) => group.id === "stop1")?.carries === undefined);
  await rightPanel(page, "Step").click();
  await expect(carries.getByRole("radio", { checked: true })).toHaveText("None");
});

test("Kinora gives a belt its speed, starts a stopper up and adds a pallet the drawing doesn't show: each card names it, the copy gets its own row and is drawn at its station, and Undo all takes it back", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const truth = JSON.parse(await readFile(conveyorTruth, "utf8"));
  const found = await proposal();
  const pallet = { id: "pallet-1", name: "Pallet 1", parts: truth.groups.pallet.filter((part: string) => part.startsWith(`${truth.pallets[0].path}/`)).map((part: string) => `${truth.name}/${part}`), evidence: "It rides the belt.", sure: "high", kind: "carried", on: "top" };
  // A place well beside the machine, so the copy that stands there widens the drawn model.
  const stations = [...found.stations, { name: "Beside", at: [2600, 900, 0] }];
  const dock = await proposedOnTimeline(page, { ...found, groups: [...found.groups, pallet], stations });
  await acceptAll(dock);
  const before = await stillModel(page);

  await script([
    { call: "change_group", args: { id: "top", change: { speed: 200 }, why: "The belt runs at 200 mm/s." } },
    { call: "change_group", args: { id: "stop1", change: { startsAt: 25 }, why: "The stopper is up as the cycle starts." } },
    { call: "change_group", args: { id: "pallet-1", change: { copies: [{ id: "pallet-9", name: "Pallet 9", at: "Beside" }] }, why: "The machine holds one more pallet." } },
  ]);
  const motion = card(page);
  await hintBox(page).fill("Make it like the real machine.");
  await sendButton(page).click();
  const asks = motion.getByRole("region", { name: "Kinora asks to change the motion" });
  for (const words of ["Top belt: runs at 200 mm/s", "Stopper 1: starts at 0 \u2192 25 mm", "Pallet 1: adds Pallet 9 at Beside"]) {
    // The first card waits for the two programs a run starts: the stand-in AI and its Python tool box.
    await expect(asks).toContainText(words, { timeout: 20_000 });
    await asks.getByRole("button", { name: "Accept" }).click();
  }
  await runDone(motion);
  await savedMotion((saved) => saved.belts[0].speed === 200 && saved.groups.find((group) => group.id === "stop1")?.startsAt === 25 && saved.groups.find((group) => group.id === "pallet-1")?.copies?.[0].id === "pallet-9");

  // The copy has its own row under Carried, and is drawn beside the machine: the model is wider now.
  await expect(dock.getByRole("list").getByText("Pallet 9", { exact: true })).toBeVisible();
  await expect.poll(async () => (await stillModel(page)).right - before.right).toBeGreaterThan(20);

  await motion.getByRole("button", { name: "Undo all of Kinora\u2019s changes" }).click();
  await savedMotion((saved) => saved.belts[0].speed === undefined && saved.groups.every((group) => group.startsAt === undefined && group.copies === undefined));
  await expect(dock.getByRole("list").getByText("Pallet 9", { exact: true })).toHaveCount(0);
  await expect.poll(async () => drift(await stillModel(page), before)).toBeLessThan(3);
});

test("with Ask before off Kinora's changes go in at once, its cursor acts them out until Escape skips it, and Undo all refuses while your own edit would be lost", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await changeSettings({ askBeforeChange: false });
  const { dock, cycleTime } = await acceptedOnTimeline(page);
  await script([timeOf("lift", 0.3, "The pallet is light."), timeOf("run", 0.3, "The belt is quick.")]);
  const motion = card(page);
  await hintBox(motion).fill("Make the cycle faster.");
  await sendButton(motion).click();

  const cursor = kinoraCursor(dock);
  await expect(cursor).toBeVisible();
  await expect(cursor).toContainText("Kinora");
  await page.keyboard.press("Escape");
  await expect(cursor).toHaveCount(0);
  // Escape skipped the cursor, not the chat.
  await expect(motion).toBeVisible();
  await runDone(motion);
  const changes = motion.getByRole("region", { name: "Kinora\u2019s change" });
  await expect(changes).toHaveCount(2);
  await expect(changes.first()).toContainText("Stopper 1: time 0.5 \u2192 0.3 s");
  await expect(cycleTime).toContainText("Cycle 0.6 s");
  await savedMotion((saved) => saved.steps[0].time === 0.3 && saved.steps[1].time === 0.3);

  // Your own edit of the belt's step after Kinora's: Undo all refuses, in words, so your edit is never lost.
  await stepBars(dock).nth(0).click();
  const belt = page.getByRole("region", { name: "Step: Top belt runs" });
  await belt.getByRole("textbox", { name: "Time", exact: true }).fill("0.35");
  await belt.getByRole("textbox", { name: "Time", exact: true }).press("Enter");
  await savedMotion((saved) => saved.steps[0].time === 0.35);
  await rightPanel(page, "Chat").click();
  const undoAll = motion.getByRole("button", { name: "Undo all of Kinora\u2019s changes" });
  await undoAll.click();
  await expect(page.getByText(/^Not undone: Top belt changed after Kinora.s change/)).toBeVisible();
  await savedMotion((saved) => saved.steps[0].time === 0.35 && saved.steps[1].time === 0.3);

  // Undo your edit, and Undo all takes back both of Kinora's changes, and only those.
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await savedMotion((saved) => saved.steps[0].time === 0.3);
  await undoAll.click();
  await expect(cycleTime).toContainText("Cycle 0.9 s");
  await savedMotion((saved) => saved.steps[0].time === 0.4 && saved.steps[1].time === 0.5);
  await expect(changes.first()).toContainText("Undone.");
});

test("each of Kinora's changes is its own Undo, also two that land together: Undo takes back the last, then the one before", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await changeSettings({ askBeforeChange: false });
  const { cycleTime } = await acceptedOnTimeline(page);
  // Both in one turn, with nothing between them, so the page hears of them together.
  await script([{ together: [timeOf("lift", 0.3, "The pallet is light."), timeOf("run", 0.3, "The belt is quick.")] }]);
  const motion = card(page);
  await hintBox(motion).fill("Make the cycle faster.");
  await sendButton(motion).click();
  // The turn before says "Done" already, so only the file tells when this one is over: an AI run may start slowly.
  await savedMotion((saved) => saved.steps[0].time === 0.3 && saved.steps[1].time === 0.3, 20_000);
  await expect(cycleTime).toContainText("Cycle 0.6 s");

  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await undo.click();
  const once = await savedMotion((saved) => saved.steps.some((step) => step.time !== 0.3));
  expect(once.steps.filter((step) => step.time === 0.3)).toHaveLength(1);
  await undo.click();
  await savedMotion((saved) => saved.steps[0].time === 0.4 && saved.steps[1].time === 0.5);
});

/**
 * The cycle accepted, and a chat about it: "Make it faster" set the stopper's step from 0.5 to 0.3 s, and "Faster still" to
 * 0.2 s, both at once. Gives the chat and what a rewind in it takes.
 */
async function chatToRewind(page: Page) {
  await changeSettings({ askBeforeChange: false });
  const { cycleTime } = await acceptedOnTimeline(page);
  const motion = card(page);
  const send = async (words: string, time: number) => {
    await script([timeOf("lift", time, "The pallet is light."), { say: `It takes ${time} s.` }]);
    await hintBox(motion).fill(words);
    await sendButton(motion).click();
    // The turn before says "Done" already, so Kinora's words of this one come first.
    await expect(steps(motion)).toContainText(`It takes ${time} s.`, { timeout: 20_000 });
    await runDone(motion);
    await stepTakes(time);
  };
  await send("Make it faster", 0.3);
  await send("Faster still", 0.2);
  const message = (words: string) => steps(motion).getByRole("listitem").filter({ has: page.getByText(words, { exact: true }) });
  return {
    motion,
    cycleTime,
    send,
    message,
    /** The line a rewind leaves in the chat, and its Undo. */
    rewound: steps(motion).getByRole("listitem").filter({ hasText: /^Rewound to/ }),
    undo: motion.getByRole("button", { name: /^Undo rewind to/ }),
    /** Opens **Rewind to here** of the message `words`, and gives its menu. */
    async menuOf(words: string) {
      await message(words).hover();
      await message(words).getByRole("button", { name: "Rewind to here" }).click();
      return page.getByRole("menu");
    },
  };
}

/** Waits until the stopper's step takes `time` seconds in motion.json. */
const stepTakes = (time: number) => savedMotion((saved) => saved.steps[1].time === time);

test("Rewind everything takes the machine and the chat back to before a message, and its Undo stays in the chat after a new message and a reload", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const { motion, cycleTime, send, message, rewound, undo, menuOf } = await chatToRewind(page);
  const menu = await menuOf("Make it faster");
  await expect(menu).toContainText("Your current work is saved first.");
  await menu.getByRole("menuitem", { name: "Rewind everything" }).click();
  await expect(rewound).toBeVisible();
  await stepTakes(0.5);
  await expect(cycleTime).toContainText("Cycle 0.9 s");
  await expect(message("Make it faster")).toHaveCount(0);
  await expect(message("Faster still")).toHaveCount(0);
  // The message stands in the box again, to send it in other words.
  await expect(hintBox(motion)).toHaveValue("Make it faster");

  await send("Make it slower", 1);
  await expect(cycleTime).toContainText("Cycle 1.4 s");
  await expect(undo).toHaveText("Undo rewind");
  // The change's Undo stands on the middle of its line, and leaves the reason right under it.
  const change = motion.getByRole("region", { name: "Kinora\u2019s change" });
  const [line, reason, button] = await Promise.all([change.getByRole("listitem"), change.getByText("Because the pallet is light."), change.getByRole("button", { name: "Undo this change" })].map((part) => part.boundingBox()));
  expect(Math.abs(button!.y + button!.height / 2 - (line!.y + line!.height / 2))).toBeLessThan(1);
  expect(reason!.y - (line!.y + line!.height)).toBeLessThan(4);
  // Still one chat, and the window that deletes it says what goes with it.
  await motion.getByRole("button", { name: "Past chats" }).click();
  const history = motion.getByRole("region", { name: "Past chats" });
  await expect(history.getByRole("listitem")).toHaveCount(1);
  await history.getByRole("button", { name: /^Delete chat/ }).click();
  const ask = page.getByRole("dialog", { name: "Delete this chat?" });
  await expect(ask).toContainText("Its rewinds can't be undone any more.");
  await ask.getByRole("button", { name: "Cancel" }).click();

  await page.reload();
  await hintBox(page).click();
  await bar(page).getByRole("button", { name: "Open chat" }).click();
  await expect(message("Make it slower")).toBeVisible();
  await undo.press("Enter");
  await expect(rewound).toHaveCount(0);
  await stepTakes(0.2);
  await expect(cycleTime).toContainText("Cycle 0.6 s");
  for (const words of ["Make it faster", "Faster still", "Make it slower"]) await expect(message(words)).toHaveCount(1);
});

test("Rewind, keep the chat takes back only the machine, says how many edits by hand go too, and its Undo brings all of it back", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const { motion, cycleTime, message, rewound, undo, menuOf } = await chatToRewind(page);
  await stopperTakesOneSecond(page);
  await stepTakes(1);
  await rightPanel(page, "Chat").click();
  const menu = await menuOf("Faster still");
  await expect(menu).toContainText("This also undoes 1 edit made by hand. Your current work is saved first.");
  await menu.getByRole("menuitem", { name: "Rewind, keep the chat" }).click();
  await expect(rewound).toBeVisible();
  await stepTakes(0.3);
  await expect(cycleTime).toContainText("Cycle 0.7 s");
  // Every message stays, and the change that went says so.
  await expect(message("Faster still")).toBeVisible();
  const changes = motion.getByRole("region", { name: "Kinora\u2019s change" });
  await expect(changes.nth(1)).toContainText("Undone.");
  await expect(changes.nth(0)).not.toContainText("Undone.");
  await expect(hintBox(motion)).toHaveValue("");

  await undo.click();
  await expect(rewound).toHaveCount(0);
  await stepTakes(1);
  await expect(cycleTime).toContainText("Cycle 1.4 s");
  await expect(changes.nth(1)).not.toContainText("Undone.");
});

test("a message from before Kinemate kept rewind points has Rewind to here switched off, and its tooltip says why", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const motion = await twoChats(page);
  // The first chat as an older Kinemate wrote it: no machine beside its message.
  const chats = path.join(testHome, "chats", line.workspace.id, "infeed");
  for (const name of (await readdir(chats)).filter((name) => name.endsWith(".jsonl"))) {
    const text = await readFile(path.join(chats, name), "utf8");
    if (!text.includes('"Belt"')) continue;
    const older = text.split("\n").map((event) => (event.includes('"type":"turn"') ? JSON.stringify({ ...JSON.parse(event), point: undefined }) : event));
    expect(older.join("\n")).not.toBe(text);
    await writeFile(path.join(chats, name), older.join("\n"));
  }
  await motion.getByRole("button", { name: "Past chats" }).click();
  await motion.getByRole("region", { name: "Past chats" }).getByRole("button", { name: /^Detect motion: Belt/ }).click();
  await motion.getByRole("button", { name: "Continue" }).click();
  const sent = steps(motion).getByRole("listitem").filter({ hasText: "Detect motion: Belt" });
  await sent.hover();
  await expect(sent.getByRole("button", { name: "Edit" })).toBeVisible();
  await expect(sent.getByRole("button", { name: "Rewind to here" })).toHaveCount(0);
  const off = sent.getByRole("button", { name: "No rewind point for this message" });
  await expect(off).toBeDisabled();
  await off.hover();
  await expect(page.locator('[data-slot="tooltip-content"]')).toHaveText("No rewind point for this message");
});

test("a rewind shows in your other window at once, which can only take it back once it builds", { tag: ["@motion", "@chat", "@teamwork"] }, async ({ page, context }) => {
  const { menuOf, rewound } = await chatToRewind(page);
  const other = await context.newPage();
  await other.goto(motionUrl());
  const theirCycle = other.getByRole("region", { name: "Timeline" }).getByLabel("Cycle time");
  await expect(theirCycle).toContainText("Cycle 0.6 s", { timeout: 30_000 });
  // A window that doesn't build opens its chat with this button.
  await other.getByRole("button", { name: "View detected motion" }).click();
  const theirs = steps(card(other));
  const theirMessage = theirs.getByRole("listitem").filter({ hasText: "Faster still" });
  await theirMessage.hover();
  await expect(theirMessage.getByRole("button", { name: "Copy" })).toBeVisible();
  await expect(theirMessage.getByRole("button", { name: "Rewind to here" })).toHaveCount(0);

  await (await menuOf("Faster still")).getByRole("menuitem", { name: "Rewind everything" }).click();
  await expect(rewound).toBeVisible();
  await expect(theirs).toContainText(/Rewound to/, { timeout: 10_000 });
  await expect(theirMessage).toHaveCount(0);
  await expect(theirCycle).toContainText("Cycle 0.7 s", { timeout: 10_000 });
  const undo = card(other).getByRole("button", { name: /^Undo rewind to/ });
  await expect(undo).toHaveCount(0);

  await buildInThisWindow(other);
  await undo.click();
  await stepTakes(0.2);
  await expect(theirCycle).toContainText("Cycle 0.6 s");
  await expect(theirMessage).toBeVisible();
  // And back in the first window.
  await expect(rewound).toHaveCount(0, { timeout: 10_000 });
});

test("Kinora names parts to see through on a step: its card lists them with the reason, Accept turns them see-through while it plays; with less motion no cursor plays", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await changeSettings({ askBeforeChange: false });
  const { dock } = await acceptedOnTimeline(page);
  const [pulley] = await truthGroup("pulleyTop");
  await script([{ call: "propose_see_through", args: { step: "lift", parts: [pulley], why: "The pulley hides the rod." } }, timeOf("lift", 0.3, "The pallet is light."), { hang: true }]);
  const motion = card(page);
  await hintBox(motion).fill("I can't see the stopper.");
  await sendButton(motion).click();
  const changes = motion.getByRole("region", { name: "Kinora\u2019s change" });
  await expect(changes).toHaveCount(2);
  await expect(changes.first()).toContainText("Stopper 1: 1 part transparent during the step");
  await expect(kinoraCursor(dock)).toHaveCount(0);

  await stepBars(dock).nth(1).click();
  const glass = page.getByRole("region", { name: "Step: Stopper 1 to 25 mm" }).getByRole("region", { name: "Transparent during this step" });
  await expect(glass).toContainText("proposed");
  await expect(glass).toContainText("The pulley hides the rod.");
  await glass.getByRole("button", { name: "Accept" }).click();
  await expect(glass).toContainText("accepted");
  await savedMotion((saved) => (saved.steps[1] as { seeThrough?: { accepted: boolean } }).seeThrough?.accepted === true);
  // The step's start is chosen, so it plays now: the pulley turns see-through.
  await expect(preview(page)).toHaveAttribute("data-see-through", "1", { timeout: 10_000 });
});

test("/views asks Kinora for views: its card previews each one in 3D, a view that asks for a cut cuts the machine, Add saves it with its parts and a key, Undo takes it out, and Add all saves the rest", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const [stopper, pulleys] = await Promise.all([truthGroup("stop1"), truthGroup("pulleyTop")]);
  const views = [
    // The conveyor is drawn with Y up.
    { name: "Stopper", parts: stopper, from: [1, 1, -1] },
    { name: "Top pulleys", parts: pulleys, from: [0, 1, 0] },
    // This one cuts away what stands between its side and the stopper.
    { name: "Stopper from the side", parts: stopper, from: [-1, 0, 0], cut: true },
  ];
  await script([{ call: "suggest_views", args: { views } }, { say: "Three views to start with." }]);
  await onMotion(page);
  const motion = card(page);
  const whole = await stillModel(page);
  await hintBox(page).fill("/views");
  await page.getByRole("listbox", { name: "Commands" }).getByRole("option", { name: /views/ }).click();
  await expect(hintBox(page)).toHaveValue(/^Suggest views/);
  await sendButton(page).click();
  const offer = motion.getByRole("region", { name: "Views Kinora suggests" });
  await expect(offer).toBeVisible();

  // A click on a name frames its parts, from its own side.
  await offer.getByRole("button", { name: "Stopper", exact: true }).click();
  await expect.poll(async () => drift((await stillModel(page))!, whole)).toBeGreaterThan(40);
  await expect(preview(page)).not.toHaveAttribute("data-cut");

  // A view that asks for a cut shows its mark, and cuts the machine while it is shown.
  await offer.getByRole("button", { name: "Stopper from the side with a section", exact: true }).click();
  await expect(preview(page)).toHaveAttribute("data-cut", "");
  await offer.getByRole("button", { name: "Stopper", exact: true }).click();
  await expect(preview(page)).not.toHaveAttribute("data-cut");

  const saved = async () => ((JSON.parse(await readFile(path.join(line.workspace.path, "modules", "infeed", "look.json"), "utf8").catch(() => "{}")).views ?? []) as { name: string; parts?: string[] }[]).map((view) => `${view.name}: ${view.parts?.length}`);
  await offer.getByRole("button", { name: "Add “Stopper” to saved views" }).click();
  await expect.poll(saved).toEqual([`Stopper: ${stopper.length}`]);
  await expect(offer.getByRole("listitem").first()).toContainText(/(⇧|Shift\+)1/);
  await offer.getByRole("button", { name: "Remove “Stopper” from saved views" }).click();
  await expect.poll(saved).toEqual([]);
  await offer.getByRole("button", { name: "Add all" }).click();
  await expect.poll(saved).toEqual([`Stopper: ${stopper.length}`, `Top pulleys: ${pulleys.length}`, `Stopper from the side: ${stopper.length}`]);
  await expect(offer.getByRole("button", { name: "Add all" })).toBeHidden();
  await expect(offer.getByRole("button", { name: /^Remove/ })).toHaveCount(3);
  // The cut is saved with its view, facing the side the view looks from.
  const cuts = JSON.parse(await readFile(path.join(line.workspace.path, "modules", "infeed", "look.json"), "utf8")).views.map((view: { cut?: { normal: number[] } }) => view.cut?.normal);
  expect(cuts).toEqual([undefined, undefined, [-1, 0, 0]]);
});

test("the camera's row shows a tour made from the motion: a change on a shot's card makes the tour yours, kept in look.json, and the menu of the tours sets the words' look and makes another one from the motion", { tag: ["@motion", "@look"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { dock, shots, shot, view, choose } = await onCameraRow(page);
  // The first loop holds three shots, and the full cycle at the end stands in the second.
  await expect(shots).toHaveCount(3);
  await expect(dock).toContainText("Generated from the motion");
  // Each shot shows its picture, drawn by the 3D view, also when you play the cycle at once.
  await dock.getByRole("button", { name: "Play", exact: true }).click();
  for (const at of [0, 1, 2]) await expect.poll(async () => (await coloursOf(shots.nth(at)))[0], { timeout: 15_000 }).toBeGreaterThan(50);
  await dock.getByRole("button", { name: "Pause", exact: true }).click();

  // A click on a shot opens its card and looks through its camera. A new title makes the tour the builder's own.
  await shots.first().click();
  await expect(view("Camera view")).toBeChecked();
  await expect(shot).toContainText("1 of 4, loop 1");
  // A right-click in the title is the system's, for Cut, Copy and Paste, not the panel's own menu.
  expect(await leftToSystem(shot.getByRole("textbox", { name: "Shot title" }))).toBe(true);
  await shot.getByRole("textbox", { name: "Shot title" }).fill("Opening");
  await shot.getByRole("textbox", { name: "Shot title" }).press("Enter");
  await expect.poll(async () => (await firstShot()).title).toBe("Opening");
  await expect(shots.first()).toHaveAccessibleName(/^Shot 1: Opening, Orbit, 0\.0 to 6\.0 s$/);
  // The panel shows its first and last pictures.
  await expect.poll(async () => (await coloursOf(shot)).filter((colours) => colours > 50).length).toBe(2);

  await shot.getByRole("group", { name: "Camera move" }).getByRole("button", { name: "Push in" }).click();
  await expect.poll(async () => (await firstShot()).move).toBe("push");
  // The way in: a cut is kept, and a glide, the usual way, is left out again.
  const wayIn = shot.getByRole("radiogroup", { name: "Transition into the shot" });
  await wayIn.getByRole("radio", { name: "Cut" }).click();
  await expect.poll(async () => (await firstShot()).transition).toBe("cut");
  await wayIn.getByRole("radio", { name: "Glide" }).click();
  await expect.poll(async () => Object.keys(await firstShot())).not.toContain("transition");

  await choose("Text style", "Caption");
  await expect.poll(async () => (await savedTour()).look).toBe("caption");
  await choose("New tour", "From the motion");
  await page.getByRole("textbox", { name: "New name for Tour 2" }).press("Enter");
  await expect.poll(savedTours).toEqual([expect.objectContaining({ look: "caption" }), { name: "Tour 2" }]);
  await expect(shots.first()).toHaveAccessibleName(/^Shot 1: Infeed, /);
});

test("a copy of the tour gets a name and shots of its own, becomes the main one, and comes back with Undo after you delete it", { tag: ["@motion"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { dock, shots, shot, choose } = await onCameraRow(page);
  const open = (name: string) => expect(dock.getByRole("button", { name: `Tours: ${name}`, exact: true })).toBeVisible();
  const kept = async () => (await savedTours()).map(({ name, shots }) => [name, shots?.[0]?.title]);
  await choose("New tour", "Copy of this tour");
  await page.getByRole("textbox", { name: "New name for Showcase tour 2" }).fill("Short clip");
  await page.keyboard.press("Enter");
  await open("Short clip");

  // Its first shot changes there only: the other tour is still the one made from the motion.
  await shots.first().click();
  await shot.getByRole("textbox", { name: "Shot title" }).fill("Opening");
  await shot.getByRole("textbox", { name: "Shot title" }).press("Enter");
  await expect.poll(kept).toEqual([[undefined, undefined], ["Short clip", "Opening"]]);
  await choose("Showcase tour");
  await expect(shots.first()).toHaveAccessibleName(/^Shot 1: Infeed, /);
  await choose("Short clip");
  await expect(shots.first()).toHaveAccessibleName(/^Shot 1: Opening, /);

  // The main one is open when you come back.
  await choose("Set as main");
  await expect.poll(kept).toEqual([["Short clip", "Opening"], [undefined, undefined]]);
  await page.reload();
  await open("Short clip");
  await expect(shots.first()).toHaveAccessibleName(/^Shot 1: Opening, /, { timeout: 30_000 });

  await choose("Delete…");
  const asks = page.getByRole("dialog", { name: "Delete Short clip?" });
  await expect(asks).toContainText("Showcase tour becomes the main tour.");
  await asks.getByRole("button", { name: "Delete tour" }).click();
  await open("Showcase tour");
  await expect.poll(kept).toEqual([]);
  await page.getByRole("button", { name: "Undo" }).click();
  await open("Short clip");
  await expect.poll(kept).toEqual([["Short clip", "Opening"], [undefined, undefined]]);
});

test("a new tour keeps the field for its name open, also after you opened another menu on the page", { tag: ["@motion"] }, async ({ page }) => {
  const { dock, choose } = await onCameraRow(page);
  // Its button is then the last thing that had the focus and is still there, once the menu of the tours gives way to the field.
  await page.getByRole("button", { name: "Building: you" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await choose("New tour", "Copy of this tour");
  await expect(page.getByRole("textbox", { name: "New name for Showcase tour 2" })).toBeFocused();
  await page.keyboard.type("Short clip");
  await page.keyboard.press("Enter");
  await expect(dock.getByRole("button", { name: "Tours: Short clip", exact: true })).toBeFocused();

  // A smaller menu you leave with a key still gives the focus back to its row.
  await page.keyboard.press("Enter");
  const row = page.getByRole("menuitem", { name: "New tour" });
  await row.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("menuitem", { name: "Copy of this tour" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(row).toBeFocused();
});

test("after the browser's Back the tour shows as it is saved, and the next change keeps the ones before it", { tag: ["@motion"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { shots, shot } = await onCameraRow(page);
  const titles = async () => (await savedTour()).shots?.map(({ title }) => title);
  const rename = async (at: number, title: string) => {
    await shots.nth(at).click();
    await shot.getByRole("textbox", { name: "Shot title" }).fill(title);
    await shot.getByRole("textbox", { name: "Shot title" }).press("Enter");
    await expect.poll(titles).toContain(title);
  };
  await rename(0, "Opening");

  await page.getByRole("navigation", { name: "Module pages" }).getByRole("link", { name: "Overview" }).click();
  await expect(ready(page)).toBeVisible();
  await page.goBack();
  await expect(shots.first()).toHaveAccessibleName(/^Shot 1: Opening,/, { timeout: 30_000 });
  await rename(1, "Middle");
  expect((await titles())?.slice(0, 2)).toEqual(["Opening", "Middle"]);
});

test("a shot's card sets what the shot looks through, a camera of its own from the view now, and the part that camera follows", { tag: ["@motion", "@look"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { shots, shot } = await onCameraRow(page);
  // The stopper's roller, chosen on the stage, is one more thing a camera can follow and look through.
  await (await stopperRoller(page)).click();
  const [, roller] = await truthGroup("stop1");
  await shots.first().click();

  // Whatever is in the way, then the part selected on the stage, then nothing again.
  await shot.getByRole("button", { name: /^More/ }).click();
  const glass = shot.getByRole("radiogroup", { name: "Parts the shot makes transparent" });
  await glass.getByRole("radio", { name: "Auto" }).click();
  await expect.poll(async () => (await firstShot()).seeThrough).toBe("auto");
  await glass.getByRole("radio", { name: "Selected" }).click();
  await expect.poll(async () => (await firstShot()).seeThrough).toEqual([roller]);
  await glass.getByRole("radio", { name: "Off" }).click();
  await expect.poll(async () => Object.keys(await firstShot())).not.toContain("seeThrough");

  // Set keeps where the camera stands now as the shot's own, in mm. It may follow a thing the cycle
  // moves, or a part inside one, and the shot frames itself again once that camera is taken off.
  await shot.getByRole("button", { name: "Set start to current view" }).click();
  await expect.poll(async () => (await firstShot()).camera?.start?.position.length).toBe(3);
  await shot.getByRole("group", { name: "Camera move" }).getByRole("button", { name: "Follow" }).click();
  await expect.poll(async () => (await firstShot()).camera?.follow).toBe(roller);
  await shot.getByRole("button", { name: "What the camera follows" }).click();
  await page.getByRole("menuitemradio", { name: "Stopper 1", exact: true }).click();
  await expect.poll(async () => (await firstShot()).camera?.follow).toBe("stop1");
  await expect(shots.first()).toHaveAccessibleName(/, Follow, /);
  await shot.getByRole("button", { name: "Reset framing" }).click();
  await expect.poll(async () => (await firstShot()).camera).toBeUndefined();
});

test("on the camera's row you add a shot where the film has none, drag it, pull its end, split it and delete it, and Undo brings it back", { tag: ["@motion"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { dock, line, shots, shot, film, view, seek } = await onCameraRow(page);
  // Shot 2 goes with the Delete key, and leaves a part that no shot shows.
  await shots.nth(1).click();
  await expect(shot).toContainText("2 of 4, loop 1");
  await page.keyboard.press("Delete");
  await expect(shots).toHaveCount(2);
  await expect(shot).toHaveCount(0);
  await expect(line.locator('[data-says="No shot here: the tour skips this part"]')).toHaveCount(1);
  await seek(0.5);
  await expect(film).toContainText("No shot here");
  await film.getByRole("button", { name: "Add shot" }).click();
  await expect(shots).toHaveCount(3);
  await expect(film).not.toContainText("No shot here");
  await expect(film.getByRole("heading", { name: "New shot" })).toBeVisible();
  const name = /^Shot 2: New shot, Hold, /;
  await expect(shots.nth(1)).toHaveAccessibleName(name);
  const span = async () => (await shots.nth(1).getAttribute("aria-label"))!.match(/([\d.]+) to ([\d.]+) s$/)!.slice(1).map(Number) as [number, number];
  const [from, to] = await span();
  expect(from).toBeCloseTo(12, 0);

  // Dragged two seconds to the left, it lasts as long as before. Its end, pulled back a second, makes it shorter.
  const second = ((await dock.getByRole("group", { name: "Ruler" }).boundingBox())!.width - 2 * PAD) / 24;
  const drag = async (at: number, by: number) => {
    const box = (await shots.nth(1).boundingBox())!;
    await page.mouse.move(box.x + at * box.width + (at === 1 ? -2 : 0), box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + at * box.width + (by * second) / 2, box.y + 10, { steps: 3 });
    await page.mouse.move(box.x + at * box.width + (at === 1 ? -2 : 0) + by * second, box.y + 10, { steps: 3 });
    await page.mouse.up();
  };
  await drag(0.5, -2);
  await expect.poll(async () => (await span())[0]).toBeCloseTo(from - 2, 0);
  const [early, late] = await span();
  expect(late - early).toBeCloseTo(to - from, 0);
  await drag(1, -1);
  await expect.poll(async () => (await span())[1]).toBeCloseTo(late - 1, 0);

  // Split at the playhead, from its menu, and Undo makes it one again.
  const [start, end] = await span();
  await seek((start + end) / 2 / 24);
  await shots.nth(1).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Split at the playhead" }).click();
  await expect(shots).toHaveCount(4);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(shots).toHaveCount(3);

  // The "+" adds one from the view you see, with the move you pick.
  await view("Free view").click();
  await shots.nth(1).click();
  await page.keyboard.press("Delete");
  await expect(shots).toHaveCount(2);
  await dock.getByRole("button", { name: "Add shot here" }).click();
  await page.getByRole("dialog", { name: "New shot" }).getByRole("button", { name: "Orbit" }).click();
  await expect(shots.nth(1)).toHaveAccessibleName(/^Shot 2: New shot, Orbit, /);
  await expect.poll(async () => (await savedTour()).shots?.map(({ title }) => title)).toEqual(["Infeed", "New shot", "Stopper 1", "One full cycle"]);
});

test("a shot's camera walks over the floor: you drag its points, add one, say what it looks at and how high it is carried, and look through what it goes through", { tag: ["@motion"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { shots, shot, film, view } = await onCameraRow(page);
  const walkNow = async () => (await savedTour()).shots?.[1]?.camera;
  const pointsNow = async () => (await walkNow())?.points ?? [];
  await shots.nth(1).click();
  await shot.getByRole("group", { name: "Camera move" }).getByRole("button", { name: "Walk" }).click();
  // Its way is on the floor, so the stage goes to Free view.
  await expect(view("Free view")).toBeChecked();
  await expect(shots.nth(1)).toHaveAccessibleName(/, Walk, /);
  const point = (n: number) => page.getByRole("button", { name: `Point ${n} of the walk` });
  await expect(point(2)).toBeVisible();
  await expect.poll(async () => (await pointsNow()).length).toBe(2);

  const pull = async (from: Locator, x: number, y: number) => {
    const box = await stillBox(from);
    const [left, top] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(left, top);
    await page.mouse.down();
    await page.mouse.move(left + x, top + y, { steps: 4 });
    await page.mouse.up();
  };
  const first = await pointsNow();
  // It looks at the belt the shot is about.
  const [belt] = await truthGroup("pulleyTop");
  expect(first.map(({ looks }) => looks)).toEqual([belt, belt]);
  await pull(point(1), 30, 10);
  await expect.poll(async () => (await pointsNow())[0]!.at).not.toEqual(first[0]!.at);
  expect((await pointsNow())[1]).toEqual(first[1]);
  // The round between two points, pulled out, is one more point.
  await pull(page.getByRole("button", { name: "Add a point between 1 and 2" }), 25, 15);
  await expect.poll(async () => (await pointsNow()).length).toBe(3);

  // The keys move and delete the point you are at, and each Undo takes one of them back.
  const before = await walkNow();
  await point(2).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Delete");
  await expect(point(3)).toHaveCount(0);
  await expect(shots).toHaveCount(3);
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(walkNow).toEqual(before);
  // With the last point gone the keys go to the one before it. A walk keeps two points, and Delete there never takes the shot.
  await point(3).focus();
  await page.keyboard.press("Delete");
  await expect(point(3)).toHaveCount(0);
  await expect(point(2)).toBeFocused();
  await page.keyboard.press("Delete");
  await expect(point(2)).toBeVisible();
  await expect(shots).toHaveCount(3);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(walkNow).toEqual(before);

  await shot.getByRole("button", { name: "What the camera looks at from point 2" }).click();
  await page.getByRole("menuitemradio", { name: "Stopper 1", exact: true }).click();
  await expect.poll(async () => (await pointsNow())[1]!.looks).toBe("stop1");
  await shot.getByRole("textbox", { name: "Eye height" }).fill("1.8");
  await shot.getByRole("textbox", { name: "Eye height" }).press("Enter");
  await expect.poll(async () => (await walkNow())?.eye).toBe(1800);

  // A walk that ends on the far side of the line goes through it, until the shot looks through what it meets.
  await shot.getByRole("button", { name: "Remove point 2" }).click();
  await expect(point(3)).toHaveCount(0);
  const [from, to] = [await stillBox(point(1)), await stillBox(point(2))];
  await pull(point(2), to.x - from.x, to.y - from.y);
  const warning = shot.getByText(/^Goes through /);
  await expect(warning).toBeVisible({ timeout: 15_000 });
  await shot.getByRole("button", { name: "Make transparent" }).click();
  await expect(warning).toHaveCount(0);
  await expect.poll(async () => (await savedTour()).shots?.[1]?.seeThrough?.length).toBeGreaterThan(0);

  await shot.getByRole("button", { name: "Play shot" }).click();
  await expect(film).toBeVisible();
});

test("a part's menu and a group's row film it in a new shot: the camera follows what moves, or holds still on any part", { tag: ["@motion"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { dock, shots, shot, view, seek } = await onCameraRow(page);
  const [, roller] = await truthGroup("stop1");
  const newest = async (title: string) => (await savedTour()).shots?.find((one) => one.title === title);

  // From the parts tree: the shot has the part's name without its copy's number, and lets go of the part, so the film shows it unmarked.
  const part = await stopperRoller(page);
  await part.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Follow in a new shot" }).click();
  await expect(shots).toHaveCount(4);
  await expect(view("Camera view")).toBeChecked();
  await expect(shot.getByRole("textbox", { name: "Shot title" })).toHaveValue("Stopper Roller");
  await expect.poll(async () => (await newest("Stopper Roller"))?.camera?.follow).toBe(roller);
  expect((await newest("Stopper Roller"))!.seeThrough).toBe("auto");
  await expect(page.getByRole("region", { name: "Selected part" })).toHaveCount(0);

  // From the group's row, later in the cycle.
  await seek(0.4);
  await dock.getByText("Stopper 1", { exact: true }).last().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Follow in a new shot" }).click();
  await expect(shots).toHaveCount(5);
  await expect.poll(async () => (await savedTour()).shots?.map(({ camera }) => camera?.follow)).toContain("stop1");

  // One that holds still.
  await seek(0.9);
  await view("Free view").click();
  await part.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Show in a new shot" }).click();
  await expect(shots).toHaveCount(6);
  await expect(shots.last()).toHaveAccessibleName(/: Stopper Roller, Hold, /);
  // It keeps what it is about, so that stays solid while the shot looks through what stands in front.
  await expect.poll(async () => (await savedTour()).shots?.find(({ title, camera }) => title === "Stopper Roller" && !camera?.follow)).toMatchObject({ parts: [roller], seeThrough: "auto" });
});

test("a shot that follows a thing keeps it in sight as you delete the step it starts with, and one Undo brings both back", { tag: ["@motion"] }, async ({ page }) => {
  // The stopper is up as the shot's step starts, and down at the start of the cycle.
  const found = await proposal();
  const [lift] = found.cycle;
  const cycle = [{ id: "run", do: "run", belt: "top", start: { first: true }, time: 8, why: "The pallet comes in." }, { ...lift, start: { after: "run" }, time: 8 }, { ...lift, id: "drop", to: 0, start: { after: "lift" }, time: 8 }];
  const dock = await proposedOnTimeline(page, { ...found, cycle });
  await acceptAll(dock);
  await card(page).getByRole("button", { name: "Close chat" }).click();
  await dock.getByText("Stopper 1", { exact: true }).last().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Follow in a new shot" }).click();
  await page.getByRole("region", { name: /^Shot: / }).getByRole("button", { name: "The step the shot starts with" }).click();
  await page.getByRole("menuitemradio", { name: /^Stopper 1 to 0 mm/ }).click();
  const camera = async () => (await savedTour()).shots?.find((shot) => shot.camera?.follow === "stop1" && shot.step === "drop")?.camera?.start?.position;
  await expect.poll(camera).toBeDefined();
  const [x, y, z] = (await camera())!;

  await stepBars(dock).and(page.getByRole("button", { name: /^Stopper 1 to 0 mm/ })).click();
  await page.keyboard.press("Delete");
  await savedMotion((motion) => motion.steps.length === 2);
  await expect.poll(camera).toEqual([x, y! - 25, z]);
  await page.getByRole("button", { name: "Undo" }).click();
  await savedMotion((motion) => motion.steps.length === 3);
  await expect.poll(camera).toEqual([x, y, z]);
});

/** Drags from the middle of `film`, `by` pixels to the side. */
async function dragOn(page: Page, film: Locator, by: number) {
  const { x, y, width, height } = await stillBox(film);
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 2 + by, y + height / 2 + 20, { steps: 4 });
  await page.mouse.up();
}

test("Camera view shows the film on the stage beside the parts: your hand on the view goes to Free view with a small picture and a way back, a shot plays alone, and S plays the whole tour", { tag: ["@motion"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { shots, shot, film, view, dock } = await onCameraRow(page);
  const tree = page.getByRole("region", { name: "Parts tree" });
  const cube = page.getByRole("group", { name: "View cube" });
  await expect(film).toHaveCount(0);
  await expect(cube).toBeVisible();
  await shots.nth(1).click();
  await expect(film.getByRole("heading", { name: "Top belt" })).toBeVisible();
  await expect(cube).toBeHidden();
  // The film's picture is 16:9, and no panel lies over it.
  const [picture, parts, beside, below] = await Promise.all([stillBox(film), stillBox(tree), stillBox(shot), stillBox(dock)]);
  expect(picture.width / picture.height).toBeCloseTo(16 / 9, 1);
  expect(picture.x).toBeGreaterThan(parts.x + parts.width);
  expect(picture.x + picture.width).toBeLessThan(beside.x);
  expect(picture.y + picture.height).toBeLessThan(below.y);

  // Your hand on the view takes it to Free view, from where the camera stood. The shot stays as it was.
  await dragOn(page, film, 80);
  await expect(view("Free view")).toBeChecked();
  const note = page.getByRole("status").filter({ hasText: "View moved." });
  await expect(note).toBeVisible();
  await expect(film).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Look through the camera" })).toBeVisible();
  expect((await savedTour()).shots).toBeUndefined();
  await note.getByRole("button", { name: "Back to camera" }).click();
  await expect(film).toBeVisible();
  await expect(note).toHaveCount(0);

  // The shot plays alone, from its start to its end, and stops there.
  const [start, end] = (await shots.nth(1).getAttribute("aria-label"))!.match(/([\d.]+) to ([\d.]+) s$/)!.slice(1).map(Number);
  await dock.getByRole("button", { name: /^Speed: / }).click();
  await page.getByRole("menuitemradio", { name: "2×" }).click();
  await shot.getByRole("button", { name: "Play shot" }).click();
  await expect(dock.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect(dock.getByRole("button", { name: "Play", exact: true })).toBeVisible({ timeout: (end - start) * 1000 + 5000 });
  expect(Number.parseFloat(await dock.getByLabel("Time in the cycle").innerText())).toBeCloseTo(end, 1);

  // The tour takes the whole stage, and gives Camera view back.
  await page.keyboard.press("s");
  const tour = page.getByRole("region", { name: "Showcase tour" });
  await expect(tour.getByRole("heading", { name: "Infeed" })).toBeVisible();
  await expect(film).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(tour).toBeHidden();
  await expect(film).toBeVisible();
});

/** What the main tour hides in every shot, and what single shots hide, by their places in it. */
const hiddenInFilm = async () => {
  const { hides, shots = [] } = await savedTour();
  return { tour: hides ?? [], shots: Object.fromEntries(shots.flatMap((shot, at) => (shot.hides ? [[at + 1, shot.hides]] : []))) };
};
/** How many parts and sub-assemblies the film on the stage leaves out, the fasteners too. None while the stage shows what you hid for yourself. */
const leftOutOn = async (page: Page) => Number((await preview(page).getAttribute("data-film-hides")) ?? Number.NaN);

test("in Camera view H hides a part in the whole tour, or after a click only in the shot on screen; a reload keeps it, and Free view has hidden parts of its own", { tag: ["@motion"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { shots, view } = await onCameraRow(page);
  const [, roller] = await truthGroup("stop1");
  const part = await stopperRoller(page);
  const own = Number((await preview(page).getAttribute("data-hidden")) ?? 0);

  await shots.nth(1).click();
  const before = await leftOutOn(page);
  await part.click();
  await page.keyboard.press("h");
  const note = page.getByRole("status").filter({ hasText: "Hidden in the whole tour." });
  await expect(note).toBeVisible();
  await expect.poll(hiddenInFilm).toEqual({ tour: [roller], shots: {} });
  await expect.poll(() => leftOutOn(page)).toBe(before + 1);

  await note.getByRole("button", { name: "Only this shot" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Hidden in this shot." })).toBeVisible();
  await expect.poll(hiddenInFilm).toEqual({ tour: [], shots: { 2: [roller] } });
  await shots.first().click();
  await expect.poll(() => leftOutOn(page)).toBe(before);

  // Free view never had it hidden. What you hide there for yourself stays out of the film.
  await view("Free view").click();
  await expect.poll(() => leftOutOn(page)).toBeNaN();
  expect(Number((await preview(page).getAttribute("data-hidden")) ?? 0)).toBe(own);
  await part.click();
  await page.keyboard.press("h");
  await expect(preview(page)).toHaveAttribute("data-hidden", `${own + 1}`);

  await page.reload();
  await viewReady(preview(page));
  await expect(preview(page)).toHaveAttribute("data-hidden", `${own + 1}`);
  await shots.first().click();
  await expect.poll(() => leftOutOn(page)).toBe(before);
  await shots.nth(1).click();
  await expect.poll(() => leftOutOn(page)).toBe(before + 1);
  expect(await hiddenInFilm()).toEqual({ tour: [], shots: { 2: [roller] } });
});

test("Hide in tour in a part's menu hides it in the tour while you stay in Free view, and a teammate sees which parts are hidden and can't change them", { tag: ["@motion", "@teamwork"] }, async ({ page, browser }) => {
  const { view } = await onCameraRow(page);
  const [, roller] = await truthGroup("stop1");
  await (await stopperRoller(page)).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Hide in tour" }).click();
  await page.getByRole("menuitem", { name: /^Whole tour/ }).click();
  await expect(toastOf(page)).toContainText("Hidden in the whole tour.");
  await expect.poll(hiddenInFilm).toEqual({ tour: [roller], shots: {} });
  await expect(view("Free view")).toBeChecked();
  expect(await leftOutOn(page)).toBeNaN();

  // One 3D view at a time: without a graphics chip, each open one slows down the others.
  await page.goto("about:blank");
  const teammate = await teammateOnMotion(browser, line.workspace);
  await teammate.getByRole("button", { name: /^Shot 1: / }).click({ timeout: 30_000 });
  const hidden = teammate.getByRole("region", { name: /^Shot: / }).getByRole("region", { name: "Hidden" });
  await expect(hidden.getByRole("list", { name: "Whole tour" }).getByRole("listitem")).toHaveText("Stopper Roller:1");
  await expect(hidden.getByRole("button")).toHaveCount(0);
  await expect.poll(() => leftOutOn(teammate)).toBeGreaterThan(0);
  const leftOut = await leftOutOn(teammate);
  const part = await stopperRoller(teammate);
  await part.click();
  await expect(part).toHaveAttribute("aria-pressed", "true");
  await teammate.keyboard.press("h");
  await teammate.keyboard.press("Shift+H");
  expect(await leftOutOn(teammate)).toBe(leftOut);
  expect(await hiddenInFilm()).toEqual({ tour: [roller], shots: {} });
});

test("on Model the tour's button plays the tour on Motion, and the address forgets it asked", { tag: ["@motion", "@model"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await acceptedOnTimeline(page);
  await page.getByRole("navigation", { name: "Module pages" }).getByRole("link", { name: "Model" }).click();
  // Its whole address: Motion's starts the same, and its own tour button would be pressed.
  await page.waitForURL(/\/model$/);
  await playTourOnce(page, page.getByRole("button", { name: "Play tour" }));
  await expect(page).toHaveURL(/\/model\?view=motion(&|$)/);
  await expect(page).not.toHaveURL(/tour=/);
});

test("/tour asks Kinora for a tour: its card plays the tour from a shot, Use tour adds it to the tours in look.json, and Undo takes it away again", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const stopper = await truthGroup("stop1");
  const shots = [
    // The conveyor is drawn with Y up.
    { title: "The whole line", words: "Pallets ride the belt from end to end.", from: [1, 1, 1], move: "orbit", seconds: 5 },
    { title: "Stopper", words: "It holds each pallet at the station.", parts: stopper, from: [1, 1, -1], move: "push", seconds: 4 },
  ];
  await script([{ call: "suggest_tour", args: { shots } }, { say: "A short tour." }]);
  await onMotion(page);
  await hintBox(page).fill("/tour");
  await page.getByRole("listbox", { name: "Commands" }).getByRole("option", { name: /tour/ }).click();
  await expect(hintBox(page)).toHaveValue(/^Suggest a showcase tour/);
  await sendButton(page).click();
  const offer = card(page).getByRole("region", { name: "Tour Kinora suggests" });
  await expect(offer.getByRole("listitem")).toHaveText([/The whole line.*Orbit · 5 s/, /Stopper.*Push in · 4 s/]);

  // A click on a shot plays the tour, and Escape ends it, without keeping it.
  await playTourOnce(page, offer.getByRole("button", { name: "Play from “Stopper”" }));
  const kept = async () => (await savedTours()).map(({ name, shots }) => [name, shots?.map((shot) => shot.title)]);
  expect(await kept()).toEqual([]);

  await offer.getByRole("button", { name: "Use tour" }).click();
  await expect.poll(kept).toEqual([[undefined, undefined], ["Kinora\u2019s tour", ["The whole line", "Stopper"]]]);
  await expect(offer).toContainText("In use");
  await offer.getByRole("button", { name: "Remove the tour" }).click();
  await expect.poll(kept).toEqual([]);
  await expect(offer.getByRole("button", { name: "Use tour" })).toBeVisible();
});

/** Kinora's card with a change that waits for you, in the chat or over the bar, and one line in the chat for each change it made. */
const kinoraAsks = (page: Page) => page.getByRole("region", { name: "Kinora asks to change the tour" });
const kinoraChanges = (page: Page) => card(page).getByRole("region", { name: "Kinora\u2019s change" });
/** Opens the chat, if another panel stands in its place, and waits until Kinora is done. */
async function chatWhenDone(page: Page) {
  if (!(await card(page).isVisible())) await page.getByRole("button", { name: "Chat", exact: true }).click();
  await runDone(card(page));
}

/** The camera's row, with the second shot chosen and its film on the stage. */
async function onSecondShot(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const row = await onCameraRow(page);
  await row.shots.nth(1).click();
  await expect(row.film).toBeVisible();
  return row;
}

test("a quick look into Free view and back stays in Camera view: the camera drawn on the machine doesn't move the view any more as it goes", { tag: ["@motion"] }, async ({ page }) => {
  const { view } = await onSecondShot(page);
  // It brings itself into sight 0.4 s after Free view opens, and fades for 0.2 s: the clicks in between are the ones that count.
  for (const after of [250, 300, 350]) {
    await view("Free view").evaluate((free, { after }) => {
      const camera = [...free.closest('[role="radiogroup"]')!.querySelectorAll<HTMLElement>('[role="radio"]')].find((one) => one !== free)!;
      (free as HTMLElement).click();
      return new Promise<void>((done) => setTimeout(() => (camera.click(), done()), after));
    }, { after });
    // Longer than it would have waited.
    await page.waitForTimeout(500);
    await expect(view("Camera view")).toBeChecked();
    await expect(page.getByText("View moved.")).toBeHidden();
  }
});

test("back in Camera view right after a quick drag stays there, though the view would still glide on", { tag: ["@motion"] }, async ({ page }) => {
  const { film, view } = await onSecondShot(page);
  for (const by of [160, -160]) {
    await dragOn(page, film, by);
    await expect(view("Free view")).toBeChecked();
    await view("Camera view").evaluate((camera: HTMLElement) => camera.click());
    // Longer than the view takes to come to rest.
    await page.waitForTimeout(700);
    await expect(view("Camera view")).toBeChecked();
    await expect(page.getByText("View moved.")).toBeHidden();
  }
});

test("you chat about a shot from its card; Kinora's change waits: the film shows its shot or the one now, nothing of the tour can be changed meanwhile, Reject leaves the tour, Accept makes it yours, and Undo takes it back", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { dock, shots, shot, film, view } = await onCameraRow(page);
  const second = await shots.nth(1).getAttribute("aria-label");
  await shots.nth(1).click();
  await shot.getByRole("button", { name: "Chat with Kinora" }).click();
  await expect(bar(page).getByRole("list", { name: "Chosen for the message" })).toHaveText(/^Shot 2: /);
  const change = { shot: "shot-top", seconds: 5, why: "It is over sooner." };
  await script([{ call: "camera_line" }, { call: "change_shots", args: { changes: [change] } }, { call: "change_shots", args: { changes: [change] } }, { say: "Shot 2 is shorter now." }]);
  await hintBox(page).fill("Make it shorter.");
  await sendButton(page).click();

  // The change waits. The line shows it as a ghost, with its old length dashed, and the film shows Kinora's shot.
  await expect(kinoraAsks(page)).toContainText("Shot 2: shorter, 8 to 5 s");
  const started = (await readFile(fakeRunRecord, "utf8")).trim().split("\n").map((record) => JSON.parse(record)).filter((record) => record.prompt !== undefined).at(-1);
  expect(started.prompt).toContain('"id": "shot-top"');
  await expect(dock).toContainText("Kinora\u2019s change \u00b7 1 shot");
  await expect(shots.nth(1)).toHaveAccessibleName(/, Kinora\u2019s change$/);
  const versions = film.getByRole("radiogroup", { name: "Displayed tour" });
  await expect(versions.getByRole("radio", { name: "Kinora\u2019s" })).toBeChecked();

  // The chat you are in stays in front. The shot's panel comes with a click on the shot, and Kinora's card then stands over the bar.
  await expect(card(page)).toBeVisible();
  await shots.nth(1).click();
  await expect(card(page)).toBeHidden();

  // Neither the pointer nor the keyboard changes the shot now, and nothing is saved.
  await expect(shot).toContainText("Accept or reject Kinora\u2019s change first.");
  await expect(shot.getByRole("button", { name: "Push in" })).toBeDisabled();
  await expect(shot.getByRole("button", { name: "Delete shot" })).toBeDisabled();
  const wayIn = shot.getByRole("radiogroup", { name: "Transition into the shot" });
  await wayIn.getByRole("radio", { name: "Glide" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(wayIn.getByRole("radio", { name: "Glide" })).toBeChecked();
  await shots.nth(1).focus();
  await page.keyboard.press("Delete");
  await expect(shots.nth(1)).toHaveAccessibleName(/, Kinora\u2019s change$/);
  await expect(dock.getByRole("button", { name: "Add shot here" })).toBeDisabled();

  // The change opened by itself once: after the tour on the whole stage you are back where you were.
  await view("Free view").click();
  // The view cube steps aside for Kinora's card, which stands over its place.
  await expect(page.getByRole("group", { name: "View cube" })).toBeHidden();
  await page.keyboard.press("s");
  const tour = page.getByRole("region", { name: "Showcase tour" });
  await expect(tour).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tour).toBeHidden();
  await expect(view("Free view")).toBeChecked();
  await view("Camera view").click();

  // Current shows the tour as it is.
  await versions.getByRole("radio", { name: "Current" }).click();
  await expect(shots.nth(1)).toHaveAccessibleName(second!);
  expect(await savedTour()).toEqual({});

  // Rejected, the tour stays the one made from the motion. The next change shows as Kinora's again.
  await kinoraAsks(page).getByRole("button", { name: "Reject" }).click();
  await expect(kinoraAsks(page)).toBeVisible();
  await expect(versions.getByRole("radio", { name: "Kinora\u2019s" })).toBeChecked();
  expect(await savedTour()).toEqual({});
  await kinoraAsks(page).getByRole("button", { name: "Accept" }).click();
  await expect.poll(async () => (await savedTour()).shots?.map(({ seconds }) => seconds)[1]).toBe(5);
  await expect(versions).toHaveCount(0);
  await expect(shots.nth(1)).not.toHaveAccessibleName(/Kinora/);
  await expect(shot.getByRole("button", { name: "Push in" })).toBeEnabled();
  await expect(view("Camera view")).toBeChecked();

  // Undo brings back the tour made from the motion, as if Kinora never changed it.
  await chatWhenDone(page);
  await expect(kinoraChanges(page).first()).toContainText("You rejected it.");
  await kinoraChanges(page).last().getByRole("button", { name: "Undo this change" }).click();
  await expect.poll(savedTour).toEqual({});
  await expect(shots.nth(1)).toHaveAccessibleName(second!);
});

test("Kinora shortens two shots in one change, adds a walk whose way shows on the floor before you accept it, and takes a shot out; Undo all brings the tour made from the motion back", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { dock, shots, shot, view } = await onCameraRow(page);
  const names = () => shots.evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")));
  const before = await names();
  // The conveyor is drawn with Y up, so the floor is X and Z.
  const walk = { title: "Walk along the belt", start: 12, seconds: 3, camera: { eye: 1600, points: [{ at: [-1000, 0, 3000] }, { at: [1000, 0, 3000] }] } };
  await script([
    { call: "change_shots", args: { changes: ["whole", "shot-top"].map((id) => ({ shot: id, seconds: 4, why: "The start goes by faster." })) } },
    { call: "tour_guide" },
    { call: "add_shot", args: { shot: walk, why: "A visitor sees how long the line is." } },
    { call: "remove_shot", args: { shot: "shot-stop1", why: "The stopper is hard to see." } },
    { say: "Done." },
  ]);
  await hintBox(page).fill("Make the start faster, then walk along the belt.");
  await sendButton(page).click();

  // Several shots in one change: each has its row, and its ghost on the line.
  const accept = kinoraAsks(page).getByRole("button", { name: "Accept" });
  await expect(kinoraAsks(page)).toContainText("2 shots: shorter, 14 to 8 s");
  await expect(kinoraAsks(page).getByRole("listitem")).toHaveText([/^Shot 1.*6 to 4 s$/, /^Shot 2.*8 to 4 s$/]);
  await expect(dock.locator("[data-ghost]")).toHaveCount(2);
  await accept.click();

  // A new walk opens in Free view, its way on the floor. Its points can be moved once it is yours.
  await expect(kinoraAsks(page)).toContainText("New walk: Walk along the belt");
  await expect(kinoraAsks(page)).toContainText("2 m \u00b7 3 s \u00b7 1.6 m high");
  await expect(view("Free view")).toBeChecked();
  const point = page.getByRole("button", { name: "Point 1 of the walk" });
  await expect(point).toBeDisabled();
  // The change before can be undone once you answered this one.
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeDisabled();
  await accept.click();
  await expect(point).toBeEnabled();
  await expect.poll(async () => (await savedTour()).shots?.map(({ title }) => title)).toContain("Walk along the belt");

  await expect(kinoraAsks(page)).toContainText("Shot 4: removed");
  await accept.click();
  await expect.poll(async () => (await savedTour()).shots?.length).toBe(4);
  await expect(undo).toBeEnabled();

  await chatWhenDone(page);
  await card(page).getByRole("button", { name: "Undo all of Kinora\u2019s changes" }).click();
  await expect.poll(savedTour).toEqual({});
  await expect.poll(names).toEqual(before);
  await expect(shot).toHaveCount(0);
});

test("with Ask before off, two changes of Kinora's that come at once both stay, and the title you were typing meanwhile goes on its own shot", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await changeSettings({ askBeforeChange: false });
  const { shots, shot } = await onCameraRow(page);
  await shots.nth(2).click();
  // The page hears nothing of the run until both changes are in the file, as after a computer slept.
  let hear = () => {};
  const silence = new Promise<void>((resolve) => (hear = resolve));
  await page.route("**/ai/runs/current*", async (route) => {
    await silence;
    await route.continue();
  });
  const shorter = (id: string, seconds: number) => ({ call: "change_shots", args: { changes: [{ shot: id, seconds, why: "It goes by faster." }] } });
  await script([shorter("whole", 4), shorter("shot-top", 5), { say: "Both are shorter." }]);
  await hintBox(page).fill("Make the first two shorter.");
  await sendButton(page).click();
  // Your message opened the chat over the shot's panel.
  await expect(card(page)).toBeVisible();
  await shots.nth(2).click();
  const title = shot.getByRole("textbox", { name: "Shot title" });
  await title.fill("Mine");
  const seconds = async () => (await savedTour()).shots?.slice(0, 2).map((one) => one.seconds);
  await expect.poll(seconds).toEqual([4, 5]);
  const before = await shots.nth(1).getAttribute("aria-label");
  hear();
  await expect(shots.nth(1)).not.toHaveAccessibleName(before!);
  await title.press("Enter");
  await expect.poll(async () => (await savedTour()).shots?.map((one) => one.title)[2]).toBe("Mine");
  expect(await seconds()).toEqual([4, 5]);
  await chatWhenDone(page);
  await expect(kinoraChanges(page)).toHaveCount(2);

  // Undone one by one, in the order they were made, only your title is left.
  for (const change of [0, 1]) await kinoraChanges(page).nth(change).getByRole("button", { name: "Undo this change" }).click();
  await expect.poll(seconds).toEqual([6, 8]);
  expect((await savedTour()).shots?.[2]?.title).toBe("Mine");
});

test("a belt's row menu sets its arrow to stops, never or always, for everyone, in look.json", { tag: ["@motion", "@look"] }, async ({ page }) => {
  const { dock } = await acceptedOnTimeline(page);
  const motion = JSON.parse(await readFile(path.join(line.workspace.path, "modules", "infeed", "motion.json"), "utf8"));
  const belt = motion.belts[0].id as string;
  const arrows = async () => JSON.parse(await readFile(path.join(line.workspace.path, "modules", "infeed", "look.json"), "utf8").catch(() => "{}")).arrows ?? {};
  const row = dock.getByRole("list", { name: "Rows" }).getByRole("listitem").filter({ hasText: "Top belt" });
  const choose = async (show: string) => {
    await row.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Arrow" }).click();
    await page.getByRole("menuitem", { name: show }).click();
  };

  await choose("Never");
  await expect.poll(arrows).toEqual({ [belt]: "never" });
  await choose("Stops");
  await expect.poll(arrows).toEqual({ [belt]: "stops" });
  // Always is the rule for a belt: its choice goes.
  await choose("Always");
  await expect.poll(arrows).toEqual({});
});

test("you add a step on a row with none, its card says which way it goes, Delete takes it away and Undo brings it back", { tag: ["@motion"] }, async ({ page }) => {
  const { dock, cycleTime } = await acceptedOnTimeline(page);
  const lanes = dock.getByRole("group", { name: "Steps on the timeline" });
  const bars = lanes.getByRole("button", { name: /^Stopper 1/ });
  const card = page.getByRole("region", { name: "Step: Stopper 1 to 25 mm" });

  // The Delete key takes the chosen step away. Its row stays, empty, because the stopper still moves.
  await bars.click();
  await expect(card).toBeVisible();
  await expect(dock.getByLabel("Time in the cycle")).toHaveText("0.40 / 0.9 s");
  await page.keyboard.press("Delete");
  await expect(bars).toHaveCount(0);
  await expect(card).toHaveCount(0);
  await expect(cycleTime).toContainText("Cycle 0.4 s");
  await savedMotion((motion) => motion.steps.length === 1);

  // On the empty row, the "+" at the playhead adds a step: the stopper is down, so it goes up, after the belt.
  const name = (await dock.getByRole("list").getByText("Stopper 1", { exact: true }).boundingBox())!;
  const box = (await lanes.boundingBox())!;
  await page.mouse.move(box.x + box.width - 40, name.y + name.height / 2);
  await lanes.getByRole("button", { name: "Add a step for Stopper 1 here" }).click();
  await expect(bars).toHaveCount(1);
  await expect(card.getByText("0 \u2192 25 mm")).toBeVisible();
  await expect(cycleTime).toContainText("Cycle 0.9 s");
  await savedMotion((motion) => motion.steps.length === 2 && motion.steps[1].by === "you" && JSON.stringify(motion.steps[1].start) === JSON.stringify({ after: "run" }));

  // The trash in its card deletes it at once; Undo brings it back, the same step.
  await card.getByRole("button", { name: "Delete step" }).click();
  await expect(bars).toHaveCount(0);
  await expect(card).toHaveCount(0);
  await savedMotion((motion) => motion.steps.length === 1);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(bars).toHaveCount(1);
  await savedMotion((motion) => motion.steps.length === 2 && motion.steps[1].by === "you");
});

test("a pallet has its own row that says who holds it: the pop-up, then the belt it is left on; the pop-up's card says from where it carries, and a pass you add sends the pallet away, fading where it stands", { tag: ["@motion"] }, async ({ page }) => {
  // The conveyor is drawn with its pop-up up and pallet 1 on it, 10 mm of free travel under the pallet.
  const truth = JSON.parse(await readFile(conveyorTruth, "utf8"));
  const paths = (parts: string[]) => parts.map((part) => `${truth.name}/${part}`);
  const lift = truth.motions.find((motion: { group: string }) => motion.group === "popup");
  const found = await proposal();
  const groups = [
    { id: "popup", name: "Pop-up", parts: paths(truth.groups.popup), evidence: "It lifts the pallet.", sure: "high", kind: "slide", axis: [0, 1, 0], travel: lift.stroke, modelledAt: lift.modelledAt, carries: { from: lift.freeTravel } },
    { id: "pallet-1", name: "Pallet 1", parts: paths(truth.groups.pallet.filter((part: string) => part.startsWith(`${truth.pallets[0].path}/`))), evidence: "It rides the belt.", sure: "high", kind: "carried", on: "top" },
  ];
  const stations = [{ name: "Station 3", at: [0, 900, 0] }, { name: "Way out", at: [-1200, 900, 0] }];
  const cycle = [
    { id: "lower", do: "move", group: "popup", to: 0, start: { first: true }, time: 0.8, why: "It sets the pallet down." },
    { id: "run", do: "run", belt: "top", start: { after: "lower" }, time: 1, why: "The pallet goes on." },
  ];
  const dock = await proposedOnTimeline(page, { belts: found.belts, groups, stations, cycle });
  await acceptAll(dock);

  // The pallet's row, under Carried, names who holds it: the pop-up as drawn, then the belt it is set down on.
  const lanes = dock.getByRole("group", { name: "Steps on the timeline" });
  await expect(dock.getByRole("list").getByText("Carried", { exact: true })).toBeVisible();
  const [byPopup, byBelt] = ["popup", "top"].map((holder) => lanes.locator(`[data-held="${holder}"]`));
  await expect(byPopup).toHaveText("Pop-up");
  await expect(byBelt).toHaveText("Top belt");
  // The belt takes it while the pop-up still goes down: before the pop-up's bar ends.
  const lower = lanes.getByRole("button", { name: /^Pop-up/ });
  const [handOver, bar] = [(await byBelt.boundingBox())!, (await lower.boundingBox())!];
  expect(handOver.x).toBeGreaterThan(bar.x + bar.width / 2);
  expect(handOver.x).toBeLessThan(bar.x + bar.width);

  // The pop-up's card says that it carries, and from where. A new meeting point is saved for the group.
  await lower.click();
  const card = page.getByRole("region", { name: "Step: Pop-up to 0 mm" });
  await expect(card.getByRole("radiogroup", { name: "Carries what stands on it" }).getByRole("radio", { checked: true })).toHaveText("Lifts");
  const meets = card.getByRole("textbox", { name: "Contact at" });
  await expect(meets).toHaveValue(String(lift.freeTravel));
  await meets.fill("40");
  await meets.press("Enter");
  await savedMotion((motion) => motion.groups.find((group) => group.id === "popup")?.carries?.from === 40);
  // Met half way up, the pallet is left half way down: the belt's name starts earlier on the row.
  await expect.poll(async () => (await byBelt.boundingBox())!.x).toBeLessThan(handOver.x - 4);
  // As a pusher it keeps its meeting point, and lets the pallet go the moment it goes back: the pop-up never holds it.
  const carries = card.getByRole("radiogroup", { name: "Carries what stands on it" });
  await carries.getByRole("radio", { name: "Pushes" }).click();
  await savedMotion((motion) => JSON.stringify(motion.groups.find((group) => group.id === "popup")?.carries) === JSON.stringify({ from: 40, way: "pushes" }));
  await expect(byPopup).toHaveCount(0);
  await carries.getByRole("radio", { name: "Lifts" }).click();
  await expect(byPopup).toHaveText("Pop-up");

  // The "+" on the pallet's row adds a pass at the playhead, the cycle's start: the pop-up holds it then, so it passes to the belt.
  const name = (await dock.getByRole("list").getByText("Pallet 1", { exact: true }).boundingBox())!;
  const box = (await lanes.boundingBox())!;
  await page.mouse.move(box.x + box.width - 40, name.y + name.height / 2);
  await lanes.getByRole("button", { name: "Add a step for Pallet 1 here" }).click();
  const pass = page.getByRole("region", { name: "Step: Pallet 1 passes to Top belt" });
  await expect(pass).toBeVisible();
  await savedMotion((motion) => motion.steps.length === 3 && motion.steps[2].do === "pass" && motion.steps[2].to === "top" && motion.steps[2].by === "you");

  // Passed to "Away", it leaves the machine: the card and its bar say so, and no station is asked for.
  await pass.getByRole("button", { name: "Passes to", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "Away" }).click();
  const leaves = page.getByRole("region", { name: "Step: Pallet 1 leaves" });
  await expect(leaves).toBeVisible();
  await expect(leaves.getByRole("button", { name: "Appears at", exact: true })).toHaveCount(0);
  const away = lanes.getByRole("button", { name: /^Pallet 1 leaves/ });
  await expect(away).toBeVisible();
  await savedMotion((motion) => motion.steps[2].to === "away");

  // Half way through the pass the pallet fades where it stands, and once gone nothing of it is drawn.
  const [span, ruler] = [(await away.boundingBox())!, (await dock.getByRole("group", { name: "Ruler" }).boundingBox())!];
  await page.mouse.click(span.x + span.width / 2, ruler.y + ruler.height / 2);
  await expect(preview(page)).toHaveAttribute("data-fading", "1");
  await page.mouse.click(span.x + span.width + 20, ruler.y + ruler.height / 2);
  await expect(preview(page)).not.toHaveAttribute("data-fading");
});

test("Allow and Deny answer what Kinora asks to do", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await script([{ say: "I need a tool." }, { permission: "Bash" }, { say: "Thank you." }, { permission: "Edit" }, { say: "I go on without it." }]);
  await onMotion(page);
  const motion = card(page);
  await startRun(page, "");

  const requests = motion.getByRole("region", { name: "Kinora asks first" });
  await expect(requests.first()).toContainText("Kinora asks first: Using Bash");
  await requests.first().getByRole("button", { name: "Allow" }).click();
  await expect(requests.first()).toContainText("You allowed it.");
  await expect(requests.nth(1)).toContainText("Kinora asks first: Using Edit");
  await requests.nth(1).getByRole("button", { name: "Deny" }).click();
  await expect(requests.nth(1)).toContainText("You denied it.");
  await expect(steps(motion)).toContainText("I go on without it.");
  await runDone(motion);

  // The stand-in heard both answers.
  const heard = (await readFile(fakeRunRecord, "utf8")).trim().split("\n").map((record) => JSON.parse(record));
  expect(heard.filter((record) => "permission" in record)).toEqual([{ permission: "allow" }, { permission: "deny" }]);
});

test("questions asked in one go are one card: you tick several, go back, and send them together", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await script([
    {
      call: "ask_engineer",
      args: {
        question: "How fast do the belts run?",
        options: ["200 mm/s", "100 mm/s"],
        recommended: ["200 mm/s"],
        more: [{ question: "Which stations stop a pallet?", options: ["Station 1", "Station 2", "Station 3"], several: true }, { question: "How long does the work take?" }],
      },
    },
    { say: "Thank you, I go on." },
  ]);
  await onMotion(page);
  await hintBox(page).click();
  await bar(page).getByRole("button", { name: "Open chat" }).click();
  const motion = card(page);
  await startRun(motion, "Detect motion");

  // Nothing goes on before an answer. A click on one of "pick one" marks it and goes on by itself.
  await expect(motion).toContainText("1 of 3");
  await expect(motion.getByRole("button", { name: "Next" })).toBeDisabled();
  await expect(motion.getByRole("button", { name: /200 mm\/s/ })).toContainText("Recommended");
  await motion.getByRole("button", { name: /100 mm\/s/ }).click();
  await expect(motion).toContainText("2 of 3");
  await motion.getByRole("button", { name: "Station 1" }).click();
  await motion.getByRole("button", { name: "Station 3" }).click();

  // Back: the first answer is still marked and can change. The ticks of the second stay.
  await motion.getByRole("button", { name: "Back" }).click();
  await expect(motion.getByRole("button", { name: /100 mm\/s/ })).toHaveAttribute("aria-pressed", "true");
  await motion.getByRole("button", { name: /200 mm\/s/ }).click();
  await expect(motion.getByRole("button", { name: "Station 3" })).toHaveAttribute("aria-pressed", "true");
  await motion.getByRole("button", { name: "Next" }).click();

  // Shut the chat: the dock's card is at the same question. Skipped, it may be sent.
  await expect(motion).toContainText("3 of 3");
  await motion.getByRole("button", { name: "Close chat" }).click();
  const ask = page.getByRole("region", { name: "Kinora needs your answer" });
  await expect(ask).toContainText("3 of 3");
  await expect(ask.getByRole("button", { name: "Send answers" })).toBeDisabled();
  await ask.getByRole("button", { name: "Skip" }).click();
  await ask.getByRole("button", { name: "Send answers" }).click();
  await expect(ask).toBeHidden();

  await page.getByRole("button", { name: /^Kinora/ }).first().click();
  await expect(steps(motion)).toContainText("You: 200 mm/s");
  await expect(steps(motion)).toContainText("You: Station 1; Station 3");
  await expect(steps(motion)).toContainText("Thank you, I go on.");
});

test("a question you left when you stopped Kinora is closed, and the next one, also in a new chat, has none of its ticks", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await script([{ call: "ask_engineer", args: { question: "Which stations stop a pallet?", options: ["Station 1", "Station 2"], several: true } }, { say: "Thank you, I go on." }]);
  await onMotion(page);
  const motion = card(page);
  const asks = motion.getByRole("region", { name: "Kinora asks", exact: true });
  /** Ticks an answer to the newest question, then stops Kinora before it is sent. */
  const leave = async () => {
    await asks.last().getByRole("button", { name: "Station 1" }).click();
    await expect(asks.last().getByRole("button", { name: "Send answer" })).toBeEnabled();
    await motion.getByRole("button", { name: "Stop", exact: true }).click();
    await expect(footer(motion)).toContainText("Stopped by you");
  };
  await startRun(page, "");
  await expect(asks).toHaveCount(1, { timeout: 20_000 });
  await leave();

  await hintBox(motion).fill("Ask me again.");
  await sendButton(motion).click();
  await expect(asks).toHaveCount(2);
  await expect.soft(asks.first()).toContainText("No answer: the run ended first.");
  await expect.soft(asks.first().getByRole("button")).toHaveCount(0);
  await expect.soft(asks.last().getByRole("button", { name: "Station 1" })).toHaveAttribute("aria-pressed", "false");
  await leave();

  await motion.getByRole("button", { name: "New chat" }).click();
  await startRun(motion, "");
  await expect(asks).toHaveCount(1);
  await expect.soft(asks.getByRole("button", { name: "Station 1" })).toHaveAttribute("aria-pressed", "false");
  await asks.getByRole("button", { name: "Station 2" }).click();
  await asks.getByRole("button", { name: "Send answer" }).click();
  await expect(asks).toContainText("You: Station 2");
  await expect(steps(motion)).toContainText("Thank you, I go on.");
});

test("with the chat shut, what Kinora waits on rises from the dock as a stack: answer one, in your own words too, and the next comes forward", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  test.setTimeout(60_000);
  await script([
    { together: [{ call: "ask_engineer", args: { question: "Which way do the belts run?", options: ["Right to left", "Left to right"] } }, { permission: "Bash" }] },
    { say: "Thank you, I go on." },
  ]);
  await onMotion(page);
  const motion = card(page);
  await startRun(page, "");
  // The first run on a computer starts slowly.
  await expect(motion.getByRole("region", { name: "Kinora asks first" })).toBeVisible({ timeout: 20_000 });
  await motion.getByRole("button", { name: "Close chat" }).click();

  const ask = page.getByRole("region", { name: "Kinora needs your answer" });
  await expect(ask).toContainText("1 of 2");
  await expect(page.getByRole("button", { name: /^Kinora needs your answer/ })).toBeVisible();
  const first = await ask.textContent();
  const question = first?.includes("Which way do the belts run?");
  // Whichever came first is in front; answer it, and the other comes forward on its own. The
  // question takes your own words as well as its options.
  const ownWords = async () => {
    await ask.getByRole("textbox", { name: "Custom answer" }).fill("Right to left, seen from the motor");
    await ask.getByRole("button", { name: "Send your answer" }).click();
  };
  if (question) await ownWords();
  else await ask.getByRole("button", { name: "Allow" }).click();
  await expect(ask).not.toContainText("1 of 2");
  await expect(ask).toContainText(question ? "Kinora asks first: Using Bash" : "Which way do the belts run?");
  if (question) await ask.getByRole("button", { name: "Allow" }).click();
  else await ownWords();
  await expect(ask).toBeHidden();

  // Open the chat: both answers are in it, and Kinora went on.
  await page.getByRole("button", { name: /^Kinora/ }).first().click();
  await expect(steps(motion)).toContainText("You: Right to left, seen from the motor");
  await expect(steps(motion)).toContainText("You allowed it.");
  await expect(steps(motion)).toContainText("Thank you, I go on.");
});

test("Stop ends a run at once, and New chat starts an empty one", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await script([{ say: "I look around." }, { writes: "submit_proposal", pieces: 2, every: 100 }, { hang: true }]);
  await onMotion(page);
  const motion = card(page);
  await startRun(page, "");
  await expect(steps(motion)).toContainText("I look around.", { timeout: 20_000 });
  // No event comes while Kinora writes the input of a tool, so the line under the chat says it.
  await expect(steps(motion)).toContainText("Writing the motion");
  // A Stop that didn't reach Kinora says so, and you can press it again.
  await page.route("**/ai/runs/*", (route) => (route.request().method() === "DELETE" ? route.fulfill(refused("Kinemate doesn't answer.")) : route.fallback()));
  await motion.getByRole("button", { name: "Stop", exact: true }).click();
  const refusal = toastOf(page).filter({ hasText: "Kinemate doesn't answer." });
  await expect(refusal).toBeVisible();
  // The message lies over the button, so you close it to press Stop.
  await refusal.getByRole("button", { name: "Close" }).click();
  await expect(refusal).toBeHidden();
  await page.unroute("**/ai/runs/*");
  await motion.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(footer(motion)).toContainText("Stopped by you");

  await motion.getByRole("button", { name: "New chat" }).click();
  await expect(welcome(motion)).toBeVisible();
  await expect(steps(motion)).toHaveCount(0);
  await expect(findButton(motion)).toBeEnabled();
  // Shut, the chat put aside has no news: the dock waits for a new question.
  await motion.getByRole("button", { name: "Close chat" }).click();
  await expect(hintBox(page)).toBeVisible();
  await expect(page.getByRole("button", { name: /Kinora/ })).toHaveCount(0);
});

test("a message that can't be sent comes back with what you wrote meanwhile, an edited one stays in its box, and New chat waits until it is sent", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await script([{ say: "A short look." }]);
  await onMotion(page);
  const motion = card(page);
  const box = hintBox(motion);
  const problem = motion.getByRole("alert");
  await startRun(page, "Belt");
  await runDone(motion);

  let answer!: () => void;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/ai/runs", (route) => held.then(() => route.fulfill(refused("Kinora works in Outfeed."))), { times: 1 });
  await box.pressSequentially("Is @Pallet (SUB):6");
  await page.keyboard.press("Enter");
  await box.pressSequentially("heavy?");
  await sendButton(motion).click();
  await expect(box).toHaveValue("");
  await expect.soft(motion.getByRole("button", { name: "New chat" })).toHaveCount(0);
  await box.pressSequentially("Or @Pallet (SUB):5");
  await page.keyboard.press("Enter");
  answer();
  await expect(problem).toContainText("Kinora works in Outfeed.");
  await expect.soft(box).toHaveValue("Is @1 heavy?\nOr @2 ");
  await expect.soft(bar(motion).getByRole("list", { name: "Chosen for the message" }).getByRole("listitem")).toHaveText(["1Pallet (SUB):6", "2Pallet (SUB):5"]);

  // The chat is as it was, and so are the words you gave an old message.
  await page.route("**/ai/runs", (route) => route.fulfill(refused("Kinora works in Infeed.")), { times: 1 });
  const yours = steps(motion).getByRole("listitem").filter({ hasText: "Detect motion: Belt" });
  await yours.hover();
  await yours.getByRole("button", { name: "Edit" }).click();
  const edit = motion.getByRole("textbox", { name: "Edit your message" });
  await edit.fill("Only the top belt");
  await motion.getByRole("button", { name: "Send the edited message" }).click();
  await expect(problem).toContainText("Kinora works in Infeed.");
  await expect(steps(motion)).toContainText("A short look.");
  await expect(edit).toHaveValue("Only the top belt");
  await motion.getByRole("button", { name: "Send the edited message" }).click();
  await expect(steps(motion)).toContainText("Detect motion: Only the top belt");
  await runDone(motion);
  await expect(edit).toHaveCount(0);
});

test("the new words of an older message stay when a phone is turned, until you cancel, and never go to another chat", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await script([{ say: "A short look." }]);
  await onMotion(page);
  await startRun(page, "Belt");
  await runDone(card(page));
  const chat = steps(page.locator("body"));
  const edit = page.getByRole("textbox", { name: "Edit your message" });
  const startEdit = async (words: string) => {
    const yours = chat.getByRole("listitem").filter({ hasText: words });
    await yours.hover();
    await yours.getByRole("button", { name: "Edit" }).click();
  };
  // Upright the chat is a drawer, and across it is a panel.
  const drawer = page.getByRole("dialog", { name: "Chat" });
  const upright = () => page.setViewportSize({ width: 390, height: 844 });
  const across = () => page.setViewportSize({ width: 1280, height: 720 });
  await startEdit("Detect motion: Belt");
  await edit.fill("Only the top belt");
  await upright();
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(edit).toHaveValue("Only the top belt");
  await edit.pressSequentially(" runs");
  await across();
  await expect(drawer).toBeHidden();
  await expect(edit).toHaveValue("Only the top belt runs");

  // Cancelled, it stays shut.
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await upright();
  await expect(drawer).toContainText("A short look.");
  await expect(edit).toHaveCount(0);
  await across();
  await expect(drawer).toBeHidden();

  // Another chat has its own words.
  await startEdit("Detect motion: Belt");
  await edit.fill("Words of the first message");
  await card(page).getByRole("button", { name: "New chat" }).click();
  await startRun(page, "Lift");
  await runDone(card(page));
  await expect(chat).toContainText("Detect motion: Lift");
  await expect(edit).toHaveCount(0);
});

test("a message that takes the place of one you rewound has its own words, not those of an edit you left open there", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const { motion, send, message, rewound, menuOf } = await chatToRewind(page);
  await message("Faster still").hover();
  await message("Faster still").getByRole("button", { name: "Edit" }).click();
  const edit = motion.getByRole("textbox", { name: "Edit your message" });
  await edit.fill("Twice as fast");
  await (await menuOf("Make it faster")).getByRole("menuitem", { name: "Rewind everything" }).click();
  await expect(rewound).toBeVisible();
  await expect(edit).toHaveCount(0);
  await send("Make it slower", 1);
  await send("A little faster", 0.8);
  await expect(message("A little faster")).toBeVisible();
  await expect(edit).toHaveCount(0);
});

test("when Kinora's tools don't start, it says what to do, and Details says why", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await writeFile(fakeClaudeScript, JSON.stringify({ steps: [], noToolbox: true }));
  await onMotion(page);
  const motion = card(page);
  await startRun(page, "");
  const why = motion.getByRole("region", { name: "Why it stopped" });
  await expect(why).toContainText("Kinora's tools didn't start. Restart Kinemate.", { timeout: 20_000 });
  await why.getByRole("button", { name: "Details" }).click();
  const details = page.getByRole("dialog", { name: "Error details" });
  await expect(details).toContainText("The AI program said of the tool box: failed");
  await expect(details.getByRole("button", { name: "Report on GitHub" })).toHaveAttribute("href", /title=.*tools\+didn/);
});

test("what Kinemate's check sends back to Kinora stays calm, with the reason behind Why", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const wrong = await proposal();
  wrong.groups[0].parts = ["No such part"];
  await script([{ call: "submit_proposal", args: { proposal: wrong } }, { say: "I'll correct it." }]);
  await onMotion(page);
  const motion = card(page);
  await startRun(page, "");
  const row = steps(motion).getByRole("listitem").filter({ hasText: "Submitting the detected motion" });
  await expect(row).toContainText("Kinemate found an error. Kinora is correcting it.", { timeout: 20_000 });
  await expect(row.getByLabel("Failed")).toHaveCount(0);
  await expect(row).not.toContainText("Not handed in");
  await row.getByRole("button", { name: "Why" }).click();
  await expect(row).toContainText("Not handed in");
  await row.getByRole("button", { name: "Hide" }).click();
  await expect(row).not.toContainText("Not handed in");
});

test("a run that reaches the spending limit says so", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await script([{ say: "This costs a lot." }], "budget");
  await onMotion(page);
  const motion = card(page);
  await startRun(page, "");
  // The line under the chat says it in short; the note above the bar says it in full. The run first starts two programs, which takes a busy computer a while.
  await expect(footer(motion)).toContainText("Stopped · Spending limit", { timeout: 20_000 });
  await expect(motion.getByRole("region", { name: "Why it stopped" })).toContainText("Stopped at the spending limit");
});

test("a reload in the middle of a run keeps the chat, the run goes on, and the camera follows again at once", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const { motion, whole } = await lookAtStopper(page);
  const look = steps(motion).getByRole("button", { name: /^Looking at Stopper Rod/ });
  await expect(look).toBeVisible();
  let atRod = whole;
  await expect(async () => expect(drift((atRod = await stillModel(page)), whole)).toBeGreaterThan(40)).toPass({ timeout: 15_000 });

  await page.reload();
  // The chat opens shut after a reload, and the dock says Kinora works on.
  await page.getByRole("button", { name: /^Kinora is working/ }).click();
  await expect(steps(motion)).toContainText("First the stopper.");
  await expect(look).toBeVisible();
  await expect(motion.getByText("Working")).toBeVisible();
  // The page starts with the whole machine, then glides back to what Kinora looks at. You never
  // moved the camera, so it doesn't wait first.
  await expect(async () => expect(drift(await stillModel(page), atRod)).toBeLessThan(3)).toPass({ timeout: 6_000 });
  // The window still builds, so it still stops the run.
  await motion.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(footer(motion)).toContainText("Stopped by you");
});

test("the parts in front of what Kinora looks at turn see-through, and solid again when you switch it off or the run ends", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const { motion } = await lookAtStopper(page);
  await expect(steps(motion).getByRole("button", { name: /^Looking at Stopper Rod/ })).toBeVisible();
  // The rod sits under the top belt: once the camera rests on it, what stands in front turns
  // see-through.
  await expect(preview(page)).toHaveAttribute("data-see-through", /^[1-9]/, { timeout: 10_000 });

  const see = motion.getByRole("button", { name: "Make obstructing parts transparent" });
  await expect(see).toHaveAttribute("aria-pressed", "true");
  await see.click();
  await expect(see).toHaveAttribute("aria-pressed", "false");
  await expect(preview(page)).not.toHaveAttribute("data-see-through");
  // Kept by this browser.
  await page.reload();
  await page.getByRole("button", { name: /^Kinora is working/ }).click();
  await expect(see).toHaveAttribute("aria-pressed", "false");
  await see.click();
  await expect(preview(page)).toHaveAttribute("data-see-through", /^[1-9]/, { timeout: 10_000 });

  await motion.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(footer(motion)).toContainText("Stopped by you");
  await expect(preview(page)).not.toHaveAttribute("data-see-through");
});

test("a past chat opens again read-only, and Replay shows what Kinora looked at", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const [rod] = await truthGroup("stop1");
  await script([{ say: "One look at the stopper." }, { call: "part_info", args: { path: rod } }]);
  await onMotion(page);
  const motion = card(page);
  await startRun(page, "Only the stopper");
  await runDone(motion);

  await motion.getByRole("button", { name: "Past chats" }).click();
  await motion.getByRole("region", { name: "Past chats" }).getByRole("button", { name: /^Detect motion: Only the stopper/ }).click();
  await expect(steps(motion)).toContainText("One look at the stopper.");
  await expect(steps(motion)).toContainText("Detect motion: Only the stopper");
  const look = steps(motion).getByRole("button", { name: /^Looking at Stopper Rod/ });
  await expect(look).toHaveAttribute("aria-pressed", "false");
  await motion.getByRole("button", { name: "Replay" }).click();
  await expect(look).toHaveAttribute("aria-pressed", "true");
  await expect(hintBox(page)).toHaveCount(0);
});

/** Two chats played to their end, "Belt" then "Gripper": the chat card shows the second. */
async function twoChats(page: Page) {
  await script([{ say: "A short look." }]);
  await onMotion(page);
  const motion = card(page);
  await startRun(page, "Belt");
  await runDone(motion);
  await motion.getByRole("button", { name: "New chat" }).click();
  await startRun(page, "Gripper");
  await runDone(motion);
  return motion;
}

test("Continue makes a past chat the chat here again, and the next message goes on in it", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const motion = await twoChats(page);

  await motion.getByRole("button", { name: "Past chats" }).click();
  await motion.getByRole("region", { name: "Past chats" }).getByRole("button", { name: /^Detect motion: Belt/ }).click();
  await motion.getByRole("button", { name: "Continue" }).click();
  // The chat is the one here now, ready for your words.
  await expect(motion.getByRole("button", { name: "Continue" })).toHaveCount(0);
  await expect(motion.getByRole("button", { name: "Past chats" })).toHaveAttribute("aria-pressed", "false");
  await expect(steps(motion)).toContainText("Detect motion: Belt");
  await expect(steps(motion)).not.toContainText("Detect motion: Gripper");
  await expect(hintBox(motion)).toBeFocused();
  await hintBox(motion).fill("And the gripper?");
  await page.keyboard.press("Enter");
  await expect(steps(motion)).toContainText("And the gripper?");
  await runDone(motion);
  await expect(steps(motion)).toContainText("Detect motion: Belt");
  // Still two chats: the message went on in the old one.
  await motion.getByRole("button", { name: "Past chats" }).click();
  await expect(motion.getByRole("region", { name: "Past chats" }).getByRole("listitem")).toHaveCount(2);
});

test("deleting a chat asks first, and once deleted it leaves the list and the card", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await script([{ say: "A short look." }, { hang: true }]);
  await onMotion(page);
  const motion = card(page);
  await startRun(page, "Short look");
  await expect(steps(motion)).toContainText("A short look.");
  const list = motion.getByRole("region", { name: "Past chats" });
  const row = list.getByRole("button", { name: /^Detect motion: Short look/ });
  const remove = list.getByRole("button", { name: "Delete chat: Detect motion: Short look" });
  // While Kinora works in it, the chat can't be deleted.
  await motion.getByRole("button", { name: "Past chats" }).click();
  await expect(remove).toBeDisabled();
  await motion.getByRole("button", { name: "Past chats" }).click();
  await motion.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(footer(motion)).toContainText("Stopped by you");

  await motion.getByRole("button", { name: "Past chats" }).click();
  await remove.click();
  const ask = page.getByRole("dialog", { name: "Delete this chat?" });
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(row).toBeVisible();
  await remove.click();
  await ask.getByRole("button", { name: "Delete chat" }).click();
  await expect(row).toHaveCount(0);
  await expect(motion.getByText("No chats on this computer yet.")).toBeVisible();
  // It was the module's last run, so the chat waits for a new one.
  await motion.getByRole("button", { name: "Past chats" }).click();
  await expect(welcome(motion)).toBeVisible();
  await expect(hintBox(motion)).toBeVisible();
});

test("the history groups chats by day, a search finds one by its words, and Clear history deletes them all after asking", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  const motion = await twoChats(page);

  await motion.getByRole("button", { name: "Past chats" }).click();
  const history = motion.getByRole("region", { name: "Past chats" });
  await expect(history.getByRole("list", { name: /^Today/ }).getByRole("listitem")).toHaveCount(2);
  const search = motion.getByRole("searchbox", { name: "Search chats" });
  await search.fill("grip");
  await expect(history.getByRole("listitem")).toHaveCount(1);
  await expect(history).toContainText("Detect motion: Gripper");
  await search.fill("nothing like it");
  await expect(motion.getByText(/No chats match/)).toBeVisible();
  await search.fill("");

  await motion.getByRole("button", { name: "Clear history" }).click();
  await page.getByRole("dialog", { name: "Clear the history?" }).getByRole("button", { name: "Delete chats" }).click();
  await expect(motion.getByText("No chats on this computer yet.")).toBeVisible();
});

test("a teammate's window sees the newest proposal, but no Detect motion and none of your chats", { tag: ["@motion", "@chat", "@teamwork"] }, async ({ page, browser }) => {
  await script([{ call: "submit_proposal", args: { proposal: await proposal() } }]);
  await onMotion(page);
  await startRun(page, "For the team");
  await runDone(card(page));

  const teammate = await teammateOnMotion(browser, line.workspace);
  const motion = card(teammate);
  await teammate.getByRole("button", { name: "View detected motion" }).click();
  await expect(motion).toContainText("Only the builder can chat with Kinora.");
  await expect(motion.getByRole("region", { name: "Newest proposal" }).getByRole("button", { name: /^Stopper 1/ })).toBeVisible();
  await expect(findButton(teammate)).toHaveCount(0);
  await expect(sendButton(teammate)).toHaveCount(0);
  await expect(hintBox(teammate)).toHaveCount(0);
  await motion.getByRole("button", { name: "Past chats" }).click();
  await expect(motion).toContainText("No chats on this computer yet.");
});

test("on a phone the chat opens as a drawer", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await script([{ say: "Hello on a small screen." }]);
  await onMotion(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(card(page)).toBeHidden();
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Chat" });
  await startRun(page, "");
  await expect(steps(drawer)).toContainText("Hello on a small screen.");
  await runDone(drawer);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
});

test("on a phone Add to chat opens the chat with the part, and a shut chat keeps what you were writing", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await onMotion(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: /^Parts/ }).click();
  const parts = page.getByRole("dialog", { name: "Parts tree" });
  await parts.getByRole("listitem").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Add to chat" }).click();

  const chat = page.getByRole("dialog", { name: "Chat" });
  const chips = chat.getByRole("list", { name: "Chosen for the message" }).getByRole("listitem");
  await expect(chips).toHaveCount(1);
  await expect(parts).toBeHidden();
  await hintBox(page).fill("It moves too late.");
  await page.keyboard.press("Escape");
  await expect(chat).toBeHidden();
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(hintBox(page)).toHaveValue("It moves too late.");
  await expect(chips).toHaveCount(1);

  // Turned to wide, the chat is no drawer any more, and the message is still there.
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(chat).toBeHidden();
  await expect(hintBox(page)).toHaveValue("It moves too late.");
  // The bar on the dock shows its chips once it is open wide.
  await hintBox(page).click();
  await expect(page.getByRole("list", { name: "Chosen for the message" }).getByRole("listitem")).toHaveCount(1);
});

test("the chat stands over the look settings while it is open and gives them their place back, and going to another page shuts it", { tag: ["@motion", "@chat", "@look"] }, async ({ page }) => {
  await onMotion(page);
  const pages = page.getByRole("navigation", { name: "Module pages" });
  await pages.getByRole("link", { name: "Look" }).click();
  const look = page.getByRole("region", { name: "Look" });
  await expect(look).toBeVisible();

  await hintBox(page).click();
  await expect(look).toBeVisible();
  await bar(page).getByRole("button", { name: "Open chat" }).click();
  await expect(card(page)).toBeVisible();
  await expect(welcome(card(page))).toBeVisible();
  await expect(look).toBeHidden();
  await card(page).getByRole("button", { name: "Close chat" }).click();
  await expect(card(page)).toBeHidden();
  await expect(look).toBeVisible();

  await hintBox(page).click();
  await bar(page).getByRole("button", { name: "Open chat" }).click();
  await expect(card(page)).toBeVisible();
  await pages.getByRole("link", { name: "Model" }).click();
  await expect(card(page)).toBeHidden();
  await expect(page.getByRole("region", { name: "Parts tree" })).toBeVisible();
});

test("the keyboard alone reaches the message box and sends, and Escape shuts a chat that floats", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await script([{ say: "Started from the keyboard." }]);
  await onMotion(page);
  const motion = card(page);
  const hint = hintBox(page);
  // / goes to the bar from anywhere on the page, and Tab reaches it too.
  await page.keyboard.press("/");
  await expect(hint).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(hint).not.toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(hint).toBeFocused();
  await page.keyboard.type("Typed hint");
  // Enter sends, as in every chat. Shift+Enter starts a new line instead.
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("on two lines");
  await expect(hint).toHaveValue("Typed hint\non two lines");
  await page.keyboard.press("Enter");
  await expect(steps(motion)).toContainText("Started from the keyboard.");
  await runDone(motion);
  // At a side the chat stays when you press Escape, like the parts beside it. In a window too narrow for that it floats
  // over the machine, and Escape shuts it, wherever the focus is.
  await page.keyboard.press("Escape");
  await expect(motion).toBeVisible();
  await page.setViewportSize({ width: 1000, height: 720 });
  await expect(motion).toBeHidden();
  await hintBox(page).click();
  await bar(page).getByRole("button", { name: "Open chat" }).click();
  await expect(motion).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(motion).toBeHidden();
});

test("a message you send before the page knows the chat waits in the box and goes by itself, unless you change it first", { tag: ["@chat"] }, async ({ page }) => {
  let hear = () => {};
  let sends = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/ai/runs")) sends++;
  });
  // The first answer about the chat waits, as on a slow computer.
  const slowly = async () => {
    const silence = new Promise<void>((resolve) => (hear = resolve));
    await page.unroute("**/ai/runs/current*");
    await page.route("**/ai/runs/current*", async (route) => {
      await silence;
      await route.continue().catch(() => undefined);
    });
  };
  await script([{ say: "The top belt." }]);
  await slowly();
  await onMotion(page);
  await hintBox(page).fill("Which belt is faster?");
  await sendButton(page).click();
  await expect(sendButton(page)).toBeDisabled();
  await expect(hintBox(page)).toHaveValue("Which belt is faster?");
  expect(sends).toBe(0);
  hear();
  await expect(card(page)).toContainText("Which belt is faster?");
  await expect(hintBox(card(page))).toHaveValue("");
  await runDone(card(page));
  expect(sends).toBe(1);

  // Words you go on writing are not sent half done.
  await slowly();
  await page.reload();
  await hintBox(page).fill("And the");
  await hintBox(page).press("Enter");
  await hintBox(page).pressSequentially(" slower one?");
  await expect(sendButton(page)).toBeEnabled();
  hear();
  await expect(hintBox(page)).toHaveAttribute("placeholder", /follow-up/);
  await expect(hintBox(page)).toHaveValue("And the slower one?");
  expect(sends).toBe(1);
});

test("the chat stays at the bottom while fast lines stream in, and stays put once you scroll up", { tag: ["@chat"] }, async ({ page }) => {
  let batch = 0;
  let releaseStream!: () => void;
  const waitStream = new Promise<void>((resolve) => (releaseStream = resolve));
  let releaseMore!: () => void;
  const waitMore = new Promise<void>((resolve) => (releaseMore = resolve));
  const run = { id: "fast-stream", startedAt: new Date().toISOString(), hint: "Explain each part.", ended: false };
  const line = (n: number) => `Fast line ${n}: the stopper rises, holds the pallet, and drops back once the conveyor clears.`;
  await page.route("**/ai/runs/current*", async (route) => {
    batch++;
    if (batch === 1) {
      await route.fulfill({ json: { run, events: [{ type: "turn", at: 0, message: "Explain each part.", find: false }], next: 1, waiting: [] } });
      return;
    }
    if (batch === 2) await waitStream;
    if (batch <= 25) {
      await new Promise((resolve) => setTimeout(resolve, 12));
      await route.fulfill({ json: { run, events: [{ type: "text", at: batch * 0.01, text: line(batch) }], next: batch, waiting: [] } });
      return;
    }
    if (batch === 26) {
      await waitMore;
      const tail = Array.from({ length: 5 }, (_, i) => ({ type: "text", at: (26 + i) * 0.01, text: line(26 + i) }));
      await route.fulfill({ json: { run, events: tail, next: 31, waiting: [] } });
      return;
    }
    if (batch === 27) {
      await route.fulfill({ json: { run: { ...run, ended: true }, events: [{ type: "end", at: 1, end: "done", seconds: 1 }], next: 32, waiting: [] } });
      return;
    }
    await new Promise(() => {});
  });

  await onMotion(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const motion = card(page);
  await expect(motion).toBeVisible();
  releaseStream();
  await expect(steps(motion)).toContainText("Fast line 25:", { timeout: 15_000 });

  const gap = () =>
    motion.evaluate((el) => {
      const box = el.querySelector<HTMLElement>("[data-fade-top], [data-fade-bottom], .scroll-fade");
      return box ? box.scrollHeight - box.scrollTop - box.clientHeight : -1;
    });
  await expect.poll(gap).toBeLessThanOrEqual(4);

  // Scrolling up lets go of the bottom, so more incoming lines keep the reader's place.
  const stayedAt = await motion.evaluate((el) => {
    const box = el.querySelector<HTMLElement>("[data-fade-top], [data-fade-bottom], .scroll-fade")!;
    box.scrollTop = 0;
    return box.scrollTop;
  });
  expect(stayedAt).toBe(0);
  releaseMore();
  await expect(steps(motion)).toContainText("Fast line 30:", { timeout: 15_000 });
  expect(await gap()).toBeGreaterThan(100);
});

// Costs real money: your own Claude Code, signed in, finds what moves on the test conveyor through
// the page, then answers a follow-up in the same chat (about US $0.40 of your plan). CI never runs it. It answers every question with "use
// your best guess", as real-run.test.ts does, and keeps the proposal and its score in
// .cache/real-runs/. Run it with `KINEMATE_E2E_REAL_CLAUDE=1 pnpm e2e:local --grep "real Claude"`.
test("@local your real Claude Code finds what moves through the page, its proposal gets every point under US $1, and it answers a follow-up", { tag: ["@motion", "@chat"] }, async ({ page, baseURL }) => {
  test.skip(!realClaude, "Set KINEMATE_E2E_REAL_CLAUDE=1 to pay for a real run");
  await onMotion(page);
  test.setTimeout(20 * 60_000);
  const motion = card(page);
  // Watch the run: note whether the camera ever marked what Kinora looked at.
  let followed = false;
  await findForReal(page, async () => {
    followed ||= Number(await preview(page).getAttribute("data-marked")) > 0;
  });
  // Kinora may hand in more than once while it fixes its draft: the newest card counts.
  for (const section of ["Belts", "Moving groups", "Stations", "Draft cycle"]) await expect(motion.getByRole("region", { name: section }).last()).toBeVisible();
  expect(followed, "the camera never followed what Kinora looked at").toBe(true);

  const { saved, folder, scored } = await scoreRealRun(baseURL!, line.workspace.id, "page");
  // Soft, so a run that misses a point still checks its follow-up: the test fails at its end either way.
  expect.soft(scored.right, "not every point is right").toBe(true);
  expect.soft(saved.run.usd).toBeLessThan(1);

  // A follow-up goes on in the same chat: Kinora answers from what it found, and hands in nothing new.
  const proposals = async () => (await (await fetch(`${baseURL}/api/workspaces/${line.workspace.id}/modules/infeed/proposals`)).json()).length;
  const handedIn = await proposals();
  await hintBox(motion).fill("Which belt is faster, and why do you think so?");
  await sendButton(motion).click();
  await untilDone(page);
  const { chats, chat } = await newestChat(baseURL!, line.workspace.id);
  const answer = lastWords(chat);
  await writeFile(path.join(folder, "follow-up.txt"), `${answer}\n\n${chats[0].ended.usd.toFixed(2)} USD for both turns\n`);
  console.log(`Follow-up: ${answer}\nBoth turns: US $${chats[0].ended.usd.toFixed(2)}`);
  expect(chats).toHaveLength(1);
  expect(answer).toMatch(/belt/i);
  expect(await proposals()).toBe(handedIn);
});

test("with no AI, the chat offers to connect one or to add motion, and sending keeps your words until one is connected", { tag: ["@motion", "@chat"] }, async ({ page }) => {
  await changeSettings({ provider: null });
  await onMotion(page);
  const chat = card(page);
  await hintBox(page).fill("Which parts move?");
  await sendButton(page).click();
  const dialog = page.getByRole("dialog", { name: "Which AI runs Kinora?" });
  // One that isn't here shows how to get it, and can't be used.
  await dialog.getByRole("radio", { name: "Codex" }).click();
  await expect(dialog.getByText("npm install -g @openai/codex")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Use Codex" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(hintBox(page)).toHaveValue("Which parts move?");

  // Add motion needs no AI: its card opens with no part in it yet.
  await hintBox(page).click();
  await page.getByRole("button", { name: "Open chat" }).click();
  await expect(findButton(welcome(chat))).toHaveCount(0);
  await welcome(chat).getByRole("button", { name: "Add motion" }).click();
  const made = page.getByRole("region", { name: "New motion" });
  await expect(made.getByText("Click parts to add them.")).toBeVisible();
  await expect(made.getByRole("button", { name: "Add motion" })).toBeDisabled();
  await made.getByRole("button", { name: "Cancel", exact: true }).click();

  await page.getByRole("button", { name: "Chat", exact: true }).first().click();
  await welcome(chat).getByRole("button", { name: "Connect AI" }).click();
  await dialog.getByRole("button", { name: "Use Claude Code" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(findButton(welcome(chat))).toBeEnabled();
  expect(await readSettings()).toMatchObject({ provider: { kind: "claude-code" } });
  await script([{ say: "The stopper moves." }]);
  await sendButton(chat).click();
  await expect(steps(chat)).toContainText("The stopper moves.", { timeout: 20_000 });
});

test("a signed out AI holds the chat's box with one line, and Sign in there frees it", { tag: ["@motion", "@chat"] }, async ({ page, baseURL }) => {
  await fakeSays("signed-out");
  // A check makes the helper forget the status it kept.
  await ask(baseURL!, "provider/check", { mode: "claude-code", step: "installed" });
  await onMotion(page);
  await hintBox(page).fill("Which parts move?");
  await page.getByRole("button", { name: "Open chat" }).click();
  const chat = card(page);
  await expect(chat.getByText("Claude Code is signed out")).toBeVisible();
  await expect(sendButton(chat)).toBeDisabled();
  await expect(findButton(welcome(chat))).toBeDisabled();
  await chat.getByRole("button", { name: "Sign in" }).click();
  await expect(chat.getByText("Finish in your browser")).toBeVisible();
  await fakeFinishesSignIn();
  await expect(sendButton(chat)).toBeEnabled();
  await expect(chat.getByText("Finish in your browser")).toHaveCount(0);
  await expect(hintBox(chat)).toHaveValue("Which parts move?");
});
