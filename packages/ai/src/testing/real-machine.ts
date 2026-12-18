import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { runProgram } from "@kinemate/programs";
import { mergeProposal, type Proposal, type RunEvent, type Up } from "@kinemate/schema";
import type { Run } from "../adapter.ts";
import { checkText, type PartBoxes } from "../timeline-text.ts";
import { PYTHON } from "./index.ts";

// For real runs on your own computer, with any provider: a test machine or your own STEP file, its
// part list built as the helper builds it, and a run folder as the app gives a module with nothing
// saved yet. Used by the real Claude Code run (`claude/real-run.test.ts`) and the ACP recorder
// (`scripts/record-turn.ts`).

/** Runs the worker's Python with `args`. */
export async function python(args: string[]) {
  const done = await runProgram(PYTHON, args, { env: { ...process.env, PYTHONUTF8: "1" }, timeoutMs: 10 * 60_000 });
  return { ...done, ok: done.code === 0 };
}

/** Builds a test machine, such as "conveyor", into `folder`, and gives its STEP and truth files. */
export async function testMachine(kind: string, folder: string): Promise<{ step: string; truth: string }> {
  const made = await python(["-c", "from kinemate_test_machines import main; main()", kind, "--out", folder]);
  if (!made.ok) throw new Error(`The test machine wasn't made: ${made.stderr}`);
  return { step: path.join(folder, `test-${kind}.step`), truth: path.join(folder, `test-${kind}.truth.json`) };
}

/** Builds the part list as the helper does: the worker's process and scan jobs. */
export async function partList(step: string, folder: string): Promise<{ tree: string; parts: string }> {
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
    if (!done.ok) throw new Error(`The part list wasn't built: ${done.stderr}`);
  }
  return { tree: path.join(job, "tree.json"), parts: path.join(job, "parts.json") };
}

/** A run folder in `run` for the part list `lists`, as the app gives a run in a module with nothing saved yet: no motion.json, no proposals. */
export async function realRunFolder(run: string, lists: { tree: string; parts: string }, up: Up) {
  await mkdir(run, { recursive: true });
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
  await mkdir(request.proposals, { recursive: true });
  await writeFile(path.join(run, "request.json"), JSON.stringify({ ...request, answerWithin: 1800 }));
  const parts: PartBoxes = JSON.parse(await readFile(lists.parts, "utf8")).parts;
  return { request, parts };
}

/**
 * Keeps each proposal the run hands in as the helper does: as the next pNNN in `proposals`, then
 * what holds what in it in `check`, so Kinora's `cycle` tool reads its draft as in the app.
 */
export async function keepProposal(proposal: Proposal, proposals: string, check: string, parts: PartBoxes): Promise<string> {
  const id = `p${String((await readdir(proposals)).length + 1).padStart(3, "0")}`;
  await mkdir(path.join(proposals, id));
  await writeFile(path.join(proposals, id, "proposal.json"), JSON.stringify({ format: 1, proposal }));
  await writeFile(check, checkText(mergeProposal(null, id, proposal), parts));
  return id;
}

/** Scores a handed-in proposal against a test machine's truth file. `ok` when every point is right. */
export async function score(proposal: string, truth: string) {
  return python(["-m", "kinemate_test_machines.score", proposal, truth]);
}

/**
 * Prints a real run as it goes, with the seconds since the start: Kinora's words, each tool and
 * each failed tool. A question gets no answer, so Kinora goes with its evidence. `run` gives the run
 * once it started. Gives what to call with each event.
 */
export function narrator(run: () => Run | undefined): (event: RunEvent) => void {
  const startedAt = performance.now();
  const say = (line: string) => console.log(`${((performance.now() - startedAt) / 1000).toFixed(0).padStart(4)} s  ${line}`);
  return (event) => {
    if (event.type === "text") say(event.text.trim());
    if (event.type === "tool") say(`→ ${event.words}`);
    if (event.type === "tool-end" && event.failed) say(`  (failed${event.why ? `: ${event.why}` : ""})`);
    if (event.type === "question") {
      say(`? ${event.question} [${event.options.join(" / ")}]: no answer`);
      void run()?.answer(event.id, null);
    }
  };
}
