import { randomUUID } from "node:crypto";
import { type Checkpoint, checkpointsOf, draftsAt, keptDrafts, lastRewind, type RewindLook, type RunEvent, sameCheckpoint, shownEvents, turnStart } from "@kinemate/schema";
import {
  type ChatRef,
  checkpointNow,
  continueChat,
  currentRevision,
  type HeldLock,
  KinemateError,
  listProposals,
  readCheckpoint,
  saveCheckpoint,
  saveVersion,
  shareCheckpoints,
  switchMark,
  switchToCheckpoint,
} from "@kinemate/workspace";
import { say } from "@kinemate/words";
import type { ModuleRef } from "@/server/module-ref";
import { editsByHand } from "./by-hand";

/** What to do: rewind to just before the message of turn `turn` (0 is the first the chat shows), or take back rewind `undo`, the chat's newest. */
export type Rewind = { turn: number; keepsChat: boolean } | { undo: string };

/** Kinemate kept nothing of the machine at this message: it is from before it did, or a recorded run's. */
export class NoCheckpointError extends KinemateError {
  constructor() {
    super("NO_CHECKPOINT", say("ai.chat.noCheckpoint"));
  }
}

/** The module is on another STEP file since, whose parts have other names. Nothing changed. */
export class OtherStepFileError extends KinemateError {
  constructor() {
    super("OTHER_STEP_FILE", say("ai.chat.otherStepFile"));
  }
}

/** The rewind asked about is undone already, or a newer one came after it. */
export class RewindGoneError extends KinemateError {
  constructor() {
    super("REWIND_GONE", say("ai.chat.rewindGone"));
  }
}

/** The turn `turn` of a chat's `shown` events: what was sent, and the machine before it. */
function messageAt(shown: readonly RunEvent[], turn: number) {
  const sent = shown[turnStart(shown, turn) ?? shown.length];
  if (sent?.type !== "turn" || !sent.point) throw new NoCheckpointError();
  return { ...sent, point: sent.point };
}

/** What the menu of turn `turn` of `chat`, with these `events`, says. Writes nothing. */
export async function lookAtRewind({ root, moduleId }: ModuleRef, chat: ChatRef, events: readonly RunEvent[], turn: number): Promise<RewindLook> {
  const shown = shownEvents(events);
  const { point } = messageAt(shown, turn);
  if ((await currentRevision(root, moduleId)) !== point.revision) return { otherFile: true };
  const [now, was, listed] = await Promise.all([checkpointNow(root, moduleId), readCheckpoint(chat, point), listProposals(root, moduleId)]);
  const since = shown.slice(turnStart(shown, turn));
  const handedIn = new Set([...Object.values(draftsAt(point)), ...since.flatMap((event) => (event.type === "proposal" ? [event.proposal] : []))]);
  const edits = editsByHand(was, now.machine, since, listed.filter(({ id }) => handedIn.has(id)));
  return { otherFile: false, changed: !sameCheckpoint(now.point, point), edits };
}

/**
 * What the Undo of rewind `last` puts back, with the machine `now`: what was there before the rewind. A draft of Kinora's handed
 * in since waits on, in place of one that waited in its cycle then, as a newer one always does: you never saw it go.
 */
function undoneTo({ before, to }: { before: Checkpoint; to: Checkpoint }, now: Checkpoint): Checkpoint {
  const left = draftsAt(to);
  const since = Object.entries(draftsAt(now)).filter(([cycle, draft]) => draft !== left[cycle]);
  return since.length > 0 ? { ...withoutDrafts(before), ...keptDrafts({ ...draftsAt(before), ...Object.fromEntries(since) }) } : before;
}
const withoutDrafts = (point: Checkpoint): Checkpoint => ({ ...point, draft: undefined, drafts: undefined });

/** Whether `now` is the machine a rewind left, whatever Kinora handed in since. */
const untouched = (now: Checkpoint, left: Checkpoint) => sameCheckpoint(withoutDrafts(now), withoutDrafts(left));

/**
 * Rewinds the machine of `chat`, whose events are `events`, or takes its newest rewind back, for the module's
 * builder. Everything that can refuse it does so before `stop`, which ends Kinora's run and waits until it has written all.
 * The machine as it is then is kept in the chat first, so no crash after that loses it, then the chat's file gets the event,
 * on the disk for sure, and the machine changes last, in one step. When it doesn't, the chat says so (`rewind-failed`), at once or,
 * after a crash, as it is read back (`unfinishedRewind`). An Undo that would lose what was made since the rewind saves it as a version
 * first. Gives each event it added to the file to `add`.
 */
