import { randomBytes } from "node:crypto";
import { rm } from "node:fs/promises";
import path from "node:path";
import { CACHE_RECIPE, CameraLine, costOf, FIRST_CYCLE, guessUp, ModuleFile, NO_COST, placedBy, type PlacementFile, RunNote, type Side, ToolboxRequest, type Up, WorkspaceFile } from "@kinemate/schema";
import { continueChat } from "./chats.ts";
import { ModuleNotFoundError, NoSourceRevisionError, NotAWorkspaceError, PartListMissingError } from "./errors.ts";
import { readRevision } from "./cache.ts";
import { exists } from "./fs/exists.ts";
import { readJson } from "./fs/read-json.ts";
import { retryWhileBusy } from "./fs/retry-while-busy.ts";
import { writeJsonSafely, writeTextSafely } from "./fs/write-json-safely.ts";
import type { HeldLock } from "./lock/lock.ts";
import { settle, switchMark } from "./machine.ts";
import { leftoverFolders, makeOwnFolder } from "./own-folders.ts";
import { localRunsFolder, modulePaths, workspacePaths } from "./paths.ts";
import { readPlacement } from "./placement.ts";
import { idOnList } from "./recent.ts";
import { currentRevision } from "./revisions.ts";
import { addUsage } from "./usage.ts";

/** What an AI run on a module starts from: the names the screens show, and the part list of the STEP file the module is on. */
export type RunInputs = {
  workspace: { id: string; name: string };
  module: { id: string; name: string };
  /** When the module was made, for the chat's first line. */
  moduleMadeAt: string;
  revision: string;
  /** The module's last restore or update as the run starts, or none: what the run makes names the parts of before the next one. */
  mark?: string;
  sha256: string;
  recipe: number;
  /** Which axis of the drawing is up, as the builder chose or Kinemate guessed. */
  up: Up;
  /** Which side of the machine is its front, as the builder chose or the one Kinemate takes. */
  front: Side;
  tree: string;
  parts: string;
  /** The module's motion.json and proposals folder: the step tools read the cycle from them. */
  motion: string;
  proposals: string;
};

/**
 * What a run on the module would look at, for its builder. The tool box reads the module's own files, so
 * a switch that stopped halfway is finished first, and when that can't be, no run starts. Fails with
 * `NoSourceRevisionError` before the first import, and with `PartListMissingError` while the part list of
 * the STEP file it is on isn't made yet. `other` is a revision to look at in place of the one the module is
 * on, with how the machine stands there.
 */
export async function runInputs(held: HeldLock, other?: { revision: string; placement: PlacementFile }): Promise<RunInputs> {
  const { root, moduleId } = held;
  const paths = modulePaths(root, moduleId);
  await settle(held);
  const [workspace, module] = await Promise.all([readJson(workspacePaths(root).file, WorkspaceFile), readJson(paths.file, ModuleFile)]);
  if (!workspace) throw new NotAWorkspaceError(root);
  if (!module) throw new ModuleNotFoundError();
  const mark = await switchMark(root, moduleId);
  const revision = other?.revision ?? (await currentRevision(root, moduleId));
  const file = revision && (await readRevision(root, moduleId, revision));
  if (!revision || !file) throw new NoSourceRevisionError();
  const { tree, parts } = paths.revisionCache(revision);
  if (!(await exists(tree)) || !(await exists(parts))) throw new PartListMissingError();
  const { up, front } = placedBy(other?.placement ?? (await readPlacement(root, moduleId)), guessUp(file.program));
  return {
    workspace: { id: await idOnList(root, workspace.id), name: workspace.name },
    module: { id: moduleId, name: module.name },
    moduleMadeAt: module.createdAt,
    revision,
    ...(mark && { mark }),
    sha256: file.sha256,
    recipe: CACHE_RECIPE,
    up,
    front,
    tree,
    parts,
    motion: paths.motion,
    proposals: paths.proposals,
  };
}

/**
 * A new folder for one AI run on this computer's own disk, holding the tool box's request.json.
 * Questions, answers, the heartbeat and the proposal go into it too, and Claude Code starts in its
 * own empty folder inside. Remove it with `removeRunFolder` when the run ends. The `mark` is made anew for
 * each run: it tells a real message of the engineer from text in a STEP file that only looks like one. A run that
 * only asks one thing gets no messages, so it has none.
 */
