import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import type { RunEvent, Up } from "@kinemate/schema";
import { expect, it } from "vitest";
import { findClaudeCode } from "./find-claude-code.ts";
import { RUN_RECORDING, recordingText } from "./recording.ts";
import type { Run } from "../adapter.ts";
import { startClaudeRun as startRun } from "./run.ts";
import { runMessage } from "../run-prompt.ts";
import { PYTHON, REPO } from "./test-helpers.ts";
import { keepProposal, narrator, partList, realRunFolder, score, testMachine } from "../testing/real-machine.ts";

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

it.skipIf(!WHAT)(
  "@local finds what moves with your real Claude Code",
  async () => {
    const program = await findClaudeCode();
    expect(program, "Claude Code must be installed").toBeTruthy();
    const folder = path.join(REPO, ".cache", "real-runs", new Date().toISOString().replace(/[:.]/g, "-"));
    await mkdir(folder, { recursive: true });

    const conveyor = WHAT === "conveyor";
    const machine = conveyor ? await testMachine("conveyor", folder) : { step: path.resolve(WHAT!), truth: "" };
    const lists = await partList(machine.step, folder);
    const run = path.join(folder, "run");
    const up: Up = process.env.KINEMATE_REAL_RUN_UP === "z" ? "z" : "y";
    const { request, parts } = await realRunFolder(run, lists, up);

    const events: RunEvent[] = [];
    const messages: SDKMessage[] = [];
    let started: Run | undefined;
    const tell = narrator(() => started);
    const claude = { kind: "claude-code" as const, program: program!, onMessage: (message: SDKMessage) => messages.push(message) };
    started = await startRun({
      python: PYTHON,
      folder: run,
      message: runMessage(""),
      model: MODEL,
      spendingLimitUsd: SPENDING_LIMIT_USD,
      quietLimitMs: TIME_LIMIT_MS,
      onProposal: (proposal) => keepProposal(proposal, request.proposals, request.check, parts),
      onEvent(event) {
        events.push(event);
        tell(event);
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

    const scored = await score(request.proposal, machine.truth);
    console.log(scored.stdout);
    await writeFile(path.join(run, "score.txt"), scored.stdout);
    if (scored.ok && process.env.KINEMATE_RECORD_RUN) await writeFile(RUN_RECORDING, recordingText(messages));
    expect(scored.ok, "Not every point is right").toBe(true);
  },
  20 * 60_000,
);
