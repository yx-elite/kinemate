import { setTimeout as sleep } from "node:timers/promises";
import { type CyclesChange, type JobKind, type LockAction, type LockState, type LookFile, type MotionChange, type NewerModule, type Person, pinOf, type PlacementFile, type WindowLockState } from "@kinemate/schema";
import {
  acceptProposal,
  changeCycleList,
  changeLook,
  changeMotion,
  type CycleEdit,
  cleanLeftovers,
  type Heartbeat,
  type HeldLock,
  type IncomingFile,
  importStep,
  KinemateError,
  currentRevision,
  LockHeldError,
  loadSettings,
  listRevisions,
  movedLock,
  assertWorkspaceKnown,
  NewerFormatError,
  NewerModuleError,
  assertStillMine,
  newerIn,
  unlessNewer,
  type LockTiming,
  type MadeOn,
  type LockWatch,
  currentPersonWithProfile,
  deleteModule,
  DeleteUnfinishedError,
  deleteVersion,
  deleteWorkspace,
  forgetDeleted,
  readMotion,
  releaseLock,
  renameModule,
  savePlacement,
  recordEvent,
  restoreVersion,
  saveVersion,
  setVersionNote,
  startHeartbeat,
  takeLock,
  takeOver,
  watchLock,
  WorkspaceInUseError,
} from "@kinemate/workspace";
import { say } from "@kinemate/words";
import { helperRuns, type Runs } from "./ai-runs";
import { designTalks } from "./design-talks";
import { helperJobs, type Jobs } from "./jobs";
import { type ModuleRef, moduleKey } from "@/server/module-ref";

/**
 * A lock this helper holds, and the one browser window that builds with it. `imports` cancels the
 * uploads still running when building ends, and `importing` counts them.
 */
type Building = { held: HeldLock; heartbeat: Heartbeat; window: string; imports: AbortController; importing: number };

/** How long building waits for a design to save its last work before it ends, in ms. */
const DESIGN_ENDS_MS = 3_000;

/** Only the window that builds a module can change it. Nothing was written. */
export class NotBuildingError extends KinemateError {
  constructor() {
    super("NOT_BUILDING", say("errors.notBuilding"));
  }
}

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
 * Every write into a module runs through this registry, only for the window that builds, and
 * calls `assertStillMine(building.held)` right before it writes.
 */