export async function rewindMachine(held: HeldLock, chat: ChatRef, events: () => readonly RunEvent[], how: Rewind, { stop, add, at }: { stop: () => Promise<unknown>; add: (event: RunEvent) => void; at: () => number }): Promise<void> {
  const file = continueChat(chat.workspaceId, chat.moduleId, chat.id);
  const shown = shownEvents(events());
  const last = "undo" in how ? lastRewind(shown) : undefined;
  if ("undo" in how && last?.id !== how.undo) throw new RewindGoneError();
  const sent = "undo" in how ? undefined : messageAt(shown, how.turn);
  const back = last ? last.before : sent!.point;
  if ((await currentRevision(held.root, held.moduleId)) !== back.revision) throw new OtherStepFileError();
  const machine = await readCheckpoint(chat, back);
  await stop();

  const before = await saveCheckpoint(held, chat);
  const to = last ? undoneTo(last, before) : back;
  if (last && !untouched(before, last.to)) await saveVersion(held, "Before undoing a rewind");
  const was = (await switchMark(held.root, held.moduleId)) || undefined;
  // With nothing to put back the machine stays as it is, and so does what waits on it.
  const nothing = sameCheckpoint(before, to);
  const mark = nothing ? was : randomUUID();
  const event: RunEvent = last
    ? { type: "rewind-undone", id: last.id, was, mark, at: at() }
    : { type: "rewound", id: randomUUID(), turn: (how as { turn: number }).turn, sentAt: sent!.at, keepsChat: (how as { keepsChat: boolean }).keepsChat, before, to, was, mark, at: at() };
  try {
    // On the disk before the switch: a power cut must never keep the switch and lose the way back.
    await file.add(event, { flush: true });
    if (!nothing) await switchToCheckpoint(held, to, machine, mark!);
  } catch (error) {
    if (nothing) throw error;
    // The machine is as it was, so the chat is too, also when its line came as far as the file.
    const failed: RunEvent = { type: "rewind-failed", mark: mark!, at: at() };
    await file.add(failed).catch(() => {});
    add(event);
    add(failed);
    throw error;
  }
  add(event);
}

/** Gives the new chat of an edited message the machines its `events` can go back to. Fails when it can't: the chat it takes the place of may hold the only copy of your work from before a rewind, so that one stays. */
export const shareChatCheckpoints = (from: ChatRef, to: ChatRef, events: readonly RunEvent[]): Promise<void> => shareCheckpoints(from, to, checkpointsOf(events));

/** Keeps the machine as a message is sent. One that can't be kept, such as on a full disk, never holds the message back. */
export const checkpointOf = (held: HeldLock, chat: ChatRef): Promise<Checkpoint | undefined> =>
  saveCheckpoint(held, chat).catch((error: unknown) => {
    console.error("Kinemate couldn't keep the machine to rewind to:", error);
    return undefined;
  });

/**
 * What Kinora must be told with the next message when the machine was rewound since her last turn, or that was undone, in
 * a chat she remembers: without it she would take her own changes for still made.
 */
export function rewindText(events: readonly RunEvent[]): string | undefined {
  const start = events.findLastIndex((event) => event.type === "turn");
  const since = events.slice(start + 1);
  const undone = new Set(since.flatMap((event) => (event.type === "rewind-undone" ? [event.id] : [])));
  const rewound = since.findLast((event) => event.type === "rewound" && !undone.has(event.id));
  if (rewound?.type === "rewound" && rewound.keepsChat) {
    const shown = shownEvents(events);
    const sent = shown[turnStart(shown, rewound.turn) ?? shown.length];
    const words = sent?.type === "turn" ? sent.message.trim() : "";
    return `Since your last turn the engineer rewound the machine to how it was just before they sent ${words ? `"${words}"` : "an earlier message, which asked you to find what moves"}. Everything changed after that is gone from the motion, the tours, the look and the placement, also what you changed or handed in and what they approved. The chat stayed. Go by the timeline as it is now.`;
  }
  const earlier = new Set(events.slice(0, start + 1).flatMap((event) => (event.type === "rewound" ? [event.id] : [])));
  if ([...undone].some((id) => earlier.has(id))) return "Since your last turn the engineer took back their rewind of the machine: it is again as it was before that rewind, and what was changed after it is gone. Go by the timeline as it is now.";
  return undefined;
}
