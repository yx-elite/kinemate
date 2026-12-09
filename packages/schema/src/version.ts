import { z } from "zod";
import { Person } from "./person.ts";
import { RevisionId } from "./revision.ts";

/**
 * <workspace>/modules/<module>/versions/vNNN/version.json, written once, when you save a version.
 * Later milestones add the motion and the rest of the machine to this same file.
 */
export const VersionFile = z.object({
  format: z.literal(1),
  /** The STEP file it was made from, such as "rev02". */
  revision: RevisionId,
  savedAt: z.iso.datetime(),
  savedBy: Person,
});
export type VersionFile = z.infer<typeof VersionFile>;

/** A version as the screens list it. `id` is its folder name, such as "v001". */
export const Version = VersionFile.omit({ format: true }).extend({ id: z.string() });
export type Version = z.infer<typeof Version>;

/** What a save did: saved a new version, or found nothing changed since the newest one. */
export const SaveResult = z.object({ kind: z.enum(["saved", "same"]), version: Version });
export type SaveResult = z.infer<typeof SaveResult>;
