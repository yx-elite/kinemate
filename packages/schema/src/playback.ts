import { z } from "zod";
import { Belt, Group, MotionStep, Station } from "./ai-run.ts";
import { Box } from "./cache.ts";
import { Background, Light, LiveStyle, Materials, Quality, SavedView } from "./look.ts";
import type { MotionFile } from "./motion.ts";
import { Placement } from "./placement.ts";

// What a shared file holds about a machine: only what the player needs to show it moving. It is a
// list of what goes out, never of what stays: a new field in motion.json or look.json is left out
// until someone adds it here. See docs/share.md.

/** What a finding says for the engineer alone: why Kinora thinks so, and how sure it is. */
const REASONS = { evidence: true, sure: true } as const;
/** What a step says for the engineer alone: who set it, why, and who approved it. */
const REVIEW = { by: true, why: true, guess: true, approved: true, seeThrough: true } as const;

/** The paths of the parts of a belt or a group that are in the file. None are when all of them stay out: the cycle still runs as it did. */
const parts = z.array(z.string().min(1));

/** A belt as the player needs it. */
export const PlayedBelt = Belt.omit(REASONS).extend({ parts });
export type PlayedBelt = z.infer<typeof PlayedBelt>;

const [slide, turn, carried] = Group.options;
/**
 * `box` is how big the group was as drawn, in mm, when a part that stays out of the file made it bigger: where
 * a carried thing stops is worked out from the size of everything on it.
 */
const drawn = { parts, box: Box.optional() };
/** A moving group as the player needs it. */
export const PlayedGroup = z.discriminatedUnion("kind", [slide.omit(REASONS).extend(drawn), turn.omit(REASONS).extend(drawn), carried.omit(REASONS).extend(drawn)]);
export type PlayedGroup = z.infer<typeof PlayedGroup>;

/** The paths of the parts that turn see-through while the step plays: only what the engineer accepted. */
const glass = { glass: z.array(z.string().min(1)).min(1).optional() };
const [move, run, pass] = MotionStep.options;
/** A step of the cycle as the player needs it. */
export const PlayedStep = z.discriminatedUnion("do", [move.omit(REVIEW).extend(glass), run.omit(REVIEW).extend(glass), pass.omit(REVIEW).extend(glass)]);
export type PlayedStep = z.infer<typeof PlayedStep>;

/** A machine's cycle as the player needs it. A whole `MotionFile` fits too, so the 3D view plays both. */
export const PlayedMotion = z.object({ belts: z.array(PlayedBelt), groups: z.array(PlayedGroup), stations: z.array(Station), steps: z.array(PlayedStep) });
export type PlayedMotion = z.infer<typeof PlayedMotion>;

/** Where the camera stands as the file opens: a saved view, without its name. */
export const OpeningView = SavedView.omit({ id: true, name: true });
export type OpeningView = z.infer<typeof OpeningView>;

/**
 * Everything the player gets about a machine besides its 3D model. Its number, `format`, goes up
 * when an older player would show a newer file wrong: that player then says so instead.
 */
export const Playback = z.object({
  format: z.literal(1),
  /** The machine's name, as its module shows it, and its version, such as "v003", when one keeps it. */
  name: z.string().min(1),
  version: z.string().min(1).optional(),
  placement: Placement,
  motion: PlayedMotion.nullable(),
  /** Every cycle in the file when there are several, `motion` with the first: its name and its steps. What moves is the same for all. */
  cycles: z.array(z.object({ name: z.string().min(1), steps: z.array(PlayedStep) })).min(2).optional(),
  /** Whether the cycle plays by itself, round and round, as the file opens. */
  plays: z.boolean(),
  /** Always light or always dark. Left out, the page follows the computer it opens on. */
  theme: z.enum(["light", "dark"]).optional(),
  /** Left out, the machine is shaded. An older player shows it so too. */
  style: LiveStyle.optional(),
  light: Light.optional(),
  quality: Quality.optional(),
  background: Background.optional(),
  /** Whether the machine stands on the floor grid. */
  grid: z.boolean(),
  materials: Materials.optional(),
  views: z.array(SavedView),
  /** Left out, the camera frames the whole machine. */
  opens: OpeningView.optional(),
  /** Parts that are not drawn, such as the fasteners. A path the model doesn't have counts for nothing. */
  hidden: z.array(z.string().min(1)),
  /** "Made with Kinemate", small in a corner. */
  watermark: z.boolean(),
});
export type Playback = z.infer<typeof Playback>;

/** The cycle of `motion` for the player, without its reasons, its approvals and the names of people. */
export const playedOf = (motion: MotionFile): PlayedMotion =>
  PlayedMotion.parse({ ...motion, steps: motion.steps.map(({ seeThrough, ...step }) => ({ ...step, ...(seeThrough?.accepted && { glass: seeThrough.parts }) })) });