export function createBuilders({
  you,
  jobs = helperJobs(),
  runs = helperRuns(),
  designs = designTalks,
  entries = new Map(),
  ...options
}: {
  clock?: () => number;
  timing?: LockTiming;
  you?: Person;
  jobs?: Pick<Jobs, "busy" | "start" | "cancel" | "cancelModule" | "forgetModule">;
  runs?: Pick<Runs, "running" | "stopModule" | "forgetModule">;
  designs?: Pick<typeof designTalks, "running" | "stopModule" | "forgetModule">;
  entries?: Map<string, Entry>;
} = {}) {
  /** Who a new lock names, read at each take, so a changed profile shows from the next build. Tests pass `you`. */
  const yourself = async () => you ?? (await currentPersonWithProfile());

  function inOrder<T>(module: ModuleRef, work: (entry: Entry) => Promise<T>): Promise<T> {
    const { root, moduleId } = module;
    const key = moduleKey(module);
    const entry = entries.get(key) ?? { watch: watchLock(root, moduleId, { ...options, you }), queue: Promise.resolve() };
    entries.set(key, entry);
    return queued(entry, async () => {
      try {
        return await work(entry);
      } catch (error) {
        // A write was refused beside a newer Kinemate's file, so building ends here at once, not only at the next look.
        if (error instanceof NewerModuleError) await letGoIfNewer(entry, module).catch(() => null);
        throw error;
      }
    });
  }

  function queued<T>(entry: Entry, work: (entry: Entry) => Promise<T>): Promise<T> {
    const result = entry.queue.then(() => work(entry));
    entry.queue = result.catch(() => undefined);
    return result;
  }

  /** Reads the lock. A lock this helper lost to a takeover is forgotten here. While the workspace is away it fails, and this helper goes on building. */
  async function check(entry: Entry): Promise<LockState> {
    const state = await entry.watch.check(entry.building?.held).catch(async (error: unknown) => {
      // A lock only a newer Kinemate can read isn't this helper's any more.
      if (error instanceof NewerFormatError) await forget(entry);
      throw error;
    });
    if (entry.building && state.kind !== "mine") await forget(entry);
    if (state.kind === "theirs-alive") {
      // It is this helper's own, by a path the workspace had before, such as a drive letter that was away for a while. No
      // window asks by that path any more, so its beat ends, and yours can go on. A copy's lock has the same token, but no beat.
      const before = [...entries.values()].find((each) => each !== entry && each.building?.held.lock.token === state.lock.token);
      // While the path still is on the list, a window may well build by it: a network drive that gives folders no number has one folder there twice.
      if (before && !(await loadSettings()).recentWorkspaces.some((recent) => recent.path === before.building?.held.root)) await forget(before);
    }
    return state;
  }

  /** Fails with `WorkspaceInUseError` while anyone else may build one of `moduleIds`. */
  async function nobodyElseBuilds(root: string, moduleIds: { id: string; name: string }[]): Promise<void> {
    for (const { id, name } of moduleIds) {
      const state = await inOrder({ root, moduleId: id }, check);
      if (someoneMayBuild(state)) throw new WorkspaceInUseError(name, state.lock);
    }
  }

  /** This helper no longer builds the module. `yours` when that is what you asked for, not something it lost. */
  async function forget(entry: Entry, yours = false): Promise<void> {
    const { building } = entry;
    entry.building = undefined;
    building?.imports.abort();
    // Only the builder processes and runs the AI, so its jobs, its run and its design stop with it.
    if (building) {
      runs.stopModule(building.held, yours);
      // Its last work is saved while the lock is still held. What takes longer is refused once it writes.
      await Promise.race([designs.stopModule(building.held), sleep(DESIGN_ENDS_MS, undefined, { ref: false })]);
      await jobs.cancelModule(building.held);
    }
    await building?.heartbeat.stop();
  }

  /**
   * Forgets what this computer keeps about deleted modules of workspace `workspaceId` by their folders: their
   * jobs, and your chats about them. A new module in such a folder then starts with nothing of the old one.
   * The modules are gone, so what can't be forgotten must not say they aren't.
   */
  async function forgetModules(modules: ModuleRef[], workspaceId: string): Promise<void> {
    const forgotten = await Promise.allSettled(modules.flatMap((module) => [jobs.forgetModule(module), runs.forgetModule(module, workspaceId), designs.forgetModule(module)]));
    for (const each of forgotten) if (each.status === "rejected") console.error("Kinemate couldn't forget a deleted module:", each.reason);
  }

  /**
   * What a newer Kinemate saved in the module, if anything. Its files can come while this helper builds, such as through a sync
   * program, which asks no lock. Then building ends here at once, with no line in the history: nothing more is written beside them.
   */
  async function letGoIfNewer(entry: Entry, module: ModuleRef): Promise<NewerModule | null> {
    const newer = await newerIn(module.root, module.moduleId);
    const { building } = entry;
    if (newer && building) {
      await forget(entry);
      await releaseLock(building.held).catch((error: unknown) => console.error("Kinemate couldn't free the lock:", error));
    }
    return newer;
  }

  async function view(entry: Entry, module: ModuleRef, window: string): Promise<WindowLockState> {
    // A lock of a shape only a newer Kinemate knows says no more than that.
    const state = await unlessNewer(check(entry), undefined);
    const newer = await letGoIfNewer(entry, module);
    if (newer || !state) return { kind: "newer", hidden: newer?.hidden ?? [] };
    return state.kind === "mine" && entry.building?.window !== window ? { kind: "mine-other-window", lock: state.lock } : state;
  }

  async function become(entry: Entry, module: ModuleRef, window: string, takeOverStale: boolean): Promise<void> {
    const state = await check(entry);
    if (entry.building) {
      // The lock is still yours, so building just moves to this window, with the same lock.
      entry.building.window = window;
      return;
    }
    const person = await yourself();
    let held: HeldLock;
    if (state.kind === "free") held = await takeLock(module.root, module.moduleId, person);
    // Your own lock from a session that stopped comes back at once, as building again.
    else if (state.kind === "mine-stopped") held = await takeOver(module.root, module.moduleId, state, person);
    else if ((state.kind === "theirs-stale" || state.kind === "unknown-stale") && takeOverStale) held = await takeOver(module.root, module.moduleId, state, person);
    else throw new LockHeldError(state.lock);
    entry.building = { held, window, heartbeat: startHeartbeat(held, options.timing), imports: new AbortController(), importing: 0 };
    const tookOver = state.kind === "theirs-stale" || state.kind === "unknown-stale";
    const from = tookOver && "builder" in state.lock ? { from: state.lock.builder } : {};
    await recordEvent(module.root, module.moduleId, { kind: tookOver ? "take-over" : "build", by: held.lock.builder, ...from });
    // Only the builder imports and saves, and this helper cancelled its own imports when it last
    // stopped, so whatever an import or a save left in the module is a leftover. Leftovers do no
    // harm, so failing to delete them never stops you building.
    await cleanLeftovers(held).catch((error: unknown) => console.error("Kinemate couldn't delete leftovers:", error));
    // Converge: a crash, a deleted cache or a newer recipe all end with the revision the module is on
    // processed again, without remembering what was going on. A file that can only fail again,
    // such as one OpenCascade can't read, keeps its failure until you press Try again.
    const current = await currentRevision(held.root, held.moduleId);
    if (current) await processRevision(held, current);
    // The newer file that waits for its compare needs its parts and its 3D model too.
    const [newest] = await listRevisions(held.root, held.moduleId);
    if (newest?.waits && newest.id !== current) await processRevision(held, newest.id);
  }

  /** Queues the scan for a revision's parts tree, then its processing, unless their results are saved. */
  async function processRevision(held: HeldLock, revisionId: string): Promise<void> {
    // A job that fails to start can be asked for again.
    for (const kind of ["scan", "process"] as const) {
      await jobs.start(held, revisionId, kind, { byItself: true }).catch((error: unknown) => console.error(`Kinemate couldn't start the ${kind} job:`, error));
    }
  }

  /** What `window` builds with. Fails with `NotBuildingError` when another window, or nobody here, builds, and with `NewerModuleError` once a newer Kinemate saved the module. */
  async function buildingIn(entry: Entry, module: ModuleRef, window: string): Promise<Building> {
    const state = await unlessNewer(check(entry), undefined);
    if ((await letGoIfNewer(entry, module)) || !state) throw new NewerModuleError({ meanwhile: true });
    return lastKnownIn(entry, window);
  }

  /** As `buildingIn`, without a look at the disk: only for what writes nothing into the module. */
  function lastKnownIn(entry: Entry, window: string): Building {
    if (entry.building?.window !== window) throw new NotBuildingError();
    return entry.building;
  }

  /**
   * A lock for one quick change from any window, such as a delete or a rename: the one this helper
   * builds with (`borrowed` false), or one taken now while nobody else may build, to free after.
   */
  async function holdBriefly(entry: Entry, module: ModuleRef): Promise<{ held: HeldLock; borrowed: boolean }> {
    const state = await check(entry);
    if (entry.building) return { held: entry.building.held, borrowed: false };
    const person = await yourself();
    if (state.kind === "free") return { held: await takeLock(module.root, module.moduleId, person), borrowed: true };
    if (someoneMayBuild(state) || state.kind === "mine") throw new LockHeldError(state.lock);
    return { held: await takeOver(module.root, module.moduleId, state, person), borrowed: true };
  }

  async function stop(entry: Entry, window?: string): Promise<void> {
    const { building } = entry;
    if (!building || (window && building.window !== window)) return;
    await forget(entry, true);
    // Lost meanwhile, or a newer Kinemate's file came: then nothing more is written here.
    const still = await assertStillMine(building.held).then(() => true, () => false);
    // The event first: a screen that sees the lock free reads the history, and must find it there.
    if (still) await recordEvent(building.held.root, building.held.moduleId, { kind: "stop", by: building.held.lock.builder });
    await releaseLock(building.held);
  }

  const ACTIONS: Record<LockAction, (entry: Entry, module: ModuleRef, window: string) => Promise<void>> = {
    take: (entry, module, window) => become(entry, module, window, false),
    "take-over": (entry, module, window) => become(entry, module, window, true),
    stop: async (entry, _, window) => {
      // While the workspace is away its lock can't be freed, so you go on building instead of leaving a lock nobody holds.
      await check(entry);
      await stop(entry, window);
    },
  };

  return {
    /** The lock as `window` sees it. */
    state: (module: ModuleRef, window: string) => inOrder(module, (entry) => view(entry, module, window)),

    /** The lock as this helper sees it, for screens that only show who builds, such as home. */
    check: (module: ModuleRef) => inOrder(module, check),

    /** Does `action` for `window`, then says how the lock looks to it. Fails with `LockHeldError` while someone else builds. */
    act: (module: ModuleRef, window: string, action: LockAction) =>
      inOrder(module, async (entry) => {
        await ACTIONS[action](entry, module, window);
        return view(entry, module, window);
      }),

    /**
     * Saves a STEP file into the module, for the window that builds. The upload runs outside the
     * module's queue, so a long one never holds up the lock. Only what it changes at its end goes in the
     * queue, never beside a restore or an update. `importStep` checks the lock again right before it saves.
     * Closing the request, or building ending here, cancels it. Once it is saved, the scan for its parts
     * tree is queued, so the tree shows within seconds, and then its processing. A module that has a
     * motion stays on its own file, and the new one waits until you compared the two.
     */
    importStep: async (module: ModuleRef, window: string, file: IncomingFile, signal: AbortSignal) => {
      const building = await inOrder(module, async (entry) => {
        const found = await buildingIn(entry, module, window);
        found.importing += 1;
        return found;
      });
      const { held, imports } = building;
      const save = async () => {
        // Asked once the file is there: you may have got a motion during a long upload.
        const waits = async () => (await readMotion(module.root, module.moduleId)) !== null;
        return importStep(held, file, AbortSignal.any([signal, imports.signal]), { inTurn: (work) => inOrder(module, () => work()), waits });
      };
      const result = await save().finally(() => (building.importing -= 1));
      // In the queue, so a stop asked for meanwhile goes first, and its lock starts no job. The file
      // is saved either way.
      await inOrder(module, async (entry) => {
        if (entry.building?.held === held) await processRevision(held, result.revision.id);
      });
      return result;
    },

    /** Runs job `kind` on revision `id`, for the window that builds, unless its result is saved or it is on its way. */
    startJob: (module: ModuleRef, window: string, id: string, kind: JobKind) =>
      inOrder(module, async (entry) => jobs.start((await buildingIn(entry, module, window)).held, id, kind)),

    /** Stops job `id` of the module, for the window that builds, and waits until its worker has ended. */
    cancelJob: (module: ModuleRef, window: string, id: string) =>
      inOrder(module, async (entry) => {
        lastKnownIn(entry, window);
        await jobs.cancel(module, id);
      }),

    /**
     * Does `work` with the module's lock, for the window that builds, such as starting an AI run. It
     * waits its turn in the module's queue, so building can't end halfway through.
     */
    asBuilder: <T>(module: ModuleRef, window: string, work: (held: HeldLock) => Promise<T> | T) =>
      inOrder(module, async (entry) => work((await buildingIn(entry, module, window)).held)),

    /**
     * Does `work` for the window that builds, also while the workspace is away, such as stopping an AI
     * run or answering it. Only for what writes nothing into the module.
     */
    asBuilderEvenAway: <T>(module: ModuleRef, window: string, work: () => Promise<T> | T) =>
      inOrder(module, async (entry) => {
        lastKnownIn(entry, window);
        return work();
      }),

    /**
     * Does `work` in the module's queue, so it never runs at the same time as the engineer's own
     * changes, such as a change Kinora makes to the motion. The run holds the lock already.
     */
    inTurn: <T>(module: ModuleRef, work: () => Promise<T>) => inOrder(module, () => work()),

    /** Saves the module as its next version, with an optional note, for the window that builds. It is quick, so it waits its turn in the module's queue. */
    saveVersion: (module: ModuleRef, window: string, note?: string) => inOrder(module, async (entry) => saveVersion((await buildingIn(entry, module, window)).held, note)),

    /**
     * Brings version `id` back, for the window that builds, after saving the work as it is now. The
     * module may be on another STEP file then, so its processing is queued, unless its results are saved.
     */
    restoreVersion: (module: ModuleRef, window: string, id: string) =>
      inOrder(module, async (entry) => {
        const { held } = await buildingIn(entry, module, window);
        const result = await restoreVersion(held, id);
        await processRevision(held, result.restored.revision);
        return result;
      }),

    /** Gives version `id` a note, or takes it away (null), for the window that builds. */
    setVersionNote: (module: ModuleRef, window: string, id: string, note: string | null) => inOrder(module, async (entry) => setVersionNote((await buildingIn(entry, module, window)).held, id, note)),

    /** Changes the module's look.json, for the window that builds. `madeOn` is the module's last switch when its page read it (`switchMark`). */
    changeLook: (module: ModuleRef, window: string, change: (look: LookFile) => LookFile, madeOn?: string) =>
      inOrder(module, async (entry) => changeLook((await buildingIn(entry, module, window)).held, change, madeOn)),

    /** Saves the module's placement.json, for the window that builds. `madeOn` as for `changeLook`. */
    savePlacement: (module: ModuleRef, window: string, file: PlacementFile, madeOn?: string) => inOrder(module, async (entry) => savePlacement((await buildingIn(entry, module, window)).held, file, madeOn)),

    /** Makes changes to one cycle of the module, for the window that builds, and gives its motion as it was saved. `on` says which cycle, and the motion they were made on. */
    changeMotion: (module: ModuleRef, window: string, changes: MotionChange[], on: MadeOn) => inOrder(module, async (entry) => changeMotion((await buildingIn(entry, module, window)).held, changes, on)),

    /** Adds, removes, names and orders the module's cycles and makes `edits` to single ones, in one write, for the window that builds, and gives the whole motion.json as it is then. */
    changeCycleList: (module: ModuleRef, window: string, changes: CyclesChange[], edits: CycleEdit[] = []) => inOrder(module, async (entry) => changeCycleList((await buildingIn(entry, module, window)).held, changes, edits)),

    /** Accepts everything proposal `id` found as the motion of one cycle, for the window that builds, and gives it as it was saved. `on` as for `changeMotion`. */
    acceptProposal: (module: ModuleRef, window: string, id: string, on: MadeOn) => inOrder(module, async (entry) => acceptProposal((await buildingIn(entry, module, window)).held, id, on)),

    /** Deletes version `id`, for the window that builds. */
    deleteVersion: (module: ModuleRef, window: string, id: string) => inOrder(module, async (entry) => deleteVersion((await buildingIn(entry, module, window)).held, id)),

    /**
     * Deletes the module, from any window of yours, such as from its row on the Overview. It fails
     * with `LockHeldError` while someone else may build it. When this helper builds it, its jobs and
     * heartbeat stop first, so nothing writes into it while its folder goes. Otherwise it takes the
     * lock just for the delete, as nobody builds. When it can't go, such as while another program
     * holds a file open, the lock is freed, so nobody waits for a lock without a heartbeat. Once it
     * is gone, also with some files left in a hidden folder, this computer forgets it: `workspaceId` is
     * its workspace.
     */
    deleteModule: async (module: ModuleRef, workspaceId: string) => {
      const unfinished = await inOrder(module, async (entry) => {
        const { held } = await holdBriefly(entry, module);
        await forget(entry);
        const left = await deleteModule(held).catch(async (error: unknown) => {
          if (error instanceof DeleteUnfinishedError) return error;
          await releaseLock(held).catch((releaseError: unknown) => console.error("Kinemate couldn't free the lock:", releaseError));
          throw error;
        });
        entries.delete(moduleKey(module));
        return left;
      });
      // The module is gone, so a pin that stays behind must not say it isn't.
      await forgetDeleted(pinOf(workspaceId, module.moduleId)).catch(() => undefined);
      // Not in the module's queue: a run that ends may still wait for a turn there.
      await forgetModules([module], workspaceId);
      if (unfinished) throw unfinished;
    },

    /**
     * Renames the module from any window of yours, while nobody else may build it. `seen` is the name
     * the screen showed; see `renameModule`. A lock taken just for this is freed again.
     */
    renameModule: (module: ModuleRef, seen: string, name: string) =>
      inOrder(module, async (entry) => {
        const { held, borrowed } = await holdBriefly(entry, module);
        try {
          return await renameModule(held, seen, name);
        } finally {
          if (borrowed) await releaseLock(held).catch((error: unknown) => console.error("Kinemate couldn't free the lock:", error));
        }
      }),

    /**
     * Gets the modules of the workspace at `root` ready for it to be deleted. Fails with
     * `WorkspaceInUseError` while someone else may build one, and then nothing changes. Otherwise it
     * stops building the ones this helper builds. The route asks `nobodyElseBuilds` again right
     * before the folder goes. Someone could still start building in the last moment between; their
     * next heartbeat then fails, as after any lost folder.
     */
    clearWorkspace: async (root: string, moduleIds: { id: string; name: string }[]) => {
      // Before anything stops: a workspace a newer Kinemate saved anything in stays.
      await assertWorkspaceKnown(root, { modules: true });
      await nobodyElseBuilds(root, moduleIds);
      await Promise.all(
        moduleIds.map(({ id }) =>
          inOrder({ root, moduleId: id }, async (entry) => {
            await stop(entry);
            entries.delete(moduleKey({ root, moduleId: id }));
          }),
        ),
      );
    },

    /**
     * Moves workspace `id` at `root` to the Trash (or deletes it permanently) once `clearWorkspace`
     * got its modules ready, then forgets them. Nothing is forgotten if moving to the Trash fails.
     */
    deleteWorkspace: async (root: string, id: string, moduleIds: { id: string }[], options?: { permanent?: boolean }) => {
      const unfinished = await deleteWorkspace(root, id, options).catch((error: unknown) => {
        if (error instanceof DeleteUnfinishedError) return error;
        throw error;
      });
      await forgetModules(moduleIds.map((module) => ({ root, moduleId: module.id })), id);
      if (unfinished) throw unfinished;
    },

    /**
     * Renames the folder of the workspace at `root` to `folder` with `move`, and says whether it did. Not while anyone else may
     * build one of `moduleIds`, and not while a job, an AI run or an upload of this helper works in it: they know the old
     * place. What you build otherwise goes on in the new one, with the same lock.
     */
    moveWorkspace: async (root: string, folder: string, moduleIds: { id: string; name: string }[], move: () => Promise<void>): Promise<boolean> => {
      try {
        await nobodyElseBuilds(root, moduleIds);
      } catch (error) {
        // Who holds a lock only a newer Kinemate can read may well build.
        if (error instanceof WorkspaceInUseError || error instanceof NewerFormatError) return false;
        throw error;
      }
      // Holds the queue of every module at once, so nothing starts in one while the folder goes.
      const inAll = <T>(left: { id: string }[], found: Entry[], work: (found: Entry[]) => Promise<T>): Promise<T> =>
        left.length === 0 ? work(found) : inOrder({ root, moduleId: left[0].id }, (entry) => inAll(left.slice(1), [...found, entry], work));
      return inAll(moduleIds, [], async (found) => {
        const mine = found.flatMap(({ building }) => building ?? []);
        // Someone may have started while this waited for the queues.
        for (const entry of found) if (someoneMayBuild(await check(entry))) return false;
        if (mine.length > 0 && (jobs.busy() || moduleIds.some(({ id }) => runs.running({ root, moduleId: id }) || designs.running({ root, moduleId: id })) || mine.some(({ importing }) => importing > 0))) return false;
        await Promise.all(mine.map(({ heartbeat }) => heartbeat.stop()));
        let now = root;
        try {
          await move();
          now = folder;
        } finally {
          for (const [index, entry] of found.entries()) {
            const { building } = entry;
            if (building) {
              const held = movedLock(building.held, now);
              entry.building = { ...building, held, heartbeat: startHeartbeat(held, options.timing) };
            }
            if (now === root) continue;
            const moduleId = moduleIds[index].id;
            // It knows the old place. The next page opens it in the new one.
            await designs.stopModule({ root, moduleId });
            entries.delete(moduleKey({ root, moduleId }));
            if (!building) continue;
            // The same entry goes on, so what waits in its queue still comes before anything asked for by the new place. A watch looks at one folder, so it gets a new one.
            entry.watch = watchLock(now, moduleId, { ...options, you });
            entries.set(moduleKey({ root: now, moduleId }), entry);
          }
        }
        return true;
      });
    },

    /**
     * Fails with `WorkspaceInUseError` while anyone else may build one of `moduleIds`. Deleting
     * asks again right before the folder goes: a teammate may have started building meanwhile.
     */
    nobodyElseBuilds: (root: string, moduleIds: { id: string; name: string }[]) => nobodyElseBuilds(root, moduleIds),

    /** Stops every heartbeat and frees every lock this helper holds. For when the helper quits. */
    releaseAll: () => Promise.allSettled([...entries.values()].map((entry) => queued(entry, stop))),
  };
}

