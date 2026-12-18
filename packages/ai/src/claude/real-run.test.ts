import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { runProgram } from "@kinemate/programs";
import { mergeProposal, type Proposal, type RunEvent, type Up } from "@kinemate/schema";
import { expect, it } from "vitest";
import { findClaudeCode } from "./find-claude-code.ts";
import { RUN_RECORDING, recordingText } from "./recording.ts";
import type { Run } from "../adapter.ts";
import { startClaudeRun as startRun } from "./run.ts";
import { runMessage } from "../run-prompt.ts";
import { PYTHON, REPO } from "./test-helpers.ts";
import { checkText, type PartBoxes } from "../timeline-text.ts";

// @local: one real run of your Claude Code (about US $0.30 of your plan). It prints what Claude
// does, the cost and, on the test conveyor, the score. Questions get no answer, so Claude goes
// with its evidence. Everything is kept in .cache/real-runs/. See docs/ai-runs.md.
//
//   KINEMATE_REAL_RUN=conveyor pnpm exec vitest run packages/ai/src/real-run.test.ts --silent=false
//
// KINEMATE_REAL_RUN can also be a STEP file of your own, with KINEMATE_REAL_RUN_UP=z when Z is up.
// Only the test conveyor can be scored, and only a run of it that gets every point is saved for
// the playback test, with KINEMATE_RECORD_RUN=1.
const WHAT = process.env.KINEMATE_REAL_RUN;
const MODEL = "claude-opus-5-5";
const SPENDING_LIMIT_USD = 2;
const TIME_LIMIT_MS = 15 * 60_000;

async function python(args: string[]) {
  const done = await runProgram(PYTHON, args, { env: { ...process.env, PYTHONUTF8: "1" }, timeoutMs: 10 * 60_000 });
  return { ...done, ok: done.code === 0 };
}

/** Builds the part list as the helper does: the worker's process and scan jobs. */
async function partList(step: string, folder: string) {
  const job = path.join(folder, "job");
  const made = { format: 1, step, sha256: "0".repeat(64), recipe: 1 };
  const jobs = [
    [job, { ...made, job: "process", out: job, reopen: path.join(job, "reopen.xbf") }],
    [path.join(folder, "scan"), { ...made, job: "scan", out: path.join(job, "tree.json") }],
  ] as const;
  for (const [at, request] of jobs) {
    await mkdir(at, { recursive: true });
    await writeFile(path.join(at, "request.json"), JSON.stringify(request));
    const done = await python(["-m", "kinemate_worker", at]);
    expect(done.ok, done.stderr).toBe(true);
  }
  return { tree: path.join(job, "tree.json"), parts: path.join(job, "parts.json") };
}

/**
 * Keeps each proposal the run hands in as the helper does: as the next pNNN in `proposals`, then
 * what holds what in it in `check`, so Kinora's `cycle` tool reads its draft as in the app.
 */
async function keepProposal(proposal: Proposal, proposals: string, check: string, parts: PartBoxes): Promise<string> {
  const id = `p${String((await readdir(proposals)).length + 1).padStart(3, "0")}`;
  await mkdir(path.join(proposals, id));
  await writeFile(path.join(proposals, id, "proposal.json"), JSON.stringify({ format: 1, proposal }));
  await writeFile(check, checkText(mergeProposal(null, id, proposal), parts));
  return id;
}

