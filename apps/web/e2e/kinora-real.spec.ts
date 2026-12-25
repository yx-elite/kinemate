import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { appendFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { checkText } from "@kinemate/ai";
import { carriedThings, dollyOf, type Group, type MotionFile, type MotionStep, ownerOf, timing, type TourShot } from "@kinemate/schema";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { firstHelperEnv, firstPort, realClaude, testHome, testWorkspaces } from "../playwright.config";
import { closeWindows, makeLine, preview } from "./helpers";
import { bar, card, conveyorTruth, dragToStart, findButton, footer, hintBox, lastWords, makeConveyor, newestChat, openMotion, playTourOnce, scoreProposal, sendButton, steps, welcome } from "./motion-page";
import { changeSettings } from "./provider";

// Costs real money: your own Claude Code takes the test conveyor from "find what moves" to a cycle
// you approved, through the Motion page as an engineer would, one request at a time (see "Real tries
// on the Motion page" in docs/ai-runs.md). CI never runs it. Run it with
//
//   KINEMATE_E2E_REAL_CLAUDE=1 pnpm e2e:local --grep "Kinora takes"
//
// Choose with environment variables:
// - KINEMATE_KINORA_ONLY=2,3: only these requests. Without 1, KINEMATE_KINORA_SEED names a
//   proposal-file.json kept by an earlier try, which stands in for finding what moves.
// - KINEMATE_KINORA_EFFORT=High: the effort chosen in the bar (Medium unless you say).
// - KINEMATE_KINORA_WEB_ASK and KINEMATE_KINORA_WEB_EXPECT: request 6, a web lookup, and what its
//   answer must say. Left out unless set, so no product name is written here.
// Every run's usage line goes into .cache/real-runs/kinora-ledger.jsonl, and no request starts once
// the ledger passes STOP_AT less a turn's worth.

const env = process.env;
const only = env.KINEMATE_KINORA_ONLY?.split(",").map(Number);
const wanted = (request: number) => !only || only.includes(request);
const effort = env.KINEMATE_KINORA_EFFORT ?? "Medium";
/** US dollars for every real try together; MARGIN is about what one request may cost. */
const STOP_AT = 9.5;
const MARGIN = 0.75;
const kept = path.resolve("..", "..", ".cache", "real-runs");
const ledger = path.join(kept, "kinora-ledger.jsonl");
const usageFile = path.join(testHome, "usage.jsonl");

type Tokens = { in: number; out: number; cacheRead: number; cacheWrite: number };
type Usage = { usd: number; seconds: number; tokens: Tokens; ended: string; model: string; asked?: string };
type Result = { request: number; ask: string; effort: string; passed: boolean; notes: string[]; info: string[]; turns: number; seconds: number; usd: number; tokens: Tokens; words: string[] };
type Truth = { name: string; up: string; groups: Record<string, string[]>; layers: { name: string; beltSurfaceY: number }[] };

const line = { parent: path.join(testWorkspaces, "kinora-real"), workspace: { id: "", path: "" } };
const results: Result[] = [];
let usageSeen = 0;
let restarted: ChildProcess | undefined;

test.afterAll(async () => {
  if (restarted?.pid) process.kill(-restarted.pid, "SIGTERM");
});

/** What every real try spent so far, from the ledger. */
async function spent(): Promise<number> {
  const lines = (await readFile(ledger, "utf8").catch(() => "")).split("\n").filter(Boolean);
  return lines.reduce((sum, found) => sum + JSON.parse(found).usd, 0);
}

/** The usage lines the helper wrote since the last call, once the run that just ended wrote its own. */
async function freshUsage(): Promise<Usage[]> {
  const read = async () => (await readFile(usageFile, "utf8").catch(() => "")).split("\n").filter(Boolean);
  await expect.poll(async () => (await read()).length, { timeout: 15_000 }).toBeGreaterThan(usageSeen);
  const lines = await read();
  const fresh = lines.slice(usageSeen).map((found) => JSON.parse(found) as Usage);
  usageSeen = lines.length;
  return fresh;
}

const readMotion = async (): Promise<MotionFile> => JSON.parse(await readFile(path.join(line.workspace.path, "modules", "infeed", "motion.json"), "utf8"));

/** Waits until motion.json holds what `check` looks for, and gives it. */
async function motionWhen(check: (motion: MotionFile) => boolean): Promise<MotionFile> {
  await expect.poll(async () => check(await readMotion().catch(() => ({ steps: [] }) as unknown as MotionFile))).toBe(true);
  return readMotion();
}

/** The truth file's group a found group is, by the parts they share. Fasteners and still parts don't count. */
function truthOf(group: Group, truth: Truth): string | undefined {
  let best: string | undefined;
  let most = 0;
  for (const [id, parts] of Object.entries(truth.groups)) {
    if (id === "static" || id === "pallet") continue;
    const named = new Set(parts.map((part) => `${truth.name}/${part}`));
    const shared = group.parts.filter((part) => named.has(part)).length;
    if (shared > most) [best, most] = [id, shared];
  }
  return best;
}

/** A number as the timeline writes it, with at most one decimal. */
const said = (value: number) => (Math.round(value * 10) / 10).toLocaleString("en");

/** What a step does, as its bar and its card name it: "Stopper 1 to 25 mm" or "Top belt runs". */
function what(motion: MotionFile, step: MotionStep): string {
  if (step.do === "run") return `${motion.belts.find((belt) => belt.id === step.belt)?.name ?? step.belt} runs${step.to ? ` to ${step.to}` : ""}`;
  if (step.do === "pass") return `${motion.groups.find((group) => group.id === step.thing)?.name ?? step.thing} passes to ${step.to}`;
  const group = motion.groups.find((found) => found.id === step.group);
  return `${group?.name ?? step.group} to ${said(step.to)}${group?.kind === "turn" ? "°" : " mm"}`;
}

const escaped = (words: string) => words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const barOf = (dock: Locator, motion: MotionFile, step: MotionStep) => dock.getByRole("button", { name: new RegExp(`^${escaped(what(motion, step))}, `) }).first();
const stepCard = (page: Page, motion: MotionFile, step: MotionStep) => page.getByRole("region", { name: `Step: ${what(motion, step)}` });

/** Where a slide stands at `t` seconds, and whether it is moving then. */
function standsAt(motion: MotionFile, group: Group, t: number): { at: number; moving: boolean } {
  const { times } = timing(motion.steps);
  let at = group.kind === "carried" ? 0 : group.modelledAt;
  let last = -Infinity;
  for (const step of motion.steps) {
    if (step.do !== "move" || step.group !== group.id) continue;
    const { start, end } = times.get(step.id)!;
    if (start < t - 1e-6 && end > t + 1e-6) return { at: step.to, moving: true };
    if (end <= t + 1e-6 && end > last) [at, last] = [step.to, end];
  }
  return { at, moving: false };
}

/** A slide's top end, in its own mm: its full travel when its axis points up, else 0. */
function upEnd(group: Group, truth: Truth): number {
  if (group.kind !== "slide") throw new Error(`${group.name} is no slide`);
  const up = group.axis[truth.up.endsWith("Y") ? 1 : truth.up.endsWith("Z") ? 2 : 0] * (truth.up.startsWith("-") ? -1 : 1);
  return up > 0 ? group.travel : 0;
}

/** The steps that differ between two motions, by id: changed, added or gone. */
function changedIds(before: MotionFile, after: MotionFile): string[] {
  const was = new Map(before.steps.map((step) => [step.id, JSON.stringify(step)]));
  const now = new Map(after.steps.map((step) => [step.id, JSON.stringify(step)]));
  return [...new Set([...was.keys(), ...now.keys()])].filter((id) => was.get(id) !== now.get(id));
}

/** A step's own fields that an approval keeps: what it moves, where to, its time and its profile. */
const ownFields = (step: MotionStep | undefined) => step && JSON.stringify({ do: step.do, owner: ownerOf(step), to: step.to, time: step.time, profile: step.do === "move" ? step.profile : undefined });

/** Opus 5.5 at `effort`, chosen in the bar as an engineer does. */
async function chooseModel(page: Page) {
  await hintBox(page).click();
  const choice = bar(page).getByRole("button", { name: /^Model and effort/ });
  await choice.click();
  await page.getByRole("radiogroup", { name: "Model" }).getByRole("radio").filter({ hasText: /^Opus 5\.5/ }).click();
  const slider = page.getByRole("slider", { name: "Effort" });
  await slider.focus();
  await page.keyboard.press("Home");
  for (let step = 0; step < 4 && (await slider.getAttribute("aria-valuetext")) !== effort; step++) await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", effort);
  await page.keyboard.press("Escape");
  await expect(choice).toHaveAccessibleName(`Model and effort: Opus 5.5, ${effort}`);
}

type Seen = { changes: string[]; asked: string[]; questions: string[]; end: string };

/**
 * Waits for the run that answers the message just sent, as the engineer would sit with it: Accept or
 * Reject each change card, Allow or Deny each request to change an approved step, and "use your best
 * guess" for each question. Then adds the run's usage to `result` and to the ledger.
 */
async function answerRun(page: Page, result: Result, { changes = "Accept", approved = "Deny" }: { changes?: "Accept" | "Reject"; approved?: "Allow" | "Deny" } = {}): Promise<Seen> {
  const motion = card(page);
  const stop = motion.getByRole("button", { name: "Stop", exact: true });
  await expect(stop).toBeVisible({ timeout: 30_000 });
  const seen: Seen = { changes: [], asked: [], questions: [], end: "" };
  const waiting = (name: string, exact: boolean, button: string) => motion.getByRole("region", { name, exact }).filter({ has: page.getByRole("button", { name: button, disabled: false }) }).first();
  for (;;) {
    const change = waiting("Kinora asks to change the motion", true, "Accept");
    const allow = waiting("Kinora asks first", true, "Deny");
    const question = waiting("Kinora asks", true, "Skip, use your best guess");
    if (await change.count()) {
      seen.changes.push(await change.innerText());
      await change.getByRole("button", { name: changes }).click();
    } else if (await allow.count()) {
      seen.asked.push(await allow.innerText());
      await allow.getByRole("button", { name: approved }).click();
    } else if (await question.count()) {
      seen.questions.push(await question.innerText());
      await question.getByRole("button", { name: "Skip, use your best guess" }).click();
    } else if (!(await stop.isVisible())) break;
    await page.waitForTimeout(700);
  }
  seen.end = (await footer(motion).innerText()).trim();
  for (const usage of await freshUsage()) {
    result.turns += 1;
    result.usd += usage.usd;
    result.seconds += usage.seconds;
    for (const key of ["in", "out", "cacheRead", "cacheWrite"] as const) result.tokens[key] += usage.tokens[key];
    await appendFile(ledger, `${JSON.stringify({ at: new Date().toISOString(), request: result.request, effort, usd: usage.usd, seconds: usage.seconds, tokens: usage.tokens, ended: usage.ended, model: usage.model, asked: usage.asked })}\n`);
  }
  result.words.push(lastWords((await newestChat(test.info().project.use.baseURL!, line.workspace.id)).chat));
  return seen;
}

/** Sends `words` from the chat's bar, or from the dock while the chat is shut. */
async function say(page: Page, words: string) {
  const place = (await card(page).isVisible()) ? card(page) : bar(page);
  await hintBox(place).fill(words);
  await sendButton(place).click();
}

/** Picks the built-in command `name` from the / list, adds `more` after its words, and sends it. */
async function command(page: Page, name: string, more = "") {
  const place = (await card(page).isVisible()) ? card(page) : bar(page);
  await hintBox(place).fill(`/${name}`);
  await expect(page.getByRole("listbox", { name: "Commands" }).getByRole("option").first()).toContainText(`/${name}`);
  await page.keyboard.press("Enter");
  await expect(hintBox(place)).not.toHaveValue(`/${name}`);
  if (more) await hintBox(place).fill(`${await hintBox(place).inputValue()} ${more}`);
  await sendButton(place).click();
}

/** The Wrong lines of the check Kinora reads: a slide or turn that jumps as the cycle starts again. */
const wrongLines = (motion: MotionFile) => checkText(motion).split("\n").filter((found) => found.startsWith("- Wrong"));

/**
 * One request of the try, unless it isn't wanted or the money would run out. `check` notes what went
 * wrong; the request passed when it noted nothing.
 */
async function request(n: number, ask: string, run: (result: Result, note: (ok: boolean, problem: string) => void) => Promise<void>) {
  if (!wanted(n)) return;
  const total = await spent();
  if (total > STOP_AT - MARGIN) {
    console.log(`Request ${n} not run: US $${total.toFixed(2)} spent of ${STOP_AT}.`);
    return;
  }
  const result: Result = { request: n, ask, effort, passed: true, notes: [], info: [], turns: 0, seconds: 0, usd: 0, tokens: { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 }, words: [] };
  results.push(result);
  const note = (ok: boolean, problem: string) => {
    if (ok) return;
    result.passed = false;
    result.notes.push(problem);
  };
  await test.step(`${n}. ${ask}`, () => run(result, note));
  expect.soft(result.notes, `request ${n}`).toEqual([]);
}

/** Ends the helper and starts it again with the same settings, as a person who quits Kinemate and opens it. macOS and Linux only. */
async function restartHelper(helper: string) {
  const pids = execFileSync("lsof", ["-ti", `tcp:${firstPort}`, "-sTCP:LISTEN"], { encoding: "utf8" }).trim().split("\n").filter(Boolean);
  for (const pid of pids) process.kill(Number(pid), "SIGTERM");
  const up = () => fetch(helper).then((answer) => answer.ok, () => false);
  await expect.poll(up, { timeout: 30_000 }).toBe(false);
  restarted = spawn("pnpm", ["start", "--port", String(firstPort)], { env: { ...process.env, ...firstHelperEnv }, detached: true, stdio: "ignore" });
  await expect.poll(up, { timeout: 60_000 }).toBe(true);
}

test("@local Kinora takes the test conveyor from finding what moves to an approved cycle, through the Motion page", { tag: ["@chat", "@motion"] }, async ({ page, browser, baseURL }) => {
  test.skip(!realClaude, "Set KINEMATE_E2E_REAL_CLAUDE=1 to pay for real runs");
  makeConveyor();
  const truth: Truth = JSON.parse(await readFile(conveyorTruth, "utf8"));
  const folder = path.join(kept, `kinora-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  await mkdir(folder, { recursive: true });
  line.workspace = await makeLine(baseURL!, line.parent);
  await changeSettings({ provider: { kind: "claude-code" }, askBeforeChange: true });
  const sent: { model: string; effort: string }[] = [];
  page.on("request", (asked) => {
    if (asked.method() === "POST" && asked.url().endsWith("/ai/runs")) sent.push(asked.postDataJSON());
  });

  await openMotion(page, line.workspace.id);
  test.setTimeout(90 * 60_000);
  const dock = page.getByRole("region", { name: "Timeline" });
  const motion = card(page);
  await chooseModel(page);
  const groupOf = (found: MotionFile, id: string) => found.groups.find((group) => truthOf(group, truth) === id);

  try {
    // 1. Find what moves, through the welcome's quick button; the draft cycle plays; Accept all.
    await request(1, "Find what moves", async (result, note) => {
      await hintBox(page).click();
      await bar(page).getByRole("button", { name: "Open the chat" }).click();
      await findButton(welcome(motion)).click();
      const seen = await answerRun(page, result);
      note(seen.end.includes("Done"), `the run ended: ${seen.end}`);
      const [saved] = await (await fetch(`${baseURL}/api/workspaces/${line.workspace.id}/modules/infeed/proposals`)).json();
      await writeFile(path.join(folder, "proposal-file.json"), JSON.stringify(saved, null, 2));
      const scored = await scoreProposal(folder, saved.proposal);
      result.info.push(scored.words.trim());
      note(scored.right, "not every point is right");
      await expect(dock.getByText("Kinora’s draft")).toBeVisible();
      await dock.getByRole("button", { name: "Play", exact: true }).click();
      // The number of groups that stand away from where the drawing shows them.
      await expect(preview(page)).toHaveAttribute("data-moved", /^[1-9]/, { timeout: 15_000 });
      await dock.getByRole("button", { name: "Pause", exact: true }).click();
    });
    if (!wanted(1)) {
      // A proposal from an earlier try stands in for finding what moves.
      const seed = env.KINEMATE_KINORA_SEED;
      if (!seed) throw new Error("Without request 1, set KINEMATE_KINORA_SEED to a kept proposal-file.json");
      const into = path.join(line.workspace.path, "modules", "infeed", "proposals", "p001");
      await mkdir(into, { recursive: true });
      // The helper's list leaves out the id's folder and the file's format.
      const file = JSON.parse(await readFile(seed, "utf8"));
      await writeFile(path.join(into, "proposal.json"), JSON.stringify({ ...file, id: undefined, format: 1 }));
      await page.reload();
      await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
    }
    await dock.getByRole("button", { name: "Accept all" }).click({ timeout: 30_000 });
    await expect(dock.getByText("Kinora’s draft")).toHaveCount(0);
    const accepted = await motionWhen((found) => found.steps.length > 0);
    await writeFile(path.join(folder, "motion-accepted.json"), JSON.stringify(accepted, null, 2));

    // 2. Chat with Kinora on one step: only that step gets the new time.
    let slow: { step: MotionStep; words: string; asked: number } | undefined;
    await request(2, "This step is too slow, make it 0.3 s", async (result, note) => {
      const before = await readMotion();
      const words = before.steps.map((step) => what(before, step));
      // The slowest step of a stopper or the pop-up whose words name it alone, so its bar can be found.
      const step = before.steps
        .filter((found, at) => {
          const group = found.do === "move" ? before.groups.find((g) => g.id === found.group) : undefined;
          return group?.kind === "slide" && words.indexOf(words[at]) === words.lastIndexOf(words[at]);
        })
        .sort((a, b) => b.time - a.time)[0];
      if (!step) throw new Error("No step of a slide to change");
      const asked = Math.abs(step.time - 0.3) > 0.01 ? 0.3 : 0.15;
      slow = { step, words: what(before, step), asked };
      await barOf(dock, before, step).click();
      await stepCard(page, before, step).getByRole("button", { name: "Chat with Kinora" }).click();
      await expect(bar(motion).getByRole("list", { name: "Chosen for the message" })).toBeVisible();
      await say(page, `This step is too slow, make it ${asked} s.`);
      const seen = await answerRun(page, result);
      const after = await readMotion();
      const now = after.steps.find((found) => found.id === step.id);
      note(now?.time === asked, `its time is ${now?.time} s`);
      note(JSON.stringify(changedIds(before, after)) === JSON.stringify([step.id]), `it changed ${changedIds(before, after).join(", ") || "nothing"}`);
      note(now !== undefined && JSON.stringify({ ...now, time: 0, by: 0, guess: 0, why: 0 }) === JSON.stringify({ ...step, time: 0, by: 0, guess: 0, why: 0 }), "it changed more of the step than its time");
      note(seen.changes.length === 1, `${seen.changes.length} change cards`);
    });

    // 3. Approve one row, then ask for a faster cycle: approved steps keep their time and travel.
    let faster: { before: number; changed: string[] } | undefined;
    await request(3, "Make the whole cycle about 20% faster (one row approved)", async (result, note) => {
      const before = await readMotion();
      const row = [groupOf(before, "popup"), groupOf(before, "stop3")].find((group) => group && before.steps.some((step) => step.do === "move" && step.group === group.id));
      if (!row) throw new Error("No pop-up or stopper row with steps to approve");
      await dock.getByRole("checkbox", { name: `Approve ${row.name}` }).click();
      const approved = await motionWhen((found) => found.steps.filter((step) => step.do === "move" && step.group === row.id).every((step) => step.approved));
      const cycle = timing(approved.steps).cycle;
      await say(page, "Make the whole cycle about 20% faster.");
      const seen = await answerRun(page, result, { approved: "Deny" });
      const after = await readMotion();
      const now = timing(after.steps).cycle;
      faster = { before: cycle, changed: changedIds(approved, after) };
      for (const step of approved.steps.filter((found) => found.approved)) {
        const later = after.steps.find((found) => found.id === step.id);
        note(ownFields(later) === ownFields(step), `approved step ${step.id} changed beyond its start`);
        note(!!later?.approved, `approved step ${step.id} lost its approval`);
      }
      note(now < cycle - 1e-6, `the cycle went from ${cycle} s to ${now} s`);
      result.info.push(`cycle ${cycle} → ${now} s (${Math.round((1 - now / cycle) * 100)}% faster), ${seen.changes.length} change cards, ${seen.asked.length} asks to change an approved step`);
    });

    // 4. An order the truth file supports: the pallet stops at the third stopper before the pop-up lifts it.
    let ordered: string[] = [];
    await request(4, "The pallet must stop at the stopper before the lift goes up", async (result, note) => {
      let before = await readMotion();
      const [popup, stopper] = [groupOf(before, "popup"), groupOf(before, "stop3")];
      if (!popup || !stopper) throw new Error("No pop-up or third stopper found");
      // The first step that takes the pop-up to its top, even one that starts there already.
      const { times } = timing(before.steps);
      const top = upEnd(popup, truth);
      const lift = before.steps.filter((step) => step.do === "move" && step.group === popup.id && Math.abs(step.to - top) < 0.5).sort((a, b) => times.get(a.id)!.start - times.get(b.id)!.start)[0];
      if (!lift) throw new Error("No step lifts the pop-up");
      // The engineer moved the lift to the start of the cycle by mistake.
      await barOf(dock, before, lift).scrollIntoViewIfNeeded();
      await dragToStart(page, dock, barOf(dock, before, lift));
      before = await motionWhen((found) => "first" in (found.steps.find((step) => step.id === lift.id)?.start ?? {}));
      await say(page, `The pallet must stop at ${stopper.name} before ${popup.name} goes up.`);
      await answerRun(page, result);
      const after = await readMotion();
      ordered = changedIds(before, after);
      const at = timing(after.steps).times.get(lift.id)!.start;
      const up = upEnd(stopper, truth);
      const stands = standsAt(after, stopper, at);
      note(!stands.moving && Math.abs(stands.at - up) < 0.5, `when ${popup.name} goes up at ${at} s, ${stopper.name} is ${stands.moving ? "moving" : `at ${stands.at} mm`}, not up`);
      const lifted = after.steps.find((step) => step.id === lift.id);
      note(ownFields(lifted) === ownFields(lift), "the approved lift changed beyond its start");
    });

    // 5. Memory: the last two messages, then after a reload, then after the helper starts again.
    await request(5, "What did you change in the last two messages, and why? (then reload, then restart)", async (result, note) => {
      const before = await readMotion();
      // A step goes by its id or its group's name: the name without what stands in brackets, or its
      // first word when no other group's name starts with it ("Pop-up lift" is "the pop-up").
      const names = [...before.groups, ...before.belts].map((found) => found.name);
      const shortNames = (name: string) => {
        const first = name.split(" ")[0];
        return [name, name.replace(/\s*\(.*\)$/, ""), ...(names.filter((other) => other.split(" ")[0] === first).length === 1 ? [first] : [])];
      };
      const named = (ids: string[]) => ids.flatMap((id) => {
        const step = before.steps.find((found) => found.id === id);
        const owner = step && [...before.groups, ...before.belts].find((found) => found.id === ownerOf(step))?.name;
        return [id, ...(owner ? shortNames(owner) : [])];
      });
      await say(page, "What did you change in my last two messages, and why?");
      await answerRun(page, result);
      const answer = result.words.at(-1)!.toLowerCase();
      for (const [which, ids] of [["the faster cycle", faster?.changed ?? []], ["the order", ordered]] as const) {
        if (ids.length > 0) note(named(ids).some((name) => answer.includes(name.toLowerCase())), `the answer names none of the steps changed for ${which}`);
      }

      await page.reload();
      await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
      await hintBox(page).fill("Before you made the cycle about 20% faster, what was its cycle time?");
      await sendButton(page).click();
      await answerRun(page, result);
      const numbers = (words: string) => [...words.matchAll(/\d+(?:\.\d+)?/g)].map((found) => Number(found[0]));
      if (faster) note(numbers(result.words.at(-1)!).some((value) => Math.abs(value - faster!.before) < 0.06), `after the reload it didn't say ${faster.before} s`);

      if (process.platform !== "win32") {
        await restartHelper(baseURL!);
        await page.reload();
        const resume = page.getByRole("button", { name: /^(Start building|Resume building)$/ }).first();
        await resume.click({ timeout: 30_000 });
        await expect(preview(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
        await hintBox(page).fill(`Which step did I ask you to make ${slow?.asked ?? 0.3} s, and how long did it take before?`);
        await sendButton(page).click();
        await answerRun(page, result);
        const last = result.words.at(-1)!;
        if (slow) {
          note(last.toLowerCase().includes(slow.words.split(" to ")[0].toLowerCase()) || last.includes(slow.step.id), `after the restart it didn't name ${slow.words}`);
          note(numbers(last).some((value) => Math.abs(value - slow!.step.time) < 0.01), `after the restart it didn't say ${slow.step.time} s`);
        }
      }
      const { chats, chat } = await newestChat(baseURL!, line.workspace.id);
      note(chats.length === 1, `${chats.length} chats`);
      const sessions = new Set(chat.events.filter((event) => event.type === "session").map((event) => (event as { id?: string }).id));
      note(sessions.size === 1, `${sessions.size} Claude Code sessions in one chat`);
    });

    // 6. The web: only with a request from outside the repository (it names a real product).
    if (env.KINEMATE_KINORA_WEB_ASK) {
      await request(6, "Look up a cylinder's stroke on the web", async (result, note) => {
        await say(page, env.KINEMATE_KINORA_WEB_ASK!);
        await answerRun(page, result);
        note(/Searching the web|Reading /.test(await steps(motion).innerText()), "no web tool row");
        const answer = result.words.at(-1)!;
        note(/\b[\w-]+\.(com|de|jp|net|org|eu|io|co\.uk)\b|https?:\/\//i.test(answer), "the answer names no site");
        if (env.KINEMATE_KINORA_WEB_EXPECT) note(answer.includes(env.KINEMATE_KINORA_WEB_EXPECT), `the answer doesn't say ${env.KINEMATE_KINORA_WEB_EXPECT}`);
      });
    }

    // 7. A step added by hand on an empty row; Kinora sets its time to match its neighbour.
    await request(7, "Set this step's time to match its neighbour", async (result, note) => {
      let before = await readMotion();
      const empty = (motion: MotionFile) => motion.groups.filter((group) => group.kind === "slide" && !motion.steps.some((step) => step.do === "move" && step.group === group.id));
      if (empty(before).length === 0) {
        // Every row has steps: the engineer empties a stopper's row with the Delete key first.
        const row = before.groups.find((group) => truthOf(group, truth) === "stop1" && before.steps.every((step) => step.do !== "move" || step.group !== group.id || !step.approved));
        if (!row) throw new Error("No row to empty");
        for (const step of before.steps.filter((found) => found.do === "move" && found.group === row.id)) {
          await barOf(dock, before, step).click();
          await page.keyboard.press("Delete");
        }
        before = await motionWhen((found) => empty(found).length > 0);
      }
      const group = empty(before)[0];
      // The playhead in the middle of the cycle, then the row's "+" there.
      const ruler = (await dock.getByRole("group", { name: "Ruler" }).boundingBox())!;
      await page.mouse.click(ruler.x + ruler.width / 2, ruler.y + ruler.height / 2);
      const name = dock.getByRole("list", { name: "Rows" }).getByText(group.name, { exact: true });
      await name.scrollIntoViewIfNeeded();
      const row = (await name.boundingBox())!;
      const lanes = (await dock.getByRole("group", { name: "Steps on the timeline" }).boundingBox())!;
      await page.mouse.move(lanes.x + lanes.width / 2, row.y + row.height / 2);
      await dock.getByRole("button", { name: `Add a step for ${group.name} here` }).click();
      const added = await motionWhen((found) => found.steps.length === before.steps.length + 1);
      const step = added.steps.find((found) => !before.steps.some((old) => old.id === found.id))!;
      await stepCard(page, added, step).getByRole("button", { name: "Chat with Kinora" }).click();
      await say(page, "Set this step's time to match its neighbour.");
      await answerRun(page, result);
      const after = await readMotion();
      const now = after.steps.find((found) => found.id === step.id);
      const { times } = timing(added.steps);
      const mine = times.get(step.id)!;
      const neighbours = added.steps.filter((other) => other.id !== step.id && ("after" in step.start && step.start.after === other.id || Math.abs(times.get(other.id)!.end - mine.start) < 0.02 || Math.abs(times.get(other.id)!.start - mine.end) < 0.02));
      note(neighbours.some((other) => other.time === now?.time), `its time is ${now?.time} s; its neighbours take ${neighbours.map((other) => `${other.id} ${other.time} s`).join(", ")}`);
      note(JSON.stringify(changedIds(added, after)) === JSON.stringify([step.id]), `it changed ${changedIds(added, after).join(", ") || "nothing"}`);
    });

    // 8. A loose ask from the / list: Kinora asks what it needs, then gives belts speeds, drives the pulleys and leaves no Wrong line.
    await request(8, "/real: make it move like the real machine", async (result, note) => {
      const before = await readMotion();
      await command(page, "real");
      const seen = await answerRun(page, result);
      const after = await readMotion();
      await writeFile(path.join(folder, "motion-real.json"), JSON.stringify(after, null, 2));
      for (const belt of after.belts) note((belt.speed ?? 0) > 0, `${belt.name} has no speed`);
      for (const id of ["pulleyTop", "pulleyBottom"]) {
        const pulley = groupOf(after, id);
        note(pulley?.kind === "turn" && !!pulley.drivenBy, `the ${id} pulley doesn't turn with its belt`);
        note(!after.steps.some((step) => step.do === "move" && step.group === pulley?.id), `the ${id} pulley still has steps`);
      }
      const wrong = wrongLines(after);
      note(wrong.length === 0, `Wrong lines left: ${wrong.join(" ")}`);
      note(seen.questions.length <= 4, `${seen.questions.length} questions`);
      result.info.push(`${seen.questions.length} questions (${seen.questions.map((asked) => asked.replace(/\s+/g, " ").slice(0, 120)).join(" / ")}), ${seen.changes.length} change cards, Wrong lines before ${wrongLines(before).length}, after ${wrong.length}`);
    });

    // 9. Fill the machine: the drawing shows fewer pallets than run in it, so Kinora adds copies at stations.
    await request(9, "/fill: 8 pallets in the machine at once", async (result, note) => {
      // A pallet group may name the pallet's assembly or its parts.
      const pallets = truth.groups.pallet.map((part) => `${truth.name}/${part}`);
      const isPallet = (part: string) => pallets.some((found) => found === part || found.startsWith(`${part}/`));
      await command(page, "fill", "There are 8 pallets in the machine at once.");
      const seen = await answerRun(page, result);
      const after = await readMotion();
      await writeFile(path.join(folder, "motion-fill.json"), JSON.stringify(after, null, 2));
      const things = carriedThings(after.groups).filter((thing) => thing.parts.some(isPallet));
      note(things.length === 8, `${things.length} pallets`);
      const stations = new Set(after.stations.map((station) => station.name));
      for (const copy of things.filter((thing) => thing.copyOf)) note(stations.has(copy.at!), `${copy.id} stands at ${copy.at}, which is no station`);
      const wrong = wrongLines(after);
      note(wrong.length === 0, `Wrong lines left: ${wrong.join(" ")}`);
      result.info.push(`${things.filter((thing) => thing.copyOf).length} copies, ${seen.questions.length} questions, ${seen.changes.length} change cards`);
    });

    // 10. A showcase tour from the / list: Kinora reads the tour guide, then films the whole machine and its movers, timed to real steps, with cameras of its own that follow the pallet; Use tour keeps it, and it plays.
    await request(10, "/tour: suggest a showcase tour", async (result, note) => {
      await command(page, "tour");
      const seen = await answerRun(page, result);
      const offer = card(page).getByRole("region", { name: "Tour Kinora suggests" });
      await expect(offer).toBeVisible();
      await offer.getByRole("button", { name: "Use tour" }).click();
      const lookFile = path.join(line.workspace.path, "modules", "infeed", "look.json");
      await expect.poll(async () => JSON.parse(await readFile(lookFile, "utf8").catch(() => "{}")).tours?.at(-1).shots?.length ?? 0).toBeGreaterThan(0);
      const shots: TourShot[] = JSON.parse(await readFile(lookFile, "utf8")).tours.at(-1).shots;
      await writeFile(path.join(folder, "tour.json"), JSON.stringify(shots, null, 2));
      const after = await readMotion();
      const steps = new Set(after.steps.map((step) => step.id));
      const overlaps = (a: string, b: string) => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
      // A shot shows the groups its parts touch, and the belt, group or carried thing its step moves.
      const owners = new Map(after.steps.map((step) => [step.id, ownerOf(step)]));
      const framed = shots.flatMap((shot) => after.groups.filter((group) => shot.parts?.some((part) => group.parts.some((own) => overlaps(part, own)))).flatMap((group) => truthOf(group, truth) ?? []));
      const shown = new Set([...framed, ...shots.flatMap((shot) => owners.get(shot.step ?? "") ?? [])]);
      note(shots.length >= 4 && shots.length <= 12, `${shots.length} shots`);
      note(shots.some((shot) => !shot.parts), "no shot of the whole machine");
      note(shots.filter((shot) => shot.step).length >= 2, "fewer than two shots wait for a step");
      note(shots.every((shot) => !shot.step || steps.has(shot.step)), "a shot waits for a step the cycle doesn't have");
      note(shown.size >= 3, `the shots show ${shown.size} things at work`);
      note(seen.changes.length === 0, `${seen.changes.length} change cards`);
      note(await card(page).getByText("Planning the tour").isVisible(), "it never read the tour guide");
      const pallets = new Set(carriedThings(after.groups).map((thing) => thing.id));
      const placed = shots.filter((shot) => shot.camera);
      note(placed.length >= 2, `${placed.length} shots place their own camera`);
      note(placed.some((shot) => pallets.has(dollyOf(shot)?.follow ?? "")), "no camera follows a pallet");
      // It plays from the Tour's chat card, and Escape ends it.
      await playTourOnce(page, offer.getByRole("listitem").first().getByRole("button"));
      result.info.push(`${shots.length} shots: ${shots.map((shot) => `${shot.title} (${shot.move}, ${shot.seconds} s${shot.step ? `, ${shot.step}` : ""}${shot.parts ? "" : ", whole"}${shot.camera ? `, camera${dollyOf(shot)?.follow ? ` following ${dollyOf(shot)!.follow}` : ""}` : ""})`).join(" / ")}; shown at work: ${[...shown].join(", ")}`);
    });
  } finally {
    await writeFile(path.join(folder, "results.json"), JSON.stringify({ sent, results }, null, 2));
    await writeFile(path.join(folder, "motion-end.json"), JSON.stringify(await readMotion().catch(() => null), null, 2));
    const rows = results.map((found) => `${found.request}. ${found.passed ? "passed" : "FAILED"} ${found.effort} ${found.turns} runs ${found.seconds.toFixed(0)} s US $${found.usd.toFixed(2)} ${found.tokens.out} out ${[...found.notes, ...found.info].join(" | ")}`);
    console.log(`${rows.join("\n")}\nAll tries so far: US $${(await spent()).toFixed(2)}. Kept in ${folder}`);
    await closeWindows(browser);
    await rm(line.parent, { recursive: true, force: true });
  }
});
