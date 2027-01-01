import path from "node:path";
import { type BrokenLock, type LockFile, shownName } from "@kinemate/schema";
import { inEnglish, type Said, say, told } from "@kinemate/words";

/**
 * Every error Kinemate shows to a person, in the language of the app. The `code` says which one it is,
 * for a screen that does more than show it.
 */
export class KinemateError extends Error {
  readonly code: string;
  /** What it says, for writing it again later or in English. */
  readonly said: Said;

  constructor(code: string, said: Said, options?: ErrorOptions) {
    super(told(said), options);
    this.name = new.target.name;
    this.code = code;
    this.said = said;
  }

  /** The same words in English, for Kinora and the logs. */
  get english(): string {
    return inEnglish(this.said);
  }
}

/** A file exists but its content doesn't match its shape. `field` names the wrong part, such as "theme". */
export class InvalidFileError extends KinemateError {
  readonly field: string;

  constructor(file: string, field: string, problem: Said) {
    super("INVALID_FILE", field ? say("errors.invalidField", { file, field, problem }) : say("errors.invalidFile", { file, problem }));
    this.field = field;
  }
}

/** A file was written by a newer Kinemate. */
export class NewerFormatError extends KinemateError {
  constructor(file: string, found: number, known: number) {
    super("NEWER_FORMAT", say("errors.newerFormat", { file, found, known }));
  }
}

/** A newer Kinemate saved this module, so this one only looks at it. Nothing was written. `meanwhile`: its file came while you built, such as through a sync program. */
export class NewerModuleError extends KinemateError {
  constructor({ meanwhile = false } = {}) {
    super("NEWER_MODULE", say(meanwhile ? "errors.newerMeanwhile" : "errors.newerModule"));
  }
}

/** The disk stayed busy after every retry. */
export class BusyError extends KinemateError {
  constructor(cause: unknown) {
    super("FILE_BUSY", say("errors.fileBusy"), { cause });
  }
}

/** The computer doesn't let this person read or write there. On Windows it can also mean another program holds the file, after every retry. */
export class NotAllowedError extends KinemateError {
  constructor(cause: unknown) {
    super("NOT_ALLOWED", say(process.platform === "win32" ? "errors.notAllowedOrBusy" : "errors.notAllowed"), { cause });
  }
}

/** The disk or network drive has no room left. */
export class DiskFullError extends KinemateError {
  constructor(cause: unknown) {
    super("DISK_FULL", say("errors.diskFull"), { cause });
  }
}

/** The drive can't be written to, such as a locked USB stick or a share for reading only. */
export class ReadOnlyDriveError extends KinemateError {
  constructor(cause: unknown) {
    super("READ_ONLY_DRIVE", say("errors.readOnlyDrive"), { cause });
  }
}

/** The drive went away in the middle, such as a network drive or a USB stick. */
export class DriveGoneError extends KinemateError {
  constructor(cause: unknown) {
    super("DRIVE_GONE", say("errors.driveGone"), { cause });
  }
}

/** What the disk says when it can't do something, as an error a person can read. */
const DISK_PROBLEMS: Record<string, new (cause: unknown) => KinemateError> = {
  ENOSPC: DiskFullError,
  EDQUOT: DiskFullError,
  EROFS: ReadOnlyDriveError,
  EIO: DriveGoneError,
  ENOTCONN: DriveGoneError,
  ESTALE: DriveGoneError,
  ENXIO: DriveGoneError,
  ENODEV: DriveGoneError,
  EHOSTDOWN: DriveGoneError,
};

/** `error` in words for a person: itself when it has them already, or what the disk said, such as that it is full. Undefined for anything else, which is a fault of Kinemate's. */
export function inWords(error: unknown): KinemateError | undefined {
  if (error instanceof KinemateError) return error;
  const Known = DISK_PROBLEMS[(error as NodeJS.ErrnoException | undefined)?.code ?? ""];
  return Known && new Known(error);
}

/** Hands back a KinemateError instead of throwing it, so a screen can explain it. Other errors still throw. */
export async function catchKinemateError<T>(work: Promise<T>): Promise<T | KinemateError> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof KinemateError) return error;
    throw error;
  }
}

/** As `catchKinemateError`, also for what the disk says (see `inWords`): for a screen, never to tell a damaged file from a drive that is away. */
export const catchInWords = <T>(work: Promise<T>): Promise<T | KinemateError> =>
  catchKinemateError(
    work.catch((error: unknown) => {
      throw inWords(error) ?? error;
    }),
  );

/** A typed name can't be a folder name on every computer. Nothing was made. */
export class InvalidNameError extends KinemateError {
  constructor(problem: Said) {
    super("INVALID_NAME", problem);
  }
}

