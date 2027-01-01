import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { NO_COST, type Recording, type RecordedTurn, type RunEvent } from "@kinemate/schema";
import type { Ending, Run, RunSettings } from "./adapter.ts";
import { type AttemptInput, startRunWith } from "./run.ts";

/** How long the whole recording takes to play, not counting the time you take to answer. */
const PLAY_MS = 40_000;
const LOOK_EVERY_MS = 100;
/** The run's one question. */
const QUESTION = "q1";

/** What the chat says of a turn that plays `recording`. */
export const recordedTurn = ({ before, ways }: Recording): RecordedTurn => ({ seconds: ways[0]!.seconds, events: before.length + ways[0]!.after.length });

/** Words take longer to read than a tool use does. */
const weight = (event: RunEvent) => (event.type === "text" ? 4 : event.type === "tool" ? 1 : 0);
const weightOf = (events: readonly RunEvent[]) => events.reduce((sum, event) => sum + weight(event), 0);

/** A run that plays a recording. `skip` goes to its end at once: a question that waits gets the answer Kinora recommends. */
export type RecordedRun = Run & { skip(): void };

/**
 * Plays a recorded run as if Kinora worked now, on the shared run, so its question, its hand-in and Stop all go the usual
 * way. No program starts, no AI is asked and nothing is sent.
 */
export async function startRecording(recording: Recording, settings: RunSettings, playMs = PLAY_MS): Promise<RecordedRun> {
  const hurry = new AbortController();
  const best = recording.ways[0]!;
  const each = playMs / Math.max(1, weightOf(recording.before) + weightOf(best.after));

  async function play(events: readonly RunEvent[], { emit, tools, signal }: AttemptInput, handIn?: string) {
    const either = AbortSignal.any([signal, hurry.signal]);
    for (const event of events) {
      if (signal.aborted) return;
      if (event.type === "tool") tools.start(event.id, { name: event.tool ?? "", kind: event.id === handIn ? "toolbox" : "other" }, {});
      if (event.type !== "tool-end" || tools.end(event.id, event.failed).length > 0) emit(event);
      await sleep(weight(event) * each, undefined, { signal: either }).catch(() => {});
    }
  }

  async function wayFor({ request, signal }: AttemptInput) {
    const { question, ways } = recording;
    await writeFile(path.join(request.questions, `${QUESTION}.question.json`), JSON.stringify({ format: 1, question, options: ways.map((way) => way.answer), recommended: [best.answer] }));
    const file = path.join(request.questions, `${QUESTION}.answer.json`);
    while (!signal.aborted) {
      const text = await readFile(file, "utf8").catch(() => undefined);
      if (text !== undefined) return ways.find((way) => way.answer === (JSON.parse(text) as { answer: string | null }).answer) ?? best;
      if (hurry.signal.aborted) await started.answer(QUESTION, best.answer);
      await sleep(LOOK_EVERY_MS, undefined, { signal }).catch(() => {});
    }
    return best;
  }

  async function run(input: AttemptInput): Promise<Ending> {
    await play(recording.before, input);
    if (input.signal.aborted) return { end: "stopped" };
    const way = await wayFor(input);
    // The run saves the proposal as its last hand-in ends.
    await writeFile(input.request.proposal, JSON.stringify(way.proposal));
    const last = way.after.findLast((event) => event.type === "tool" && event.tool === "submit_proposal");
    await play(way.after, input, last?.type === "tool" ? last.id : undefined);
    return { end: "done" };
  }

  const started = await startRunWith(
    {
      capabilities: { permissionPrompts: false, planLimit: false, resume: false, webSearch: false, exactCost: true, paysPerRun: false, messages: "next-turn" },
      workFolder: "work",
      start: (input) => {
        const ending = run(input);
        // Stop waits for the last write, so nothing comes into the run's folder once it ended.
        return { ending, pid: () => undefined, stop: () => ending.then(() => {}, () => {}), cost: () => NO_COST, models: () => new Map() };
      },
    },
    settings,
  );
  return { ...started, skip: () => hurry.abort() };
}
