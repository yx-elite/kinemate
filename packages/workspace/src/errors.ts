import path from "node:path";
import { type BrokenLock, type LockFile, shownName } from "@kinemate/schema";

/** Every error Kinemate shows to a person. The `code` tells a screen which message to show. */
export class KinemateError extends Error {
  readonly code: string;

  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
    this.code = code;
  }
}

/** A file exists but its content doesn't match its shape. `field` names the wrong part, such as "theme". */
export class InvalidFileError extends KinemateError {
  readonly field: string;

  constructor(path: string, field: string, problem: string) {
    super("INVALID_FILE", `${path}: ${field ? `"${field}" ` : ""}${problem}`);
    this.field = field;
  }
}

/** A file was written by a newer Kinemate. */
export class NewerFormatError extends KinemateError {
  constructor(path: string, found: number, known: number) {
    super("NEWER_FORMAT", `${path} uses format ${found}, but this Kinemate reads up to format ${known}. Update Kinemate.`);
  }
}

/** The disk stayed busy after every retry. */
export class BusyError extends KinemateError {
  constructor(cause: unknown) {
    super("FILE_BUSY", "Another program is still using the file. Close it and try again.", { cause });
  }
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

/** A typed name can't be a folder name on every computer. Nothing was made. */
export class InvalidNameError extends KinemateError {
  constructor(problem: string) {
    super("INVALID_NAME", problem);
  }
}

/** The folder for a new workspace already exists. It was not touched. */
export class WorkspaceExistsError extends KinemateError {
  constructor(folder: string) {
    super("WORKSPACE_EXISTS", `"${path.basename(folder)}" already exists in this folder. Choose another name or another folder.`);
  }
}

/** The workspace already has a module with this name. Upper and lower case count as the same. */
export class ModuleExistsError extends KinemateError {
  constructor(name: string) {
    super("MODULE_EXISTS", `This workspace already has a module called "${name}". Upper and lower case count as the same.`);
  }
}

/** The folder has no workspace.json. */
export class NotAWorkspaceError extends KinemateError {
  constructor(folder: string) {
    super("NOT_A_WORKSPACE", `${folder} is not a Kinemate workspace: it has no workspace.json.`);
  }
}

/** No workspace on the recent list has this id. */
export class WorkspaceNotFoundError extends KinemateError {
  constructor() {
    super("WORKSPACE_NOT_FOUND", "This workspace is not on your recent list. Open its folder again to see it.");
  }
}

/** The workspace has no module with this id. */
export class ModuleNotFoundError extends KinemateError {
  constructor() {
    super("MODULE_NOT_FOUND", "This workspace has no such module. Someone may have moved or removed its folder.");
  }
}

/** The folder doesn't exist, or it is a file. */
export class FolderNotFoundError extends KinemateError {
  constructor(folder: string) {
    super("FOLDER_NOT_FOUND", `${folder} doesn't exist, or it isn't a folder.`);
  }
}

/** The computer doesn't let Kinemate read the folder. */
export class FolderNotReadableError extends KinemateError {
  constructor(folder: string) {
    super("FOLDER_NOT_READABLE", `Kinemate isn't allowed to read ${folder}.`);
  }
}

/** Who a lock names, such as "Engineer B on Computer B", or "Someone" when its lock.json can't be read. */
const builderOf = (lock: LockFile | BrokenLock) => ("builder" in lock ? `${shownName(lock.builder)} on ${lock.builder.computer}` : "Someone");

/** Someone else is building this module. `lock` names them, unless their lock.json can't be read. */
export class LockHeldError extends KinemateError {
  readonly lock: LockFile | BrokenLock;

