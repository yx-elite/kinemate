import { createHash } from "node:crypto";
import path from "node:path";
import type { Conversation } from "@kinemate/make/conversation";
import type { MakeTalk } from "@kinemate/schema";
import { forgetDesignRoom, type HeldLock, localChatsFolder } from "@kinemate/workspace";
import { moduleKey, type ModuleRef } from "./module-ref";

// The designs this helper has in its memory, apart from `make.ts`, so whoever ends building or deletes a module ends them too.

/** A module has one talk of each kind: the machine Kinora makes, and the change she plans. */
export type Kind = "make" | "change";
/**
 * A talk, and the lock it writes with: without one it is only looked at. `window` may build changes with each call, so the session asks for
 * the one that spoke last. `stamp` says which files a talk without a lock was read from.
 */
export type Kept<Session = Conversation<MakeTalk>> = { session: Session; held: HeldLock | undefined; window: string; stamp: string };

/** A talk that opens, and what it is once it is there, for a question that can't wait. */
type Opened = { talk: Promise<Kept>; now?: Kept };

const KEY = Symbol.for("kinemate.make.sessions");
/** They live on globalThis, like the builders' locks: what is on goes on when the page is closed. */
const talks = () => ((globalThis as { [KEY]?: Map<string, Opened> })[KEY] ??= new Map<string, Opened>());
const keysOf = (module: ModuleRef) => (["make", "change"] as const).map((kind) => keyOf(kind, module));
const keyOf = (kind: Kind, module: ModuleRef) => `${kind} ${moduleKey(module)}`;

/** Where the AI program of a talk works. */
export const roomOf = (kind: Kind, module: ModuleRef) => path.join(localChatsFolder(), `${kind}-${createHash("sha256").update(moduleKey(module)).digest("hex").slice(0, 16)}`);

/** The talk of its kind in `module`, as it is when it still `fits`, else what `start` opens, once the old one is over. */
export async function keptTalk<Session extends Conversation<MakeTalk>>(kind: Kind, module: ModuleRef, fits: (kept: Kept<Session>) => Promise<boolean>, start: () => Promise<Kept<Session>>): Promise<Kept<Session>> {
  const all = talks();
  const key = keyOf(kind, module);
  const before = all.get(key);
  const opened = { now: before?.now } as Opened;
  // One after the other: two pages that ask at once get the same talk.
  const talk = (async () => {
    const was = (await before?.talk.catch(() => undefined)) as Kept<Session> | undefined;
    if (was && !was.session.closed && (await fits(was))) return was;
    await was?.session.end();
    const kept = await start();
    opened.now = kept as unknown as Kept;
    return kept;
  })();
  opened.talk = talk as unknown as Promise<Kept>;
  all.set(key, opened);
  talk.catch(() => all.get(key) === opened && all.delete(key));
  return talk;
}

/** Ends what Kinora does on the module and lets go of it. Done once her last work is saved. */
async function endTalks(keys: readonly string[]): Promise<void> {
  const all = talks();
  const ended = keys.flatMap((key) => all.get(key) ?? []);
  for (const key of keys) all.delete(key);
  await Promise.all(ended.map(({ talk }) => talk.then(({ session }) => session.end(), () => undefined)));
}

export const designTalks = {
  /** Whether Kinora or a program works on a design in the module. */
  running: (module: ModuleRef): boolean =>
    keysOf(module).some((key) => talks().get(key)?.now?.session.busy ?? false),
  stopModule: (module: ModuleRef): Promise<void> => endTalks(keysOf(module)),
  /** As `stopModule`, and nothing of what was said stays on this computer. */
  forgetModule: async (module: ModuleRef): Promise<void> => {
    await endTalks(keysOf(module));
    await Promise.all((["make", "change"] as const).map((kind) => forgetDesignRoom(roomOf(kind, module))));
  },
  /** Ends every one. For when the helper quits. */
  stopAll: (): Promise<void> => endTalks([...talks().keys()]),
};
