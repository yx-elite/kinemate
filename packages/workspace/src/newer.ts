import { ChangeFile, CurrentFile, LockFile, LookFile, MadeFile, MakeFile, ModuleFile, type NewerModule, type NewerPart, NoteFile, PlacementFile, ProposalFile, RevisionFile, SavedMotion, StoryFile, VersionFile, WorkspaceFile } from "@kinemate/schema";
import { catchKinemateError, KinemateError, NewerFormatError, NewerModuleError } from "./errors.ts";
import { newestRecord } from "./fs/numbered-folders.ts";
import { assertNotNewer, type FileSchema, newerFormat, readJson } from "./fs/read-json.ts";
import { readFolder } from "./fs/read-folder.ts";
import { modulePaths, workspacePaths } from "./paths.ts";
import { proposalsIn, revisionsIn, versionsIn } from "./records.ts";

/** A file to look at, and what of the module doesn't show while it can't be read. */
type Looked = [file: string, shape: FileSchema, hides?: NewerPart];

/**
 * What a newer Kinemate saved in the module, or null when this one knows every file. While there is any such file,
 * nothing of this Kinemate may write into the module: not even the files it knows, because nobody can tell what in the
 * newer one belongs with them.
 *
 * It looks at the files that say how the module is now, and at the newest version, STEP file and proposal. Those are
 * numbered and only the builder adds them, and no older Kinemate builds after a newer one: so when any is newer, the last is.
 */
export async function newerIn(root: string, moduleId: string): Promise<NewerModule | null> {
  const paths = modulePaths(root, moduleId);
  const [version, revision, proposal] = await Promise.all([versionsIn(paths), revisionsIn(paths), proposalsIn(paths)].map(newestRecord));
  const saved = version && paths.version(version);
  const files: Looked[] = [
    [paths.file, ModuleFile],
    [paths.lock, LockFile],
    [paths.current, CurrentFile],
    [paths.motion, SavedMotion, "motion"],
    [paths.look, LookFile, "look"],
    [paths.placement, PlacementFile, "placement"],
    [paths.design.make, MakeFile],
    [paths.design.made, MadeFile],
    [paths.design.story, StoryFile],
    [paths.design.change, ChangeFile],
    ...(revision ? [[paths.revision(revision).file, RevisionFile] satisfies Looked] : []),
    ...(proposal ? [[paths.proposal(proposal).file, ProposalFile, "draft"] satisfies Looked] : []),
    ...(saved ? ([[saved.file, VersionFile, "versions"], [saved.note, NoteFile], [saved.motion, SavedMotion, "versions"], [saved.look, LookFile, "versions"], [saved.placement, PlacementFile, "versions"]] satisfies Looked[]) : []),
  ];
  const found = await Promise.all(files.map(async ([file, shape, hides]) => ((await newerFormat(file, shape)) === undefined ? [] : [{ hides, shows: !((await catchKinemateError(readJson(file, shape))) instanceof KinemateError) }])));
  const newer = found.flat();
  if (newer.length === 0) return null;
  return { hidden: [...new Set(newer.flatMap(({ hides, shows }) => (hides && !shows ? [hides] : [])))] };
}

/** Fails with `NewerModuleError` when a newer Kinemate saved the module. */
export async function assertKnown(root: string, moduleId: string): Promise<void> {
  if (await newerIn(root, moduleId)) throw new NewerModuleError();
}

/** Fails when a newer Kinemate saved the workspace's own file. With `modules`, also when it saved any of its modules. */
export async function assertWorkspaceKnown(root: string, { modules = false }: { modules?: boolean } = {}): Promise<void> {
  const paths = workspacePaths(root);
  await assertNotNewer(paths.file, WorkspaceFile);
  if (!modules) return;
  const folders = (await readFolder(paths.modules)).filter((entry) => entry.isDirectory() && !entry.name.startsWith("."));
  await Promise.all(folders.map((folder) => assertKnown(root, folder.name)));
}

/** What `read` finds, or `instead` when only a newer Kinemate can read it: for a screen that shows the rest of the module, and says so (`NewerModule`). Never before a write. */
export async function unlessNewer<T, I>(read: Promise<T>, instead: I): Promise<T | I> {
  try {
    return await read;
  } catch (error) {
    if (error instanceof NewerFormatError) return instead;
    throw error;
  }
}

/** A look or a placement in which nothing is chosen, to show in place of one only a newer Kinemate can read. */
export const NOTHING_CHOSEN: LookFile & PlacementFile = { format: 1 };
