import { z } from "zod";
import { MakeTalk } from "./make-state.ts";

// A change Kinora plans to a machine a person gave as a STEP file: data that programs carry out. A trial shape, as in make.ts.

const Path = z.string().min(1).max(600);
const Why = z.string().min(1).max(240);
const Vec = z.tuple([z.number(), z.number(), z.number()]);

/** One thing done to some parts of the machine, in the drawing's frame, in mm, with everything as it is drawn. */
export const PartChange = z
  .object({
    what: z.string().min(1).max(80).describe('What an engineer reads, such as "Longer push plate".'),
    product: z.boolean().describe("True for the product the machine handles: it is given, and nobody makes it here. False for every part of the machine, also one the engineer asks to change."),
    parts: z.array(Path).min(1).max(300).describe("Paths of parts, or of sub-assemblies: then everything in them."),
    how: z.enum(["stretch", "round", "move"]),
    axis: z.enum(["x", "y", "z"]).optional().describe("stretch: the way it gets longer. round: the axis of the round wall."),
    at: z.number().optional().describe("stretch: where on that axis the parts are cut. Parts the plane goes through get longer, those beyond it go along, those before it stay."),
    by: z.number().optional().describe("stretch: how much longer, in mm. Below 0: shorter."),
    keep: z.enum(["low", "middle", "high"]).optional().describe("stretch: which side stays where it is. middle: each side goes half the way. low when left out."),
    d: z.number().positive().optional().describe("round: the diameter now, as measured."),
    to: z.number().positive().optional().describe("round: the new diameter, in mm."),
    move: Vec.optional().describe("move: how far, in mm."),
    why: Why,
  })
  .refine(
    ({ how, axis, at, by, d, to, move }) => (how === "move" ? move?.some((mm) => mm !== 0) : axis !== undefined && (how === "round" ? d !== undefined && to !== undefined && d !== to : at !== undefined && !!by)),
    'A stretch needs "axis", "at" and "by", a round needs "axis", "d" and "to", and a move needs "move". Each must change something.',
  );
export type PartChange = z.infer<typeof PartChange>;

export const MachineChangeShape = {
  name: z.string().min(1).max(60).describe('The change in a few words, such as "Product 20 mm wider".'),
  parts: z.array(PartChange).min(1).max(40),
  ends: z.array(z.object({ step: z.string(), to: z.number().describe("Where the step ends now, on its own travel, in mm or degrees."), why: Why })).max(40).optional().describe("Steps of the cycle that must end somewhere else."),
  turnedDown: z.array(z.object({ way: z.string().min(1).max(160), why: Why })).max(6).optional().describe("Other ways you thought of, and why this one is better."),
  notes: z.array(z.string().max(300)).max(8).optional().describe("What the engineer must check, because no program did."),
};
export const MachineChange = z.object(MachineChangeShape);
export type MachineChange = z.infer<typeof MachineChange>;

/** What becomes of a part, and of every copy of it that gets the same. */
export const PartFate = z.object({
  paths: z.array(z.string()).min(1),
  name: z.string(),
  what: z.enum(["stays", "moves", "longer", "shorter", "changed"]),
  /** It is the product: given, and not one of the parts to make or to move. */
  product: z.boolean(),
  by: Vec,
  was: z.array(z.number()),
  now: z.array(z.number()),
  drawing: z.string().nullable(),
  dwg: z.boolean().optional(),
  file: z.string().nullable(),
});
export type PartFate = z.infer<typeof PartFate>;

/** Everything the Change page shows, and what stays in change.json. */
export const ChangeState = MakeTalk.extend({
  stage: z.enum(["start", "planning", "plan", "building", "done"]),
  /** The STEP revision the change starts from, and how many parts it has. */
  from: z.string().nullable(),
  count: z.int(),
  change: MachineChange.nullable(),
  fates: z.array(PartFate),
  checked: z.object({ moments: z.int(), pairs: z.int(), before: z.int() }).nullable(),
});
export type ChangeState = z.infer<typeof ChangeState>;
export const ChangeNews = z.object({ version: z.number(), unsaved: z.string().nullable().default(null), state: ChangeState });
