import { z } from "zod";
import { FastenerFound, JobKind, Step } from "./cache.ts";
import { LockFile, LockState } from "./lock.ts";
import { NewerModule } from "./newer.ts";
import { Placement } from "./placement.ts";
import { Person } from "./person.ts";
import { Revision } from "./revision.ts";
import { Count } from "./worker.ts";

// What the helper sends back to the screens. The screens check every answer against these shapes.

/** A module as the screens list it. `id` is its folder name. `revision` is the STEP file it is on, such as "rev02": the newest, unless a restore chose another. */
/** A module in a list. `updatedAt` is when anything in it last changed, such as a STEP import, a version, its look or its motion. `newer`: a newer Kinemate saved it, so this one only looks at it. */
export const ModuleSummary = z.object({ id: z.string(), name: z.string(), revision: z.string().nullable(), updatedAt: z.iso.datetime(), newer: NewerModule.optional() });
export type ModuleSummary = z.infer<typeof ModuleSummary>;

/** When anything a teammate sees of a module last changed, as screens that watch someone else build ask for it. Only whether it moved counts. */
export const ModuleChanged = z.object({ changedAt: z.iso.datetime() });
export type ModuleChanged = z.infer<typeof ModuleChanged>;

/** A module folder whose module.json can't be read. It is listed, never fatal. `newer`: nothing is damaged, but only a newer Kinemate can read it. */
export const BrokenModule = z.object({ folder: z.string(), problem: z.string(), newer: z.literal(true).optional() });
export type BrokenModule = z.infer<typeof BrokenModule>;

/** An open workspace with its modules. */
export const OpenedWorkspace = z.object({
  id: z.uuid(),
  name: z.string(),
  path: z.string(),
  modules: z.array(ModuleSummary),
  broken: z.array(BrokenModule),
});
export type OpenedWorkspace = z.infer<typeof OpenedWorkspace>;

/** A workspace you can add a module to: the folder it stands in, and the names its modules have, in small letters. */
export type BuildPlace = { id: string; name: string; folder: string; taken: string[] };

/**
 * Someone building one module, as a home card lists them. `moduleId` is the module's folder name, for
 * its link. `person` is null while lock.json can't be read, and `mine` is true when it names you on this
 * computer. `not-responding` comes only from watching the heartbeat stand still, never from one read.
 */
export const CardBuilder = z.object({
  moduleId: z.string(),
  module: z.string(),
  person: Person.nullable(),
  mine: z.boolean(),
  state: z.enum(["building", "not-responding"]),
});
export type CardBuilder = z.infer<typeof CardBuilder>;

/** The builders on each home card, by workspace id. Home asks for them every few seconds. */
export const CardBuilders = z.record(z.string(), z.array(CardBuilder));
export type CardBuilders = z.infer<typeof CardBuilders>;

/** A module as its card shows it. Each number is null while there is none, such as the parts of a STEP file that isn't processed yet. */
export const ModuleCard = ModuleSummary.extend({
  /** How many parts the machine has. */
  parts: z.number().int().nullable(),
  /** How long its cycle takes, in seconds: of several, the first that has steps. */
  cycle: z.number().nullable(),
  /** How many cycles it has. */
  cycles: z.number().int(),
  /** Its newest saved version, such as "v003". */
  version: z.string().nullable(),
  /** When you opened it last on this computer. */
  openedAt: z.iso.datetime().nullable(),
});
export type ModuleCard = z.infer<typeof ModuleCard>;

/** A workspace with its new name. `kept` says why its folder still has the old one: someone works in it, or a program has a file of it open. Null when it has the new name too. */
export const RenamedWorkspace = z.object({ name: z.string(), kept: z.enum(["building", "open"]).nullable() });
export type RenamedWorkspace = z.infer<typeof RenamedWorkspace>;

/** One workspace on the home screen, with the few of its modules that show there. */
export const WorkspaceCard = z.object({
  id: z.uuid(),
  name: z.string(),
  path: z.string(),
  openedAt: z.iso.datetime(),
  /** How many modules it has in all. */
  count: z.number().int(),
  /** Its first modules, in their usual order. */
  modules: z.array(ModuleCard),
  /** Its modules that can't be read now. They are not in `count`. */
  broken: z.array(BrokenModule),
  /** Set when workspace.json can't be read. */
  problem: z.string().nullable(),
});
export type WorkspaceCard = z.infer<typeof WorkspaceCard>;

/** A module you opened lately, to go back to. */
export const OpenedModule = z.object({ workspace: z.object({ id: z.uuid(), name: z.string() }), module: ModuleSummary });
export type OpenedModule = z.infer<typeof OpenedModule>;

/** A starting place in the folder browser, such as Documents or a drive. */
export const Place = z.object({ label: z.string(), path: z.string(), kind: z.enum(["home", "folder", "drive"]) });
export type Place = z.infer<typeof Place>;

/** One folder in the folder browser. `workspace` is true for folders that end in .kinemate. */
export const FolderEntry = z.object({ name: z.string(), path: z.string(), workspace: z.boolean() });
export type FolderEntry = z.infer<typeof FolderEntry>;

/** The folders inside one folder, for the folder browser. */
export const FolderListing = z.object({
  path: z.string(),
  /** Null at the top of a drive. */
  parent: z.string().nullable(),
  workspace: z.boolean(),
  folders: z.array(FolderEntry),
  places: z.array(Place),
});
export type FolderListing = z.infer<typeof FolderListing>;

/**
 * A module's lock as one browser window sees it. Only one window can build, so `mine` means "you,
 * in this window", and `mine-other-window` means you are building in another window of this computer.
 * `newer` comes before any lock: a newer Kinemate saved the module, so nobody can build it with this one.
 */