it.skipIf(!WHAT)(
  "@local finds what moves with your real Claude Code",
  async () => {
    const program = await findClaudeCode();
    expect(program, "Claude Code must be installed").toBeTruthy();
    const folder = path.join(REPO, ".cache", "real-runs", new Date().toISOString().replace(/[:.]/g, "-"));
    await mkdir(folder, { recursive: true });

    const conveyor = WHAT === "conveyor";
    if (conveyor) {
      const made = await python(["-c", "from kinemate_test_machines import main; main()", "conveyor", "--out", folder]);
      expect(made.ok, made.stderr).toBe(true);
    }
    const step = conveyor ? path.join(folder, "test-conveyor.step") : path.resolve(WHAT!);
    const lists = await partList(step, folder);
    const run = path.join(folder, "run");
    await mkdir(run, { recursive: true });
    const up: Up = process.env.KINEMATE_REAL_RUN_UP === "z" ? "z" : "y";
    // As the app gives a run in a module with nothing saved yet: no motion.json, no proposals.
    const request = {
      format: 1,
      ...lists,
      up,
      questions: path.join(run, "questions"),
      proposal: path.join(run, "proposal.json"),
      beat: path.join(run, "beat"),
      check: path.join(run, "check.txt"),
      motion: path.join(run, "motion.json"),
      proposals: path.join(run, "proposals"),
    };
    await mkdir(request.proposals);
    const parts: PartBoxes = JSON.parse(await readFile(lists.parts, "utf8")).parts;
    await writeFile(path.join(run, "request.json"), JSON.stringify({ ...request, answerWithin: 1800 }));

    const events: RunEvent[] = [];
    const messages: SDKMessage[] = [];
    let started: Run | undefined;
    const startedAt = performance.now();
    const say = (line: string) => console.log(`${((performance.now() - startedAt) / 1000).toFixed(0).padStart(4)} s  ${line}`);
    const claude = { kind: "claude-code" as const, program: program!, onMessage: (message: SDKMessage) => messages.push(message) };
    started = await startRun({
      python: PYTHON,
      folder: run,
      message: runMessage(""),
      model: MODEL,
      spendingLimitUsd: SPENDING_LIMIT_USD,
      timeLimitMs: TIME_LIMIT_MS,
      onProposal: (proposal) => keepProposal(proposal, request.proposals, request.check, parts),
      onEvent(event) {
        events.push(event);
        if (event.type === "text") say(event.text.trim());
        if (event.type === "tool") say(`→ ${event.words}`);
        if (event.type === "tool-end" && event.failed) say("  (failed)");
        if (event.type === "question") {
          say(`? ${event.question} [${event.options.join(" / ")}]: no answer`);
          void started?.answer(event.id, null);
        }
      },
    }, claude);
    const end = await started.ended;
    await writeFile(path.join(run, "events.jsonl"), events.map((event) => `${JSON.stringify(event)}\n`).join(""));

    const answers = messages.flatMap((m) => (m.type === "user" && Array.isArray(m.message.content) ? m.message.content : []));
    const sizes = answers.flatMap((b) => (b.type === "tool_result" ? [JSON.stringify(b.content).length] : []));
    const tools = events.filter((event) => event.type === "tool").length;
    console.log(
      [
        `Ended: ${end.end}${end.message ? ` (${end.message})` : ""}`,
        `${end.seconds.toFixed(0)} s, ${tools} tool calls, US $${end.usd.toFixed(4)}${end.usdExact ? "" : " (estimate)"}`,
        `Tokens: ${JSON.stringify(end.tokens)}`,
        `Longest tool answer: ${Math.max(0, ...sizes)} characters`,
        `Kept in ${folder}`,
      ].join("\n"),
    );
    expect(end.end).toBe("done");
    const proposal = await readFile(request.proposal, "utf8").catch(() => undefined);
    expect(proposal, "Claude handed in no proposal").toBeTruthy();
    if (!conveyor) return;

    const scored = await python(["-m", "kinemate_test_machines.score", request.proposal, path.join(folder, "test-conveyor.truth.json")]);
    console.log(scored.stdout);
    await writeFile(path.join(run, "score.txt"), scored.stdout);
    if (scored.ok && process.env.KINEMATE_RECORD_RUN) await writeFile(RUN_RECORDING, recordingText(messages));
    expect(scored.ok, "Not every point is right").toBe(true);
  },
  20 * 60_000,
);
