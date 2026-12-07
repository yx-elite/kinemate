import { setTimeout as sleep } from "node:timers/promises";
import { type LockAction, type LockState, nameProblem, type Person, type WindowLockState } from "@kinemate/schema";
import {
  type Heartbeat,
  type HeldLock,
  LockHeldError,
  type LockTiming,
  type LockWatch,
  ModuleNotFoundError,
  currentPerson,
  releaseLock,
  startHeartbeat,
  takeLock,
  takeOver,
  watchLock,
} from "@kinemate/workspace";

/** A module in a workspace folder. `moduleId` is its folder name. */
export type ModuleRef = { root: string; moduleId: string };

/** A lock this helper holds, and the one browser window that builds with it. */
type Building = { held: HeldLock; heartbeat: Heartbeat; window: string };

type Entry = {
  /** Judges other people's heartbeats. It remembers what it saw, so each module keeps one. */
  watch: LockWatch;
  building?: Building;
  /** Every request on the module waits for the one before, so each sees the last one's result. */
  queue: Promise<unknown>;
};

export type Builders = ReturnType<typeof createBuilders>;

/**
 * The module locks of one helper process: what it holds, their heartbeats, and which browser window
 * builds. Each computer runs one helper, so a window of this helper is a window of this person.
 *
 * Writes into a module come in later parts. Each one runs through this registry, only for the
 * window that builds, and calls `assertStillMine(building.held)` right before it writes.
 */
export function createBuilders({ you = currentPerson(), ...options }: { clock?: () => number; timing?: LockTiming; you?: Person } = {}) {
  const entries = new Map<string, Entry>();

  function inOrder<T>({ root, moduleId }: ModuleRef, work: (entry: Entry) => Promise<T>): Promise<T> {
    // The id comes from a web address. A name with a slash or a leading dot could reach outside the workspace.
    if (nameProblem(moduleId)) return Promise.reject(new ModuleNotFoundError());
    const key = JSON.stringify([root, moduleId]);
    const entry = entries.get(key) ?? { watch: watchLock(root, moduleId, { ...options, you }), queue: Promise.resolve() };
    entries.set(key, entry);
    return queued(entry, work);
  }

  function queued<T>(entry: Entry, work: (entry: Entry) => Promise<T>): Promise<T> {
    const result = entry.queue.then(() => work(entry));
    entry.queue = result.catch(() => undefined);
    return result;
  }

  /** Reads the lock. A lock this helper lost to a takeover is forgotten here. */
  async function check(entry: Entry): Promise<LockState> {
    const state = await entry.watch.check(entry.building?.held);
    if (entry.building && state.kind !== "mine") await forget(entry);
    return state;
  }

  async function forget(entry: Entry): Promise<void> {
    const { building } = entry;
    entry.building = undefined;
    await building?.heartbeat.stop();
  }

  async function view(entry: Entry, window: string): Promise<WindowLockState> {
    const state = await check(entry);
    return state.kind === "mine" && entry.building?.window !== window ? { kind: "mine-other-window", lock: state.lock } : state;
  }

  async function become(entry: Entry, module: ModuleRef, window: string, takeOverStale: boolean): Promise<void> {
    const state = await check(entry);
    if (entry.building) {
      // The lock is still yours, so building just moves to this window, with the same lock.
      entry.building.window = window;
      return;
    }
    let held: HeldLock;
    if (state.kind === "free") held = await takeLock(module.root, module.moduleId, you);
    // Your own lock from a session that stopped comes back at once, as building again.
    else if (state.kind === "mine-stopped") held = await takeOver(module.root, module.moduleId, state, you);
    else if ((state.kind === "theirs-stale" || state.kind === "unknown-stale") && takeOverStale) held = await takeOver(module.root, module.moduleId, state, you);
    else throw new LockHeldError(state.lock);
    entry.building = { held, window, heartbeat: startHeartbeat(held, options.timing) };
  }

  async function stop(entry: Entry, window?: string): Promise<void> {
    const { building } = entry;
    if (!building || (window && building.window !== window)) return;
    await forget(entry);
    await releaseLock(building.held);
  }

  const ACTIONS: Record<LockAction, (entry: Entry, module: ModuleRef, window: string) => Promise<void>> = {
    take: (entry, module, window) => become(entry, module, window, false),
    "take-over": (entry, module, window) => become(entry, module, window, true),
    stop: (entry, _, window) => stop(entry, window),
  };

  return {
    /** The lock as `window` sees it. */
    state: (module: ModuleRef, window: string) => inOrder(module, (entry) => view(entry, window)),

    /** Does `action` for `window`, then says how the lock looks to it. Fails with `LockHeldError` while someone else builds. */
    act: (module: ModuleRef, window: string, action: LockAction) =>
      inOrder(module, async (entry) => {
        await ACTIONS[action](entry, module, window);
        return view(entry, window);
      }),

    /** Stops every heartbeat and frees every lock this helper holds. For when the helper quits. */
    releaseAll: () => Promise.allSettled([...entries.values()].map((entry) => queued(entry, stop))),
  };
}

const KEY = Symbol.for("kinemate.builders");
/** How long quitting waits for the locks to be freed, such as on a slow network drive. */
const QUIT_WAIT = 3_000;

/**
 * The one registry of this helper process. It lives on globalThis, because Next.js may load this
 * file more than once, such as once per route.
 */
export function helperBuilders(): Builders {
  const store = globalThis as { [KEY]?: Builders };
  store[KEY] ??= createBuilders();
  return store[KEY];
}

/**
 * Frees the helper's locks when it is asked to quit, so others can build at once. Next.js ends the
 * process as soon as its own shutdown is done, which can be halfway through freeing a lock, and a
 * half-freed lock waits out the stale limit. So its exit waits until the locks are free, or QUIT_WAIT.
 * A helper that crashes frees nothing: others take over once its heartbeat has stood still.
 */
export function freeLocksOnQuit(): void {
  const freed = () => Promise.race([helperBuilders().releaseAll(), sleep(QUIT_WAIT)]);
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      const done = freed();
      const exit = process.exit.bind(process);
      process.exit = ((code) => void done.finally(() => exit(code))) as typeof process.exit;
    });
  }
  // The program that started the helper, such as `pnpm two-people`, can also ask over IPC. On
  // Windows it can't send a signal: that ends the helper at once, like a crash.
  process.on("message", (message) => {
    if (message === "quit") void freed().then(() => process.exit(0));
  });
}