export async function makeRunFolder({ tree, parts, up, front, answerWithin, motion, proposals, cycle, asks }: Pick<ToolboxRequest, "cycle" | "tree" | "parts" | "up" | "front" | "answerWithin" | "motion" | "proposals" | "asks">): Promise<{ folder: string; request: ToolboxRequest }> {
  const folder = await makeOwnFolder(localRunsFolder(), "run");
  const request: ToolboxRequest = {
    format: 1,
    tree,
    parts,
    up,
    ...(front && { front }),
    questions: path.join(folder, "questions"),
    proposal: path.join(folder, "proposal.json"),
    beat: path.join(folder, "beat"),
    check: path.join(folder, CHECK_FILE),
    tour: path.join(folder, TOUR_FILE),
    camera: path.join(folder, CAMERA_FILE),
    answerWithin,
    ...(motion && { motion }),
    ...(proposals && { proposals }),
    ...(cycle !== undefined && cycle !== FIRST_CYCLE && { cycle }),
    ...(asks ? { asks } : { mark: randomBytes(6).toString("hex") }),
  };
  await writeJsonSafely(path.join(folder, "request.json"), ToolboxRequest, request);
  return { folder, request };
}

/** The file in a run's folder that says what holds what in the cycle as it plays now. */
const CHECK_FILE = "check.txt";
/** The file in a run's folder that says where each thing that moves stands as each step starts, for the tour guide. */
const TOUR_FILE = "tour.txt";
/** The file in a run's folder that holds the showcase tour's camera line, for the shot tools. */
const CAMERA_FILE = "camera.json";

/**
 * Writes what the tool box knows of the cycle as it plays now into the run's folder, each file in one
 * step: what holds what, for its `cycle` tool, where things stand as each step starts, for its
 * `tour_guide` tool, and the tour's camera line, when there is one, for its shot tools.
 */
export async function writeRunCheck(folder: string, { check, tour, camera }: { check: string; tour: string; camera?: CameraLine }): Promise<void> {
  await writeTextSafely(path.join(folder, CHECK_FILE), check, { makeFolder: false });
  await writeTextSafely(path.join(folder, TOUR_FILE), tour, { makeFolder: false });
  if (camera) await writeJsonSafely(path.join(folder, CAMERA_FILE), CameraLine, camera, { makeFolder: false });
}

/** The file in a run's folder that says what it cost so far, and which chat is its. */
const NOTE_FILE = "note.json";

/** Writes what the run cost so far, and which chat is its, into its folder: what the next start needs if the app closes now. */
export function noteRun(folder: string, note: RunNote): Promise<void> {
  return writeJsonSafely(path.join(folder, NOTE_FILE), RunNote, note, { makeFolder: false });
}

/** Deletes a run's folder once it has ended. On Windows a virus scanner may hold a file in it for a moment. */
export function removeRunFolder(folder: string): Promise<void> {
  return retryWhileBusy(() => rm(folder, { recursive: true, force: true }));
}

/**
 * Ends the runs a helper that no longer runs left behind, such as after a crash or a hard quit:
 * each one's usage line goes into the usage file, ended "app-closed", its chat gets that end too,
 * and its folder goes. Deleting the folder also deletes the heartbeat, so a Claude Code that still
 * runs is ended by its tool box at once. The runs of another Kinemate that is open on this computer
 * go on untouched. One that can't be deleted yet never stops the others: the next start tries it again. Call it when the
 * helper starts.
 */
export async function closeLeftoverRuns(now = new Date()): Promise<void> {
  for (const folder of await leftoverFolders(localRunsFolder())) {
    await closeLeftoverRun(folder, now).catch((error: unknown) => console.error("Kinemate couldn't close a run it left behind:", error));
  }
}

async function closeLeftoverRun(folder: string, now: Date): Promise<void> {
  const file = path.join(folder, NOTE_FILE);
  const note = await readJson(file, RunNote).catch(() => undefined);
  // The note goes first: a folder that stays after all must not count its run again at the next start.
  await retryWhileBusy(() => rm(file, { force: true }));
  if (note) {
    const { usage, chat } = note;
    if (usage) await addUsage({ ...usage, at: now.toISOString(), ended: "app-closed" });
    if (chat) {
      await continueChat(chat.workspace, chat.module, chat.run)
        .add({ type: "end", end: "app-closed", seconds: usage?.seconds ?? 0, ...(usage ? costOf(usage) : NO_COST) })
        .catch(() => {});
    }
  }
  await removeRunFolder(folder);
}