/** The folder for a new workspace already exists. It was not touched. */
export class WorkspaceExistsError extends KinemateError {
  constructor(folder: string) {
    super("WORKSPACE_EXISTS", say("errors.workspaceExists", { name: path.basename(folder) }));
  }
}

/** The workspace already has a module with this name. Upper and lower case count as the same. */
export class ModuleExistsError extends KinemateError {
  constructor(name: string) {
    super("MODULE_EXISTS", say("errors.moduleExists", { name }));
  }
}

/** The folder has no workspace.json. */
export class NotAWorkspaceError extends KinemateError {
  constructor(folder: string) {
    super("NOT_A_WORKSPACE", say("errors.notAWorkspace", { folder }));
  }
}

/** No workspace on the recent list has this id. */
/** Someone renamed the module or the workspace after you last saw its name, so nothing was saved. `message` says its name now. */
export class RenamedMeanwhileError extends KinemateError {
  constructor(message: Said) {
    super("RENAMED_MEANWHILE", message);
  }
}

export class WorkspaceNotFoundError extends KinemateError {
  constructor() {
    super("WORKSPACE_NOT_FOUND", say("errors.workspaceNotFound"));
  }
}

/** The workspace has no module with this id. */
export class ModuleNotFoundError extends KinemateError {
  constructor() {
    super("MODULE_NOT_FOUND", say("errors.moduleNotFound"));
  }
}

/** The folder doesn't exist, or it is a file. */
export class FolderNotFoundError extends KinemateError {
  constructor(folder: string) {
    super("FOLDER_NOT_FOUND", say("errors.folderNotFound", { folder }));
  }
}

/** The computer doesn't let Kinemate read the folder. */
export class FolderNotReadableError extends KinemateError {
  constructor(folder: string) {
    super("FOLDER_NOT_READABLE", say("errors.folderNotReadable", { folder }));
  }
}

/** Who a lock names, such as "Engineer B on Computer B", or "Someone" when its lock.json can't be read. */
const builderOf = (lock: LockFile | BrokenLock): Said => ("builder" in lock ? say("errors.builder.known", { person: shownName(lock.builder), computer: lock.builder.computer }) : say("errors.builder.unknown"));

/** Someone else is building this module. `lock` names them, unless their lock.json can't be read. */
export class LockHeldError extends KinemateError {
  readonly lock: LockFile | BrokenLock;

  constructor(lock: LockFile | BrokenLock) {
    super("LOCK_HELD", say("errors.lockHeld", { who: builderOf(lock) }));
    this.lock = lock;
  }
}

/** Someone may still be building a module of the workspace, so nothing was deleted. */
export class WorkspaceInUseError extends KinemateError {
  constructor(moduleName: string, lock: LockFile | BrokenLock) {
    super("WORKSPACE_IN_USE", say("errors.workspaceInUse", { who: builderOf(lock), module: moduleName }));
  }
}

/** The folder is not the workspace on the recent list, so Kinemate deleted nothing. */
export class NotDeletableError extends KinemateError {
  constructor(folder: string) {
    super("NOT_DELETABLE", say("errors.notDeletable", { folder }));
  }
}

/** The folder is hidden and gone from Kinemate, but some files in it are still on the disk. */
export class DeleteUnfinishedError extends KinemateError {
  constructor(folder: string, cause: unknown) {
    super("DELETE_UNFINISHED", say("errors.deleteUnfinished", { folder }), { cause });
  }
}

/** The system Trash or Recycle Bin can't take this folder, so nothing was deleted. */
export class TrashUnavailableError extends KinemateError {
  constructor(folder: string, cause?: unknown) {
    super(
      "TRASH_UNAVAILABLE",
      say(process.platform === "win32" ? "errors.trashUnavailableRecycleBin" : "errors.trashUnavailableTrash", { folder }),
      cause !== undefined ? { cause } : undefined,
    );
  }
}

/** Someone took over this module, so you are no longer its builder. Nothing was written. */
export class LockLostError extends KinemateError {
  constructor() {
    super("LOCK_LOST", say("errors.lockLost"));
  }
}

/** Nothing of the workspace can be found right now, such as while its network drive drops, so nobody can tell who builds. Nothing was written. */
export class WorkspaceAwayError extends KinemateError {
  constructor() {
    super("WORKSPACE_AWAY", say("errors.workspaceAway"));
  }
}

/** The file doesn't start the way every STEP file does. Nothing was saved. */
export class NotAStepFileError extends KinemateError {
  constructor(fileName: string) {
    super("NOT_A_STEP_FILE", say("errors.notAStepFile", { file: fileName }));
  }
}

