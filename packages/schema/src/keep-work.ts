import { z } from "zod";
import { REPLY_WHY_MAX, RunEnd } from "./ai-run.ts";
import { Vector } from "./cache.ts";
import { Materials } from "./look.ts";
import { Placement } from "./placement.ts";

// What carrying the work over to a newer revision asks its person, and what else it says changed:
// `keepWork` in packages/geometry works both out. See "Keeping your work" in docs/geometry.md.

/** A path of a part list, or the start of one, which names a sub-assembly. */
const Path = z.string().min(1);
/** The id of a belt or a group in motion.json. */
const Id = z.string().min(1);
/** A place on a slide's or a turn's travel, in mm or degrees. */
const Place = z.number().finite();

/** `id` names the question, the same each time it is worked out. `things` are the belts and groups it is about. */
const question = { id: z.string().min(1), things: z.array(Id).min(1) };

/**
 * One thing a person must check, with what to show and the answer Kinemate would give, `suggested`.
 * Things that are drawn alike and changed alike share one question.
 */
export const UpdateQuestion = z.discriminatedUnion("asks", [
  /**
   * Which new part each of the `old` ones is now. `new` are the ones that fit equally well: none when
   * all parts of the things are gone. The answer has a new path for each old one, or null for none.
   * A thing left with no part keeps its old paths and its steps, and nothing you see moves.
   */
  z.object({ ...question, asks: z.literal("which"), old: z.array(Path).min(1), new: z.array(Path), suggested: z.array(Path.nullable()) }),
  /**
   * Does it still travel as far? Parts of it, or fixed parts right beside it such as its cylinder, have
   * a new size: `was` and `is` are the sides of each one's own box, in mm. `named` is a hint: the number
   * the new name has where the old one had the travel. The answer is the travel.
   */
  z.object({
    ...question,
    asks: z.literal("travel"),
    travel: Place.positive(),
    parts: z.array(z.object({ old: Path, new: Path, was: Vector, is: Vector })).min(1),
    named: Place.positive().optional(),
    suggested: Place.positive(),
  }),
  /**
   * It is drawn at another place along its own travel, and what holds it stayed: at `to`, and before at
   * `from`. "same" keeps the motion where it was, and only says that the drawing shows it at `to`. "moved"
   * takes the motion along with the drawing. A `to` outside the travel can only be "moved". `others` are more
   * places where the drawing may show it as well, in place of `to`: one of them as the answer is "same", but there.
   */
  z.object({ ...question, asks: z.literal("place"), places: z.array(z.object({ thing: Id, travel: Place, from: Place, to: Place })).min(1), others: z.array(Place).min(1).optional(), suggested: z.enum(["same", "moved"]) }),
  /**
   * Which way does it go now? Its unit may have been mirrored or turned half round, while each part of it
   * looks the same as before. `from` is its axis as it was, `suggested` the one the places of its parts
   * speak for most, and `others` are more that fit them as well, beside these two. The answer is an axis: a
   * slide goes along it, and a turn goes round it.
   */
  z.object({ ...question, asks: z.literal("way"), from: Vector, suggested: Vector, others: z.array(Vector).min(1).optional() }),
  /**
   * Where must it stop now? A slide or turn takes `thing`, or puts it down, and the newer file moved one of
   * the two, so it stops `off` away from where it must be, in mm. `passes` are the "pass" steps where
   * that is so, the first one with this `thing` and this `off`: none when it is so from the start of the
   * cycle, as the slide or turn is drawn elsewhere on its travel and what it holds is not. The motion in `things` ends at `to` before
   * it, with the first of `steps`, and the answer is its new end. The other `steps` then end as much
   * further. `to` itself leaves them. With no `steps`, no one step can bring it there: the answer
   * changes nothing, and a person must look at the cycle.
   */
  z.object({
    ...question,
    asks: z.literal("reach"),
    does: z.enum(["takes", "puts"]),
    thing: Id,
    passes: z.array(Id),
    steps: z.array(Id),
    travel: Place,
    to: Place,
    off: Vector,
    suggested: Place,
  }),
  /** What do these new `parts` move with? They are in or on a thing that moves. The answer is its id, or null when they stand still. */
  z.object({ ...question, asks: z.literal("joins"), parts: z.array(Path).min(1), suggested: Id.nullable() }),
]);
export type UpdateQuestion = z.infer<typeof UpdateQuestion>;

/** The answers so far, by the id of the question. One that doesn't fit its question counts as none. */
export const UpdateAnswers = z.record(z.string(), z.union([z.array(Path.nullable()), z.array(z.number()), z.number(), z.string(), z.null()]));
export type UpdateAnswers = z.infer<typeof UpdateAnswers>;

