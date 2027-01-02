import os from "node:os";
import path from "node:path";
import { CACHE_RECIPE } from "@kinemate/schema";

/** Every workspace folder ends in this, such as "Line A.kinemate". */
export const WORKSPACE_SUFFIX = ".kinemate";

/** The folder a new workspace called `name` gets inside `parent`. */
export function workspaceFolder(parent: string, name: string): string {
  return path.join(parent, `${name}${WORKSPACE_SUFFIX}`);
}

/** True for a folder name or path that ends in .kinemate, in any case. */
export function isWorkspaceFolder(folder: string): boolean {
  return folder.toLowerCase().endsWith(WORKSPACE_SUFFIX);
}

/** Where everything in a workspace lives. No other file builds these paths. */
export function workspacePaths(root: string) {
  return {
    root,
    file: path.join(root, "workspace.json"),
    modules: path.join(root, "modules"),
    exports: path.join(root, "exports"),
  };
}

/**
 * The files that say how a module moves, looks and stands, in `folder`: the module's own folder, or
 * a version's, which keeps a copy of each.
 */
export function machineFiles(folder: string) {
  return {
    /** What moves and the machine's cycle, accepted from a proposal and edited since. */
    motion: path.join(folder, "motion.json"),
    /** How the module is shown: what its builder chose, such as its light. */
    look: path.join(folder, "look.json"),
    /** How the module's machine stands in the world: its up axis, its front and its floor. */
    placement: path.join(folder, "placement.json"),
  };
}

/** Where everything in one module lives. `moduleId` is the module's folder name. */
export function modulePaths(root: string, moduleId: string) {
  const folder = path.join(workspacePaths(root).modules, moduleId);
  const lockBeats = path.join(folder, "lock-beats");
  return {
    root: folder,
    file: path.join(folder, "module.json"),
    ...machineFiles(folder),
    /** The STEP file the module is on when it is not the newest, as after a restore. */
    current: path.join(folder, "current.json"),
    /** What happened to the module: one file per event. */
    history: path.join(folder, "history"),
    source: path.join(folder, "source"),
    cache: path.join(folder, "cache"),
    versions: path.join(folder, "versions"),
    /** One imported STEP file: `id` is its folder name, such as "rev01". */
    revision: (id: string) => ({
      folder: path.join(folder, "source", id),
      model: path.join(folder, "source", id, "model.step"),
      file: path.join(folder, "source", id, "revision.json"),
    }),
    /**
     * What this Kinemate makes from revision `id`, such as "rev01". Each recipe has its own folder,
     * so two Kinemate versions on one team never mix their files. `by` is the recipe of another Kinemate, only to read.
     */
    revisionCache: (id: string, by: number = CACHE_RECIPE) => {
      const recipe = path.join(folder, "cache", id, `r${by}`);
      return {
        folder: recipe,
        tree: path.join(recipe, "tree.json"),
        parts: path.join(recipe, "parts.json"),
        model: path.join(recipe, "model", "model.json"),
        /** The 3D files, published together as one folder. */
        modelFolder: path.join(recipe, "model"),
        /**
         * A job that runs, so teammates see it. It holds only job.json: the job's own files stay on
         * the builder's computer. Its folder starts with a dot, so nothing mistakes it for a result.
         */
        job: (jobId: string) => path.join(recipe, `${JOB_PREFIX}${jobId}`),
      };
    },
    /** One saved version: `id` is its folder name, such as "v001". */
    version: (id: string) => ({
      folder: path.join(folder, "versions", id),
      file: path.join(folder, "versions", id, "version.json"),
      /** A deleted version's version.json, renamed. Its folder stays, so its number is never used again. */
      deleted: path.join(folder, "versions", id, "deleted.json"),
      /** The version's note, the one file of it that can change. */
      note: path.join(folder, "versions", id, "note.json"),
      ...machineFiles(path.join(folder, "versions", id)),
    }),
    /** A machine Kinora makes: its plan, parts and drawings. */
    make: path.join(folder, "make"),
    /** The files that say how a design is. */
    design: { make: path.join(folder, "make", "make.json"), made: path.join(folder, "make", "made.json"), story: path.join(folder, "make", "story.json"), change: path.join(folder, "make", "change", "change.json") },
    /** What AI runs handed in, one numbered folder each. */
    proposals: path.join(folder, "proposals"),
    /** One saved proposal: `id` is its folder name, such as "p001". */
    proposal: (id: string) => ({ folder: path.join(folder, "proposals", id), file: path.join(folder, "proposals", id, "proposal.json") }),
    lock: path.join(folder, "lock.json"),
    lockBeats,
    /** The heartbeat of the lock with this token. */
    lockBeat: (token: string) => path.join(lockBeats, `${token}.json`),
    /** Claim number `claim` to end the lock with this token. Only one person can make each one. */
    lockEnding: (token: string, claim: number) => path.join(lockBeats, `${token}${ENDING}${claim}`),
    /** The claim number of `name`, a file in lock-beats/, or undefined when it is no claim on this token. */
    lockEndingClaim: (token: string, name: string) => {
      const claim = name.startsWith(`${token}${ENDING}`) ? name.slice(token.length + ENDING.length) : "";
      return /^\d+$/.test(claim) ? Number(claim) : undefined;
    },
  };
}