/** The person cancelled an import, or closed the window during it. Nothing was saved. */
export class ImportCancelledError extends KinemateError {
  constructor() {
    super("IMPORT_CANCELLED", say("errors.importCancelled"));
  }
}

/** The module has no version with this id. Someone may have deleted it already. */
export class VersionNotFoundError extends KinemateError {
  constructor(id: string) {
    super("VERSION_NOT_FOUND", say("errors.versionNotFound", { version: id }));
  }
}

/** The module has no proposal with this id. */
export class ProposalNotFoundError extends KinemateError {
  constructor(id: string) {
    super("PROPOSAL_NOT_FOUND", say("errors.proposalNotFound", { proposal: id }));
  }
}

/** A window saved a change made on an older copy of the motion: another window changed it since. Nothing was saved. */
export class MotionChangedError extends KinemateError {
  constructor() {
    super("MOTION_CHANGED", say("errors.motionChanged"));
  }
}

/** Someone deleted the cycle that is looked at or changed. Nothing was saved. */
export class CycleNotFoundError extends KinemateError {
  constructor() {
    super("CYCLE_NOT_FOUND", say("errors.cycleNotFound"));
  }
}

/** A change to the motion before any was accepted, or one that doesn't fit, such as a loop. Nothing was saved. */
export class MotionChangeError extends KinemateError {
  constructor(problem: Said) {
    super("MOTION_CHANGE_REFUSED", problem);
  }
}

/** A past chat isn't on this computer. Chats stay on the computer that ran them. */
export class ChatNotFoundError extends KinemateError {
  constructor() {
    super("CHAT_NOT_FOUND", say("errors.chatNotFound"));
  }
}

/** An AI run looks at the part list of the STEP file the module is on, and it isn't made yet. Nothing started. */
export class PartListMissingError extends KinemateError {
  constructor() {
    super("PART_LIST_MISSING", say("errors.partListMissing"));
  }
}

/** The revision's 3D model isn't made yet, or is being made again, so there is nothing to share. */
export class ModelNotReadyError extends KinemateError {
  constructor() {
    super("MODEL_NOT_READY", say("errors.modelNotReady"));
  }
}

/** Every part stays out of the file to share, so there would be nothing in it. */
export class NothingToShareError extends KinemateError {
  constructor() {
    super("NOTHING_TO_SHARE", say("errors.nothingToShare"));
  }
}

/** The cycle chosen for a shared file was deleted since, so there is none to make the file of. */
export class CycleGoneError extends KinemateError {
  constructor() {
    super("CYCLE_GONE", say("errors.sharedCycleGone"));
  }
}

/** The shared file isn't in the workspace's exports folder any more, so there is nothing to show. */
export class ExportNotFoundError extends KinemateError {
  constructor() {
    super("EXPORT_NOT_FOUND", say("errors.exportNotFound"));
  }
}

/** The module kept changing while Kinemate read it, so what it read may not belong together. */
export class StillChangingError extends KinemateError {
  constructor() {
    super("STILL_CHANGING", say("errors.stillChanging"));
  }
}

/** A restore or an update came since the page read the module, so what it saves may name parts of another STEP file. Nothing was saved. */
export class ModuleSwitchedError extends KinemateError {
  constructor() {
    super("MODULE_SWITCHED", say("errors.moduleSwitched"));
  }
}

/** What a chat kept of the machine at one of its messages is missing or damaged on this computer. Nothing changed. */
export class CheckpointGoneError extends KinemateError {
  constructor() {
    super("CHECKPOINT_GONE", say("errors.checkpointGone"));
  }
}

/** A version is made from a STEP file, and the module has none yet. Nothing was saved. */
export class NoSourceRevisionError extends KinemateError {
  constructor() {
    super("NO_SOURCE_REVISION", say("errors.noSourceRevision"));
  }
}

/** The module has no revision with this id. */
export class RevisionNotFoundError extends KinemateError {
  constructor() {
    super("REVISION_NOT_FOUND", say("errors.revisionNotFound"));
  }
}

/**
 * The workspace's copy of a revision's STEP file is gone, or isn't the file that was imported: its
 * SHA-256 differs. Kinemate doesn't read it, so nothing made from it is saved under that SHA-256.
 */
export class StepChangedError extends KinemateError {
  constructor() {
    super("STEP_CHANGED", say("errors.stepChanged"));
  }
}

/** The revision's part list has no part at this path, or has not been made yet. */
export class PartNotFoundError extends KinemateError {
  constructor() {
    super("PART_NOT_FOUND", say("errors.partNotFound"));
  }
}
