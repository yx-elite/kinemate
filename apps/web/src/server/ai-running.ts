import type { Run } from "@kinemate/ai";
import type { AskedKinora } from "@kinemate/schema";
import type { Place } from "./kinora-signs";

/** One question of the compare page Kinora was asked, with its run. */
export type Ask = AskedKinora & {
  /** The module it is about, by `moduleKey`, with its name and the newer revision. */
  key: string;
  moduleName: string;
  to: string;
  /** The module and its workspace as the pages know them, once known. */
  place?: Place;
  /** You looked at the module since her answer came, so no sign says so any more. */
  seen?: boolean;
  run?: Run;
  /** The stop asked for: a run that still starts ends with it, and an answer that comes later doesn't count. */
  stopWith?: Parameters<Run["stop"]>[0];
  /** Forgotten, but its run hasn't ended yet: no page shows it, and the next run still waits for it. */
  hidden?: boolean;
  /** Its run ended and wrote everything. */
  over?: boolean;
  /** Done once its usage line is written and its folder is gone. */
  finished?: Promise<void>;
};

/** The questions asked since the helper started, and the pages that wait for news of them. `folders` are the work folders in use, by number. */
export type AsksKept = { asks: Set<Ask>; news: number; waiting: Set<() => void>; folders: Set<number> };

const KEY = Symbol.for("kinemate.ai-asks.kept");

/** What the helper keeps of the questions, on globalThis like the runs of the chats: both must know of each other, as a module has only one run at a time. */
export function keptAsks(): AsksKept {
  const store = globalThis as { [KEY]?: AsksKept };
  return (store[KEY] ??= { asks: new Set(), news: 0, waiting: new Set(), folders: new Set() });
}

/** Ends a question's run, now or once it has started. Also one that has its answer: the AI may still work, which costs. */
export function stopAsk(ask: Ask, end: NonNullable<Ask["stopWith"]>) {
  ask.stopWith ??= end;
  ask.run?.stop(end);
}

/** Ends the runs of the questions that have their answer, before a new run waits for them: a program that hangs would hold up that start, and every save behind it. */
export function stopAnswered(asks: readonly Ask[]) {
  for (const ask of asks) if (ask.reply) stopAsk(ask, "stopped");
}

/** Wakes every page in `waiting`. */
export function wakeAll(waiting: Set<() => void>) {
  for (const resolve of waiting) resolve();
  waiting.clear();
}

/** Waits among `waiting` for news, `waitMs` at most. */
export function newsOrTimeout(waiting: Set<() => void>, waitMs: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      waiting.delete(done);
      resolve();
    };
    const timer = setTimeout(done, waitMs);
    waiting.add(done);
  });
}