const ENDING = ".ending.";
/** Job folders start with this. */
export const JOB_PREFIX = ".job-";

/**
 * Files kept on this computer's own disk, never in the workspace: big files only this computer's
 * worker reads, such as a copy of each imported STEP. Everything here can be made again, so it is
 * safe to delete. Tests set KINEMATE_HOME to keep it in another folder. A variable set but empty
 * counts as not set, so the cache never lands in whatever folder the helper started in.
 */
export function localCacheFolder(): string {
  if (process.env.KINEMATE_HOME) return path.join(process.env.KINEMATE_HOME, "cache");
  if (process.platform === "win32") return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "Kinemate", "Cache");
  if (process.platform === "darwin") return path.join(os.homedir(), "Library", "Caches", "Kinemate");
  return path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"), "Kinemate");
}

/**
 * Big files that belong to this computer and are kept, such as downloaded speech models: on Windows
 * in Local, never in Roaming, which would copy them to every computer you sign in to. Tests set
 * KINEMATE_HOME to keep them in another folder.
 */
export function localDataFolder(): string {
  if (process.env.KINEMATE_HOME) return process.env.KINEMATE_HOME;
  if (process.platform === "win32") return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "Kinemate");
  if (process.platform === "darwin") return path.join(os.homedir(), "Library", "Application Support", "Kinemate");
  return path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share"), "Kinemate");
}

/**
 * Where this computer's jobs keep their files while they run: one folder each, with the request,
 * the worker's log and what it made. They stay off the workspace, so nobody else can change what a
 * job reads or writes, or read its log.
 */
export const localJobsFolder = () => path.join(localCacheFolder(), "jobs");

/**
 * Where this computer's AI runs keep their files while they run: one folder each, with the tool
 * box's request, its questions and answers, the heartbeat, and the folder Claude Code starts in.
 */
export const localRunsFolder = () => path.join(localCacheFolder(), "runs");

/** Where each helper that runs on this computer listens, so another one can tell it is alive (see `own-folders.ts`). */
export const localHelpersFolder = () => path.join(localCacheFolder(), "helpers");

/**
 * Where Claude Code works for each chat on this computer: one folder per chat, the same for every
 * turn, because Claude Code keeps its sessions by the folder it ran in.
 */
export const localChatsFolder = () => path.join(localCacheFolder(), "chats");

/**
 * Where the AI program works while it answers a question of the compare page. The same empty folder each time, because
 * Claude Code keeps a folder of its own for each folder it ever ran in. Questions of several modules at once each
 * need their own, as Codex writes its settings and your sign-in there: `number` counts them from 1.
 */
export const localQuestionsFolder = (number = 1) => path.join(localCacheFolder(), number === 1 ? "questions" : `questions-${number}`);
/** Whether `folder` is one the questions work in. */
export const isQuestionsFolder = (folder: string) => path.dirname(folder) === localCacheFolder() && /^questions(-\d+)?$/.test(path.basename(folder));

/**
 * How the worker reads a STEP file into shapes: `read_step` in apps/worker's step_doc.py. Raise it
 * when that changes, such as new read settings or a new OpenCascade, so no fast reopen copy made
 * the old way is ever opened. Making the 3D files differently doesn't change it: that is the cache
 * recipe, and the copy still saves time.
 */
// 2: old raw letters in names are read as CP1252 (`text_page`).
const READ_RECIPE = 2;

/** The local files of one STEP file, by its SHA-256. The same file imported twice shares them. */
export function localPaths(sha256: string) {
  const folder = path.join(localCacheFolder(), "steps", sha256);
  return {
    folder,
    step: path.join(folder, "model.step"),
    /** The fast reopen copy: OpenCascade's own binary copy of the shapes, names, colours and tree. */
    reopen: path.join(folder, `reopen-r${READ_RECIPE}.xbf`),
    /** Piece by piece: the cut-out of each piece, its fast reopen copy, and the cut job's index while it runs. */
    pieces: path.join(folder, "pieces"),
    /** The fast reopen copy of the piece with this key. */
    pieceReopen: (key: string) => path.join(folder, "pieces", `${key}-reopen-r${READ_RECIPE}.xbf`),
  };
}

export type ModulePaths = ReturnType<typeof modulePaths>;
