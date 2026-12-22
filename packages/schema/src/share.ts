import { z } from "zod";
import { nameProblem } from "./names.ts";
import { Playback } from "./playback.ts";

// What you choose in the Share window, and what the helper answers. See docs/share.md.

/** The choices kept for next time, for every module, in settings.json. */
export const ShareChoices = z.object({
  motion: z.boolean(),
  views: z.boolean(),
  /** Off, the shapes of the fasteners stay out of the file. */
  fasteners: z.boolean(),
  watermark: z.boolean(),
  /** The cycle plays by itself as the file opens. */
  plays: z.boolean(),
  /** "own" follows the computer the file opens on. */
  colours: z.enum(["own", "light", "dark"]),
  /** As the Look page has it, or nothing behind the machine at all. */
  background: z.enum(["look", "plain"]),
  /** "smaller" sends the simpler 3D model, which stays within 3 mm of the real one. */
  detail: z.enum(["full", "smaller"]),
});
export type ShareChoices = z.infer<typeof ShareChoices>;

/** What you get until you choose something else. */
export const USUAL_SHARE: ShareChoices = { motion: true, views: true, fasteners: false, watermark: true, plays: true, colours: "own", background: "look", detail: "full" };

/** What to share: the module as it is now (`version` null) or a saved version, seen first from the saved view `opens`, and how. */
export const ShareRequest = z.object({ version: z.string().regex(/^v\d+$/).nullable(), opens: z.string().min(1).max(40).nullable(), choices: ShareChoices });
export type ShareRequest = z.infer<typeof ShareRequest>;

/** The last part of every shared file's name. */
export const SHARE_ENDING = ".html";
/** The name of a shared file, without its ending. */
export const ShareName = z.string().trim().superRefine((name, context) => {
  const problem = nameProblem(name);
  if (problem) context.addIssue({ code: "custom", message: problem });
});

/** What the Share window shows before anything is saved: what there is to choose from, and what the player would get. */
export const SharePreview = z.object({
  /** The same for the same machine, its version and its STEP file. Another one means the open preview shows a machine that is gone. */
  machine: z.string().min(1),
  moves: z.boolean(),
  views: z.array(z.object({ id: z.string(), name: z.string() })), playback: Playback,
});
export type SharePreview = z.infer<typeof SharePreview>;

/** How big the file would be, in bytes. */
export const ShareSize = z.object({ bytes: z.number().int().nonnegative() });
export type ShareSize = z.infer<typeof ShareSize>;

/** The saved file: its name, the folder it is in, and its size in bytes. */
export const SharedFile = z.object({ file: z.string().min(1), folder: z.string().min(1), bytes: z.number().int().nonnegative() });
export type SharedFile = z.infer<typeof SharedFile>;

/** What the page of a shared file tells the Share window that shows it as a preview: its machine shows, or can't. */
export const PlayerSays = z.object({ kinemate: z.enum(["ready", "failed"]) });
export type PlayerSays = z.infer<typeof PlayerSays>;
