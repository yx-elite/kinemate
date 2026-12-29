import type { Run } from "@kinemate/ai";
import type { AskedKinora } from "@kinemate/schema";

/** One question of the compare page Kinora was asked, with its run. */
export type Ask = AskedKinora & {
  /** The module it is about, by `moduleKey`, with its name and the newer revision. */
  key: string;
  moduleName: string;
  to: string;
  run?: Run;
  /** A stop asked for while the run was starting. */
  stopWith?: Parameters<Run["stop"]>[0];
  /** Done once its usage line is written and its folder is gone. */
  finished?: Promise<void>;
};

/** The questions asked since the helper started, and the pages that wait for news of them. */
export type AsksKept = { asks: Set<Ask>; news: number; waiting: Set<() => void> };

const KEY = Symbol.for("kinemate.ai-asks.kept");

/** What the helper keeps of the questions, on globalThis like the runs of the chats: both must know of each other, as only one run goes on at a time. */
export function keptAsks(): AsksKept {
  const store = globalThis as { [KEY]?: AsksKept };
  return (store[KEY] ??= { asks: new Set(), news: 0, waiting: new Set() });
}

/** Ends a question's run, now or once it has started. */
export function stopAsk(ask: Ask, end: NonNullable<Ask["stopWith"]>) {
  if (ask.reply) return;
  if (ask.run) ask.run.stop(end);
  else ask.stopWith = end;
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
