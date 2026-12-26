import { z } from "zod";
import { Person } from "./person.ts";

/** A revision's folder name, such as "rev01". Nothing else reaches a path. */
export const RevisionId = z.string().regex(/^rev\d+$/);

/** The SHA-256 of a whole file, in lowercase hex. Two files with the same one are the same file. */
export const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);

/**
 * <workspace>/modules/<module>/source/revNN/revision.json, written once, when a STEP file is
 * imported. The file itself sits next to it as model.step.
 */
export const RevisionFile = z.object({
  format: z.literal(1),
  /** The name the file had on the computer it came from, such as "Conveyor_Rev02.stp". */
  fileName: z.string().min(1),
  bytes: z.number().int().nonnegative(),
  sha256: Sha256,
  importedAt: z.iso.datetime(),
  importedBy: Person,
  /** The design program the STEP file says it came from, such as "Autodesk Inventor 2025". Absent when it names none, and in older files. */
  program: z.string().min(1).optional(),
  /** It was imported to look at first: the module stays on the file it is on until someone updates it to this one. */
  waits: z.literal(true).optional(),
});
export type RevisionFile = z.infer<typeof RevisionFile>;

/** A revision as the screens list it. `id` is its folder name, such as "rev01". */
export const Revision = RevisionFile.omit({ format: true }).extend({ id: z.string() });
export type Revision = z.infer<typeof Revision>;

/** What an import did: saved a new revision, or found the same file already saved. */
export const ImportResult = z.object({ kind: z.enum(["imported", "same"]), revision: Revision });
export type ImportResult = z.infer<typeof ImportResult>;
