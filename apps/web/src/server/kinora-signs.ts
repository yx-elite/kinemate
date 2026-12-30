import type { AskedKinora, KinoraSign, KinoraSigns, RunEnd, RunEvent } from "@kinemate/schema";

/** A module and its workspace, by the ids the pages know them by. */
export type Place = { workspace: string; module: string };

/** One run of Kinora's, as far as its sign needs it: a chat with its events, or a question of the compare page with its reply. */
type Signed = { place?: Place; seen?: boolean } & ({ events: readonly RunEvent[]; ended: boolean } | Pick<AskedKinora, "reply">);

/** How a run ended, as its sign says it. One you stopped yourself needs none. */
const endSign = (end: RunEnd | undefined): KinoraSign | undefined => (end === undefined || end === "stopped" || end === "app-closed" ? undefined : end === "done" ? "done" : "bad");

/** Whether Kinora waits for you in the newest turn: for an answer, an Allow or an Accept. */
function waitsForYou(events: readonly RunEvent[]): boolean {
  const open = new Set<string>();
  for (const event of events) {
    if (event.type === "turn") open.clear();
    else if (event.type === "question" || event.type === "permission" || (event.type === "change" && event.ask)) open.add(event.id);
    else if (event.type === "answer" || event.type === "permitted" || event.type === "change-end") open.delete(event.id);
  }
  return open.size > 0;
}

function signOf(run: Signed): KinoraSign | undefined {
  if ("events" in run) {
    if (!run.ended) return waitsForYou(run.events) ? "ask" : "work";
    const end = run.events.findLast((event) => event.type === "end");
    return run.seen ? undefined : endSign(end?.type === "end" ? end.end : undefined);
  }
  if (!run.reply) return "work";
  if (run.seen) return undefined;
  return run.reply.says === "nothing" ? endSign(run.reply.end) : "done";
}

const same = (a: Place, b: Place) => a.workspace === b.workspace && a.module === b.module;

/** The sign of each module with a run that has one. While Kinora works on a module, how an earlier run there ended says nothing. */
export function signsOf(runs: readonly Signed[]): KinoraSigns {
  const signs = runs.flatMap((run) => {
    const sign = signOf(run);
    return sign && run.place ? [{ ...run.place, sign }] : [];
  });
  const goes = ({ sign }: { sign: KinoraSign }) => sign === "work" || sign === "ask";
  return signs.filter((one) => goes(one) || !signs.some((other) => goes(other) && same(one, other)));
}

/** Marks the runs on `place` that ended as looked at. One that goes on still tells you how it ends. */
export function looked(runs: readonly Signed[], place: Place): void {
  for (const run of runs) {
    const sign = signOf(run);
    if (run.place && same(run.place, place) && (sign === "done" || sign === "bad")) run.seen = true;
  }
}