/** The answer to one question. */
export const UpdateAnswer = UpdateAnswers.valueType;
export type UpdateAnswer = z.infer<typeof UpdateAnswer>;

/** What Kinora said to one question: an answer with its reason, or only why she can't tell. */
export const UpdateReply = z.discriminatedUnion("says", [
  z.object({ says: z.literal("answer"), answer: UpdateAnswer, why: z.string().max(REPLY_WHY_MAX) }),
  z.object({ says: z.literal("unsure"), why: z.string().max(REPLY_WHY_MAX) }),
  /** The run ended without an answer. */
  z.object({ says: z.literal("nothing"), end: RunEnd, message: z.string().optional() }),
]);
export type UpdateReply = z.infer<typeof UpdateReply>;

/** A question of the compare page the person asked Kinora, as it was then, and her reply once there is one. She changes nothing: the person accepts her answer. */
export const AskedKinora = z.object({ question: UpdateQuestion, startedAt: z.iso.datetime(), reply: UpdateReply.optional() });
export type AskedKinora = z.infer<typeof AskedKinora>;

/** What was asked about one newer revision on this computer. `news` goes up with each change, for a page that waits for the next one. */
export const AskedNews = z.object({ news: z.int(), asked: z.array(AskedKinora) });
export type AskedNews = z.infer<typeof AskedNews>;

/**
 * One line in the list of what else changed: parts that changed the same way together. A sub-assembly
 * stands for its parts when more than half of them did.
 */
export const ChangeLine = z.object({
  kind: z.enum(["removed", "added", "reshaped", "moved", "regrouped", "renamed"]),
  /** What it is about in each revision, the biggest first. Nothing in `old` was added, nothing in `new` was removed. */
  old: z.array(Path),
  new: z.array(Path),
  /** How many parts changed so. */
  parts: z.int().positive(),
  /** For "moved": how far they went, in mm, and whether they look turned too. Left out of the line of those that each went another way. */
  by: Vector.optional(),
  turned: z.literal(true).optional(),
  /**
   * For several things that went `by` with no turn: one of `old`, and the one of `new` that stands where it went. Each
   * list has its own order, so the first of one is often not the first of the other. Left out when nothing in one is just one thing in the other.
   */
  pair: z.tuple([Path, Path]).optional(),
  /** For one "reshaped" part: how much longer its box got along x, y and z, in mm. Left out when no side is longer or shorter. */
  grew: Vector.optional(),
});
export type ChangeLine = z.infer<typeof ChangeLine>;

/** How many parts are the same, went somewhere else, have a new shape, are new, and are gone. A part with a new shape in a new place counts once, as a new shape. */
export const ChangeCounts = z.object({ same: z.int(), moved: z.int(), reshaped: z.int(), added: z.int(), removed: z.int() });
export type ChangeCounts = z.infer<typeof ChangeCounts>;

/** Two paths of one part: in the older revision, and in the newer one. */
const Pair = z.tuple([Path, Path]);
/** Each part that changed, by its path, for a 3D view that colours them one by one. Each part counts once, as in `ChangeCounts`. */
export const PartChanges = z.object({ moved: z.array(Pair), reshaped: z.array(Pair), added: z.array(Path), removed: z.array(Path) });
export type PartChanges = z.infer<typeof PartChanges>;

/** What changed from one revision to another. */
const Changed = z.object({
  from: z.string(),
  to: z.string(),
  changes: z.array(ChangeLine),
  counts: ChangeCounts,
  parts: PartChanges,
  /** Where the whole machine went in its file: a turn and a shift in mm, as the three rows of a matrix. */
  went: z.array(z.number()).length(12),
  /** The materials the module's builder chose, for the parts of each file. The 3D view shows what stands behind glass. */
  materials: z.object({ from: Materials, to: Materials }),
});

/** Any two revisions of a module beside each other, only to look at: all that changed is in `changes`. `placement` is how the machine of `from` stands. */
export const RevisionsCompared = Changed.extend({ placement: Placement });
export type RevisionsCompared = z.infer<typeof RevisionsCompared>;

/** What a module becomes on a newer revision, as the compare page shows it before anything is saved. `from` is the one it is on. */
export const UpdatePreview = Changed.extend({
  questions: z.array(UpdateQuestion),
  /** How many things of the machine move, and how many of them carry over with no question. */
  things: z.int(),
  carried: z.int(),
  /** Whether a draft of Kinora's waits to be accepted. The update ends it: only the accepted motion carries over. */
  draft: z.boolean(),
});
export type UpdatePreview = z.infer<typeof UpdatePreview>;