  constructor(lock: LockFile | BrokenLock) {
    super("LOCK_HELD", `${builderOf(lock)} is building this module.`);
    this.lock = lock;
  }
}

/** Someone may still be building a module of the workspace, so nothing was deleted. */
export class WorkspaceInUseError extends KinemateError {
  constructor(moduleName: string, lock: LockFile | BrokenLock) {
    super("WORKSPACE_IN_USE", `${builderOf(lock)} is building ${moduleName}. Ask them to stop building, then delete the workspace. Nothing was deleted.`);
  }
}

/** The folder is not the workspace on the recent list, so Kinemate deleted nothing. */
export class NotDeletableError extends KinemateError {
  constructor(folder: string) {
    super("NOT_DELETABLE", `Kinemate deletes only the workspace folder it knows, and ${folder} isn't it any more. Nothing was deleted.`);
  }
}

/** The folder is hidden and gone from Kinemate, but some files in it are still on the disk. */
export class DeleteUnfinishedError extends KinemateError {
  constructor(folder: string, cause: unknown) {
    super("DELETE_UNFINISHED", `Some files couldn't be deleted. Close any program that uses them, then delete ${folder} by hand.`, { cause });
  }
}

/** Someone took over this module, so you are no longer its builder. Nothing was written. */
export class LockLostError extends KinemateError {
  constructor() {
    super("LOCK_LOST", "Someone took over this module, so your change was not saved.");
  }
}

/** The file doesn't start the way every STEP file does. Nothing was saved. */
export class NotAStepFileError extends KinemateError {
  constructor(fileName: string) {
    super("NOT_A_STEP_FILE", `"${fileName}" is not a STEP file. Export the model from your design program as STEP (.step or .stp).`);
  }
}

/** The person cancelled an import, or closed the window during it. Nothing was saved. */
export class ImportCancelledError extends KinemateError {
  constructor() {
    super("IMPORT_CANCELLED", "The import was cancelled. Nothing was saved.");
  }
}

/** The module has no version with this id. Someone may have deleted it already. */
export class VersionNotFoundError extends KinemateError {
  constructor(id: string) {
    super("VERSION_NOT_FOUND", `There is no version ${id}. Someone may have deleted it already.`);
  }
}

/** The module has no proposal with this id. */
export class ProposalNotFoundError extends KinemateError {
  constructor(id: string) {
    super("PROPOSAL_NOT_FOUND", `There is no proposal ${id}. Find what moves again.`);
  }
}

/** A window saved a change made on an older copy of the motion: another window changed it since. Nothing was saved. */
export class MotionChangedError extends KinemateError {
  constructor() {
    super("MOTION_CHANGED", "The motion was changed in another window, so your change was not saved. It now shows as it is.");
  }
}

/** A change to the motion before any was accepted, or one that doesn't fit, such as a loop. Nothing was saved. */
export class MotionChangeError extends KinemateError {
  constructor(problem: string) {
    super("MOTION_CHANGE_REFUSED", problem);
  }
}

/** A past chat isn't on this computer. Chats stay on the computer that ran them. */
export class ChatNotFoundError extends KinemateError {
  constructor() {
    super("CHAT_NOT_FOUND", "This chat isn't on this computer. Chats stay on the computer that ran them.");
  }
}

/** An AI run looks at the part list of the STEP file the module is on, and it isn't made yet. Nothing started. */
export class PartListMissingError extends KinemateError {
  constructor() {
    super("PART_LIST_MISSING", "Kinemate is still reading the STEP file. Find what moves once it has listed its parts.");
  }
}

/** The revision's 3D model isn't made yet, or is being made again, so there is nothing to share. */
export class ModelNotReadyError extends KinemateError {
  constructor() {
    super("MODEL_NOT_READY", "Kinemate hasn't finished this STEP file's 3D model. Try again once the 3D view shows it.");
  }
}

/** The shared file isn't in the workspace's exports folder any more, so there is nothing to show. */
export class ExportNotFoundError extends KinemateError {
  constructor() {
    super("EXPORT_NOT_FOUND", "This file isn't in the exports folder any more.");
  }
}

/** The module kept changing while Kinemate read it, so what it read may not belong together. */
export class StillChangingError extends KinemateError {
  constructor() {
    super("STILL_CHANGING", "This module is being changed right now. Try again in a moment.");
  }
}

/** A version is made from a STEP file, and the module has none yet. Nothing was saved. */
export class NoSourceRevisionError extends KinemateError {
  constructor() {
    super("NO_SOURCE_REVISION", "Import a STEP file before you save a version.");
  }
}

/** The module has no revision with this id. */
export class RevisionNotFoundError extends KinemateError {
  constructor() {
    super("REVISION_NOT_FOUND", "This module has no such STEP file.");
  }
}

/**
 * The workspace's copy of a revision's STEP file is gone, or isn't the file that was imported: its
 * SHA-256 differs. Kinemate doesn't read it, so nothing made from it is saved under that SHA-256.
 */
export class StepChangedError extends KinemateError {
  constructor() {
    super("STEP_CHANGED", "This STEP file is missing from the workspace, or someone changed it after the import. Import the file again.");
  }
}

/** The revision's part list has no part at this path, or has not been made yet. */
export class PartNotFoundError extends KinemateError {
  constructor() {
    super("PART_NOT_FOUND", "This revision has no such part. Process the STEP file first.");
  }
}
