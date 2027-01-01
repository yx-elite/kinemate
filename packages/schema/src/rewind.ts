import { z } from "zod";
import type { Checkpoint, RunEvent } from "./ai-run.ts";

/**
 * What a rewind to a message would do, for its menu. `otherFile` when the module is on another STEP file since, so it
 * can't. `changed` says whether the machine differs from then, and `edits` about how many things were changed by hand after the message.
 */
export const RewindLook = z.discriminatedUnion("otherFile", [z.object({ otherFile: z.literal(true) }), z.object({ otherFile: z.literal(false), changed: z.boolean(), edits: z.number().int().min(0) })]);
export type RewindLook = z.infer<typeof RewindLook>;

type Rewound = Extract<RunEvent, { type: "rewound" }>;

/** The changes of Kinora's among `events` that went into the machine. */
const applied = (events: readonly RunEvent[]) => events.flatMap((event) => (event.type === "change-end" && event.result === "applied" ? [event.id] : []));

/** That Kinora's changes in `events` are no longer in the machine, as an event, or nothing when there are none. */
const gone = (events: readonly RunEvent[]): RunEvent[] => {
  const ids = applied(events);
  return ids.length > 0 ? [{ type: "undone", ids }] : [];
};

/** `events` with the changes made on the module's switch `was` now on `mark`: a rewind leaves the STEP file, so they stay ones you can undo. */
const moved = (events: readonly RunEvent[], was: string | undefined, mark: string | undefined): RunEvent[] =>
  events.map((event) => (event.type === "change-end" && event.result === "applied" && event.mark === was ? { ...event, mark } : event));

/** A chat's `events` but for every rewind, and every Undo of one, that never reached the machine. */
function settledEvents(events: readonly RunEvent[]): RunEvent[] {
  const failed = new Set(events.flatMap((event) => (event.type === "rewind-failed" ? [event.mark] : [])));
  return failed.size === 0 ? [...events] : events.filter((event) => event.type !== "rewind-failed" && !((event.type === "rewound" || event.type === "rewind-undone") && event.mark !== undefined && failed.has(event.mark)));
}

/** Where turn `turn` (0 is the first) starts among a chat's `events`, or undefined when there is no such turn. */
export function turnStart(events: readonly RunEvent[], turn: number): number | undefined {
  const starts = events.flatMap((event, at) => (event.type === "turn" ? [at] : []));
  // A chat from before turns has no event for its first one: it starts at the first event.
  if (events[0]?.type !== "turn") starts.unshift(0);
  return starts[turn];
}

/**
 * A chat's events as its engineer sees them now. A chat file keeps everything that ever happened, so a rewind is
 * one more event in it, and its Undo another. Here a rewind takes the turns it went back over away, or, when it kept the
 * chat, says that their changes are gone from the machine. What you had undone since the message is back in it. Its line stays
 * while the chat goes on, also when an edited message takes the turns round it away, and its Undo brings back what showed
 * before it, followed by the turns sent since, whose changes are gone. A change from before stays one you can undo.
 * The line of messages that wait isn't in it, as it is no part of any turn: see `waitingLine`.
 */
export function shownEvents(all: readonly RunEvent[]): RunEvent[] {
  const events = all.filter((event) => event.type !== "waiting");
  if (!events.some((event) => event.type === "rewound")) return events;
  /** What showed as each rewind came. */
  const before = new Map<string, RunEvent[]>();
  let shown: RunEvent[] = [];
  for (const event of settledEvents(events)) {
    if (event.type === "rewound") {
      before.set(event.id, shown);
      const all = moved(shown, event.was, event.mark);
      const start = turnStart(all, event.turn) ?? all.length;
      const since = event.keepsChat ? all.slice(start).filter((one) => one.type !== "undone") : [];
      shown = [...all.slice(0, start), ...since, ...gone(since), event];
    } else if (event.type === "rewind-undone") {
      const line = shown.findIndex((one) => one.type === "rewound" && one.id === event.id);
      const rewind = shown[line];
      if (rewind?.type !== "rewound") continue;
      const since = shown.slice(line + 1).filter((one) => one.type !== "undone");
      shown = [...moved(before.get(event.id) ?? [], rewind.was, event.mark), ...since, ...gone(since)];
    } else if (event.type === "turn" && event.from !== undefined) {
      const start = turnStart(shown, event.from) ?? shown.length;
      // The machine stays as it is, and so does what the lines say of it.
      shown = [...shown.slice(0, start), ...shown.slice(start).filter((one) => one.type === "rewound" || one.type === "undone"), event];
    } else shown.push(event);
  }
  return shown;
}

/**
 * The events of the turns Kinora's session still goes with, among all of a chat's `events`: those since the chat last went back
 * to before some of its turns, or got them back after others were sent. She starts anew then, from the chat as it shows.
 */
export function rememberedEvents(events: readonly RunEvent[]): RunEvent[] {
  const settled = settledEvents(events);
  /** Where what she knew as each rewind came started, and how many turns there were. */
  const before = new Map<string, { start: number; turns: number }>();
  let [start, turns] = [0, 0];
  settled.forEach((event, at) => {
    if (event.type === "turn") turns += 1;
    if (event.type === "rewound" && !event.keepsChat) {
      before.set(event.id, { start, turns });
      start = at + 1;
    }
    const was = event.type === "rewind-undone" ? before.get(event.id) : undefined;
    if (was) start = was.turns === turns ? was.start : at + 1;
  });
  return settled.slice(start);
}

/**
 * The end of a rewind, or of an Undo, that a crash stopped between its line in the chat and the switch of the machine:
 * the module's last switch is still the one from before it (`mark`, or "" for none). Undefined when there is none.
 */
export function unfinishedRewind(events: readonly RunEvent[], mark: string): RunEvent | undefined {
  const last = settledEvents(events).findLast((event) => event.type === "rewound" || event.type === "rewind-undone");
  if (last?.type !== "rewound" && last?.type !== "rewind-undone") return undefined;
  return last.mark !== undefined && last.mark !== last.was && (last.was ?? "") === mark ? { type: "rewind-failed", mark: last.mark } : undefined;
}

/** The newest rewind among a chat's `shown` events, the one Undo takes back: one from before it goes back after it. */
export const lastRewind = (shown: readonly RunEvent[]): Rewound | undefined => shown.findLast((event): event is Rewound => event.type === "rewound");

/** Every machine a chat's `events` can go back to. */
export const checkpointsOf = (events: readonly RunEvent[]): Checkpoint[] =>
  events.flatMap((event) => (event.type === "turn" && event.point ? [event.point] : event.type === "rewound" ? [event.before, event.to] : []));