export const WindowLockState = z.discriminatedUnion("kind", [
  ...LockState.options,
  z.object({ kind: z.literal("mine-other-window"), lock: LockFile }),
  NewerModule.extend({ kind: z.literal("newer") }),
]);
export type WindowLockState = z.infer<typeof WindowLockState>;

/** What a window asks the helper to do with a module's lock. `take` also moves building from another window of yours. */
export const LockAction = z.enum(["take", "take-over", "stop"]);
export type LockAction = z.infer<typeof LockAction>;

/** One known workspace and its modules, for the quick-search palette. */
export const SearchWorkspace = z.object({
  id: z.uuid(),
  name: z.string(),
  folder: z.string(),
  network: z.boolean(),
  modules: z.array(ModuleSummary),
  /** Its modules that can't be read now: they are not gone. */
  broken: z.array(BrokenModule),
  /** Why the workspace can't be read now, such as a share that is away. Its modules are then not known, not gone. */
  problem: z.string().nullable(),
});
export type SearchWorkspace = z.infer<typeof SearchWorkspace>;

/** Everything the quick-search palette indexes from known workspaces. */
export const SearchIndex = z.object({
  workspaces: z.array(SearchWorkspace),
});
export type SearchIndex = z.infer<typeof SearchIndex>;

/** One module's id and name, for the desktop tab strip. */
export const TabModule = z.object({
  id: z.string(),
  name: z.string(),
});
export type TabModule = z.infer<typeof TabModule>;

/** One workspace as the desktop tab strip checks it: names and problems only, no revision or mtime scans. */
export const TabWorkspace = z.object({
  id: z.uuid(),
  name: z.string(),
  modules: z.array(TabModule),
  broken: z.array(BrokenModule),
  problem: z.string().nullable(),
});
export type TabWorkspace = z.infer<typeof TabWorkspace>;

/** Only the workspaces currently open in desktop tabs, so navigation never scans every recent workspace. */
export const TabWorkspaces = z.object({
  workspaces: z.array(TabWorkspace),
});
export type TabWorkspaces = z.infer<typeof TabWorkspaces>;

/**
 * A job of one module, as its screens show it. A finished job leaves the list: its result is in the
 * cache. A failed one stays, with its reason and the worker's last log lines, until it runs again.
 *
 * A job another computer runs has `elsewhere`: who runs it. Its screens know only its step, from its
 * job.json, and it fails with STOPPED_ELSEWHERE once its beat has stood still for two minutes.
 */
export const ModuleJob = z.object({
  id: z.string(),
  kind: JobKind,
  revision: z.string(),
  state: z.enum(["waiting", "running", "failed"]),
  /** The step that runs, once the worker has said. */
  step: Step.nullable(),
  /** Real progress inside the step, when the worker can count. */
  count: Count.nullable(),
  /** How far the step is, 0 to 1: from the count, or else estimated from the time it has run. Null when unknown. */
  progress: z.number().min(0).max(1).nullable(),
  /** About how many seconds the step has left, for a step that can't count. */
  secondsLeft: z.number().nonnegative().nullable(),
  /** Seconds since the job started running here. */
  seconds: z.number().nonnegative().nullable(),
  elsewhere: Person.nullable(),
  error: z.object({ code: z.string(), message: z.string(), log: z.array(z.string()) }).nullable(),
  /**
   * Set when the file is too big for this computer's memory, so it is read piece by piece: about
   * how much memory a whole read needs and how much this computer has, in bytes, and which piece
   * runs once the file is cut: `done` pieces are read, of `total`.
   */
  pieces: z
    .object({
      needs: z.number().nonnegative(),
      has: z.number().nonnegative(),
      piece: z.object({ done: z.int().nonnegative(), total: z.int().positive() }).nullable(),
    })
    .nullable(),
});
export type ModuleJob = z.infer<typeof ModuleJob>;

/** What a revision row says about its results: the part list's counts and the 3D model's facts, once each is made. */
export const RevisionRow = Revision.extend({
  /** Whether the module is on this one: the newest, unless a restore chose another. */
  current: z.boolean(),
  /** How the machine stands: the builder's choices, and for the rest a guess from its design program. */
  placement: Placement,
  /** `size` is how long, wide and high the machine is along X, Y and Z, in mm. Null when no part is placed. */
  parts: z.object({ placed: z.int().nonnegative(), skipped: z.int().nonnegative(), size: z.tuple([z.number(), z.number(), z.number()]).nullable() }).nullable(),
  /** `shapes` is how many different parts there are: copies of one count once. */
  model: z
    .object({
      shapes: z.int().nonnegative(),
      madeAt: z.iso.datetime({ offset: true }),
      madeBy: Person,
    })
    .nullable(),
});
export type RevisionRow = z.infer<typeof RevisionRow>;

/**
 * One part of a revision that is a fastener, may be one, or the builder answered about, with the
 * paths of all its copies. It is a fastener when the builder said so, or else when it is a sure one.
 */
export const FastenerPart = z.object({
  /** The part's name, as the STEP file writes it: the builder's answer is kept by it. */
  name: z.string(),
  found: FastenerFound.nullable(),
  /** The builder's answer, or null before one. */
  marked: z.boolean().nullable(),
  paths: z.array(z.string()),
});
export type FastenerPart = z.infer<typeof FastenerPart>;

/** Whether a part counts as a fastener: the builder's answer, or else what Kinemate was sure of. */
export const isFastener = (part: FastenerPart) => part.marked ?? part.found === "sure";

/** The fasteners of one revision, for the 3D view. */
export const FastenerList = z.object({ parts: z.array(FastenerPart) });
export type FastenerList = z.infer<typeof FastenerList>;
