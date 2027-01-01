import { type Said, say } from "@kinemate/words";
import { z } from "zod";
import { ProposalId } from "./ai-run.ts";
import { SavedMotion } from "./cycles.ts";
import { asLookFile, FirstLookFile, LookFile } from "./look.ts";
import { MotionFile } from "./motion.ts";
import { Person } from "./person.ts";
import { PlacementFile } from "./placement.ts";
import { RevisionId } from "./revision.ts";
import { refusing } from "./said.ts";

/**
 * <workspace>/modules/<module>/versions/vNNN/version.json, written once, when you save a version.
 * A full version (`full`) is a copy of the module as it was: its folder also holds the module's
 * motion.json (when it had one), look.json and placement.json. Versions saved before Kinemate kept
 * those hold only the STEP file they were made from.
 */
export const VersionFile = z.object({
  format: z.literal(1),
  /** The STEP file it was made from, such as "rev02". */
  revision: RevisionId,
  savedAt: z.iso.datetime(),
  savedBy: Person,
  full: z.literal(true).optional(),
});
export type VersionFile = z.infer<typeof VersionFile>;

/** The longest note a version takes, in characters. */
export const NOTE_LONGEST = 120;

/** Why `note` can't stand beside a version, or null. */
export function noteProblem(note: string): Said | null {
  if (!note.trim()) return say("names.noteEmpty");
  if (note.trim().length > NOTE_LONGEST) return say("names.noteTooLong", { most: NOTE_LONGEST });
  return /[\r\n]/.test(note.trim()) ? say("names.noteOneLine") : null;
}

/** A short note on a version, such as "Before the gripper change": one line, at most `NOTE_LONGEST` characters. */
export const VersionNote = z.string().trim().superRefine(refusing(noteProblem));

/** versions/vNNN/note.json. The one part of a version that can change: the builder can write or clear its note later. */
export const NoteFile = z.object({ format: z.literal(1), note: VersionNote });
export type NoteFile = z.infer<typeof NoteFile>;

/** A version as the screens list it. `id` is its folder name, such as "v001". */
export const Version = VersionFile.omit({ format: true }).extend({ id: z.string(), note: VersionNote.optional() });
export type Version = z.infer<typeof Version>;

/** A version whose version.json can't be read: it is damaged, or a newer Kinemate saved it. It is listed, never fatal. */
export const BrokenVersion = z.object({ id: z.string(), problem: z.string() });
export type BrokenVersion = z.infer<typeof BrokenVersion>;

/** The module's versions, newest first, the ones that can't be read, and the one that keeps the module just as it is now, if any. */
export const VersionList = z.object({ versions: z.array(Version), broken: z.array(BrokenVersion), live: z.string().nullable() });
export type VersionList = z.infer<typeof VersionList>;

/** What a save did: saved a new version, or found nothing changed since the newest one. */
export const SaveResult = z.object({ kind: z.enum(["saved", "same"]), version: Version });
export type SaveResult = z.infer<typeof SaveResult>;

/** What a restore did: the version that keeps the work from before (`before`), and the version brought back. */
export const RestoreResult = z.object({ before: SaveResult, restored: Version });
export type RestoreResult = z.infer<typeof RestoreResult>;

const currentFile = <F extends number, M extends z.ZodType, L extends z.ZodType>(format: F, motion: M, look: L) =>
  z.object({
    format: z.literal(format),
    revision: RevisionId,
    newest: RevisionId,
    pastProposal: ProposalId.optional(),
    mark: z.string().min(1).optional(),
    machine: z.object({ motion: motion.nullable(), look, placement: PlacementFile }).optional(),
  });

/**
 * <workspace>/modules/<module>/current.json: the STEP file the module is on (`revision`), as after a
 * restore or an update. `newest` is the newest STEP file when it was chosen, but for one that waits for
 * its update: once a newer one is imported, the choice ends and the module is on the newest again.
 * `pastProposal` is Kinora's newest proposal when the motion was last brought back or carried over: it
 * and the ones before it never play as a draft again. `machine` is the motion, the look and the
 * placement that belong to `revision`, from the moment the module went to it until each is in its own
 * file. While it is there it counts, and not those files. Its format goes up with those of the files it holds: it is 2 only while it
 * holds a motion with several cycles or tours for another cycle than the first, so an older Kinemate reads every other one. `mark` is another one for each restore and update,
 * and a plain import leaves it: a save made on a page from before it is refused, and so are a draft and an
 * Undo of Kinora's.
 */
export const CurrentFile = z.discriminatedUnion("format", [currentFile(1, MotionFile, FirstLookFile), currentFile(2, SavedMotion, LookFile)]);
export type CurrentFile = z.infer<typeof CurrentFile>;

/** What a current.json says, without its format: `asCurrentFile` gives it that. */
export type Current = Pick<CurrentFile, "revision" | "newest" | "pastProposal" | "mark"> & { machine?: { motion: SavedMotion | null; look: LookFile; placement: PlacementFile } };

/** `current` as a file, in the lowest format that holds it, whatever format it was read from. */
export function asCurrentFile({ machine, format: _, ...current }: Current & { format?: number }): CurrentFile {
  if (!machine) return { format: 1, ...current };
  const look = asLookFile(machine.look);
  return { ...current, format: machine.motion?.format === 2 || look.format === 2 ? 2 : 1, machine: { ...machine, look } } as CurrentFile;
}

/** What happened to a module, for its history. */
export const HistoryKind = z.enum(["build", "take-over", "stop", "save", "restore", "delete-version"]);
export type HistoryKind = z.infer<typeof HistoryKind>;

/**
 * <workspace>/modules/<module>/history/<time>-<random>.json: one thing that happened, written once by
 * the app that did it, so two computers never write the same file. `version` is the version it
 * saved, restored or deleted; a restore's `before` is the version that keeps the work from before.
 * A take-over's `from` is whose lock it took, when that could be read.
 */
export const HistoryFile = z.object({
  format: z.literal(1),
  kind: HistoryKind,
  at: z.iso.datetime(),
  by: Person,
  version: z.string().optional(),
  before: z.string().optional(),
  from: Person.optional(),
});
export type HistoryFile = z.infer<typeof HistoryFile>;

/** One event as the screens list it. `id` is its file name without ".json". */
export const HistoryEvent = HistoryFile.omit({ format: true }).extend({ id: z.string() });
export type HistoryEvent = z.infer<typeof HistoryEvent>;

/** The most events one read of the history returns. "Show more" stops there. */
export const HISTORY_MOST = 10_000;

/** The newest events of a module, newest first, and how many there are in all. */
export const HistoryList = z.object({ events: z.array(HistoryEvent), total: z.number().int().min(0) });
export type HistoryList = z.infer<typeof HistoryList>;
