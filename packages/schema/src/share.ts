import { z } from "zod";
import { CycleId } from "./cycle-id.ts";
import { LiveStyle, Tours, VisualStyle } from "./look.ts";
import { nameProblem } from "./names.ts";
import { Playback } from "./playback.ts";
import { refusing } from "./said.ts";

// What you choose in the Share window, and what the helper answers. See docs/share.md.

/** The visual style of an HTML file. "own" is the one of the Look page (as a live style). */
const StyleChoice = z.enum(["own", ...LiveStyle.options]);
export type StyleChoice = z.infer<typeof StyleChoice>;

/** The visual style of a video, which can also be ray traced. "own" is the one of the Look page. */
const VideoStyleChoice = z.enum(["own", ...VisualStyle.options]);
export type VideoStyleChoice = z.infer<typeof VideoStyleChoice>;

/** How finely a ray traced video is traced: 8 or 24 rays a pixel. */
export const RaysQuality = z.enum(["good", "best"]);
export type RaysQuality = z.infer<typeof RaysQuality>;
export const RAYS_SAMPLES: Record<RaysQuality, number> = { good: 8, best: 24 };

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
  /** Of the HTML file alone: a customer's computer may be weaker than the one that makes the video. */
  style: StyleChoice,
});
export type ShareChoices = z.infer<typeof ShareChoices>;

/** What you get until you choose something else. */
export const USUAL_SHARE: ShareChoices = { motion: true, views: true, fasteners: false, watermark: true, plays: true, colours: "own", background: "look", detail: "full", style: "own" };

/** What you choose for a video alone. The fasteners, the watermark and the background are the same choice for both. Kept for next time, like `ShareChoices`. */
export const VideoChoices = z.object({
  shape: z.enum(["16:9", "9:16", "1:1"]),
  /** How long the shots of a tour are. The machine keeps its own speed. */
  speed: z.enum(["slow", "normal", "fast"]),
  /** The tour leaves out what no shot shows. Off, the whole cycle plays, and the last shot holds. */
  skips: z.boolean(),
  /** How many times the cycle plays for a camera that stands still. */
  cycles: z.enum(["1", "2", "3"]),
  /** Pixels along the short side. */
  quality: z.enum(["1080", "2160"]),
  /** Pictures a second. */
  frames: z.enum(["24", "30", "60", "120"]),
  /** "own" is the theme you look at now. */
  colours: z.enum(["own", "light", "dark"]),
  style: VideoStyleChoice,
  /** How finely a ray traced video is traced. Kept while another style shows. */
  raysQuality: RaysQuality,
});
export type VideoChoices = z.infer<typeof VideoChoices>;
export const USUAL_VIDEO: VideoChoices = { shape: "16:9", speed: "normal", skips: true, cycles: "1", quality: "1080", frames: "60", colours: "own", style: "own", raysQuality: "good" };

/**
 * The parts that stay out of an HTML file, beside the fasteners: "tour" for those the main tour hides in the whole
 * tour, or these paths, none for every part. A sub-assembly stands for all in it. A video follows its own tour.
 */
export const LeaveOut = z.union([z.literal("tour"), z.array(z.string().min(1))]);
export type LeaveOut = z.infer<typeof LeaveOut>;

/** What to share: the module as it is now (`version` null) or a saved version, seen first from the saved view `opens`, without the parts of `leaveOut`, and how. `cycle` is the one that goes out. Without it an HTML file has all of them, and a video shows the main one. */
export const ShareRequest = z.object({ version: z.string().regex(/^v\d+$/).nullable(), cycle: CycleId.optional(), opens: z.string().min(1).max(40).nullable(), leaveOut: LeaveOut, choices: ShareChoices });
export type ShareRequest = z.infer<typeof ShareRequest>;

/** The last part of the name of every shared file, and of every video. */
export const SHARE_ENDING = ".html";
export const VIDEO_ENDING = ".mp4";
/** The name of a shared file, without its ending. */
export const ShareName = z.string().trim().superRefine(refusing(nameProblem));

/**
 * What a video is filmed from: the STEP file's id, how the machine stands, moves and looks, its visual
 * style on the Look page, and the showcase tours of the cycle, the main one first. It never leaves this computer, so its parts keep their own names.
 */
export const FilmSet = z.object({ revision: z.string().min(1), playback: Playback, style: VisualStyle, tours: Tours });
export type FilmSet = z.infer<typeof FilmSet>;

/** What the Share window shows before anything is saved: what there is to choose from, and what the player would get. */
export const SharePreview = z.object({
  /** The same for the same machine, its version and its STEP file. Another one means the open preview shows a machine that is gone. */
  machine: z.string().min(1),
  moves: z.boolean(),
  /** The cycles to choose from, by the names the screens show. */
  cycles: z.array(z.object({ id: CycleId, name: z.string() })),
  views: z.array(z.object({ id: z.string(), name: z.string() })),
  /** Whether an HTML file would have no part left in it. */
  empty: z.boolean(),
  playback: Playback,
  film: FilmSet,
});
export type SharePreview = z.infer<typeof SharePreview>;

/** How big the file would be, in bytes. */
export const ShareSize = z.object({ bytes: z.number().int().nonnegative() });
export type ShareSize = z.infer<typeof ShareSize>;

/** The saved file: its name, the folder it is in, and its size in bytes. */
export const SharedFile = z.object({ file: z.string().min(1), folder: z.string().min(1), bytes: z.number().int().nonnegative() });
export type SharedFile = z.infer<typeof SharedFile>;

/** Ends the address of a preview, so its page knows the Share window is around it, and not another website that shows a shared file in a frame. */
export const PREVIEW_MARK = "#share-window-of-kinemate";

/** What the page of a shared file tells the Share window that shows it as a preview: its machine shows, or can't. */
export const PlayerSays = z.object({ kinemate: z.enum(["ready", "failed"]) });
export type PlayerSays = z.infer<typeof PlayerSays>;