/**
 * True while another builder may still be at work: someone else's live lock, a lock that can't be
 * read and hasn't stood still long enough, or your own lock held by another Kinemate of yours.
 */
function someoneMayBuild(state: LockState): state is Extract<LockState, { kind: "theirs-alive" | "theirs-checking" | "unknown-checking" | "mine-checking" }> {
  return state.kind === "theirs-alive" || state.kind === "theirs-checking" || state.kind === "unknown-checking" || state.kind === "mine-checking";
}

/** Where the locks of this helper process are kept. Not the registry itself: see `helperBuilders`. */
const KEY = Symbol.for("kinemate.builders.locks");
/** How long quitting waits for the locks to be freed, such as on a slow network drive. */
const QUIT_WAIT = 3_000;

/** The registry made by this copy of the file. */
let made: Builders | undefined;

/**
 * The registry of this helper process. Its locks live on globalThis, because Next.js may load this
 * file more than once, such as once per route, and loads it again after each change while
 * `pnpm dev` runs. Each copy of the file makes its own registry over those locks, so a lock outlives
 * a change and the code that handles it is always the newest.
 */
export function helperBuilders(): Builders {
  const store = globalThis as { [KEY]?: Map<string, Entry> };
  store[KEY] ??= new Map();
  made ??= createBuilders({ entries: store[KEY] });
  return made;
}

/**
 * Frees the helper's locks when it is asked to quit, so others can build at once. Next.js ends the
 * process as soon as its own shutdown is done, which can be halfway through freeing a lock, and a
 * half-freed lock waits out the stale limit. So its exit waits until the locks are free, or QUIT_WAIT.
 * A helper that crashes frees nothing: others take over once its heartbeat has stood still.
 */
export function freeLocksOnQuit(): void {
  // Workers and the AI runs stop first, so none writes into a module after its lock is free.
  const stopWork = () => Promise.all([helperJobs().stopAll(), helperRuns().stopAll(), designTalks.stopAll()]);
  const freed = () => Promise.race([stopWork().then(() => helperBuilders().releaseAll()), sleep(QUIT_WAIT)]);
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
