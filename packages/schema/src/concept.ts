import { z } from "zod";
import { AxisName, Expr, PlanDerived, PlanSize, PlanSum } from "./make.ts";

// How a machine works, before anything of its shape is drawn: what moves, how far, what drives it, and in which order. Data from
// Kinora, never a picture: a program draws it with plain signs, moves it, and works out what it takes. A trial shape, like the plan.

const Id = PlanSize.shape.name;
/** A place: a point by its name, or x, y, z. The machine stands with Z up and its front looks to -y. */
const Where = z.union([Id, z.tuple([Expr, Expr, Expr])]);
export type ConceptWhere = z.infer<typeof Where>;

/** A point by its place, or where two links of a given length meet. */
export const ConceptPoint = z.object({
  name: Id,
  at: z.tuple([Expr, Expr, Expr]).optional(),
  meets: z
    .object({ a: Id, long: Expr.describe("Its distance from `a`."), b: Id, far: Expr.describe("Its distance from `b`."), side: AxisName.describe("On which side of the line from a to b.") })
    .optional()
    .describe("Instead of `at`: where a link from `a` and a link from `b` meet, such as the joint of a crank's rod or a four-bar. The program works it out again when a length changes."),
});
export type ConceptPoint = z.infer<typeof ConceptPoint>;

export const GRIPS = ["suction", "jaws", "magnet", "fork", "nest"] as const;

/** One rigid piece of the mechanism, drawn by lines, boxes and rounds. */
export const ConceptBody = z.object({
  id: Id,
  name: z.string().min(1).max(40),
  kind: z.enum(["frame", "moves", "product", "place"]).describe("frame: stands still. place: where the product is taken or set down, such as a table. product: what the machine handles."),
  lines: z.array(z.array(Where).min(2).max(8)).max(8).optional().describe("Links, arms, rods and columns as lines from point to point."),
  boxes: z.array(z.object({ at: Where.describe("The middle of its underside."), size: z.tuple([Expr, Expr, Expr]) })).max(6).optional().describe("Plates, tables, the product: x, y, z size."),
  rounds: z
    .array(z.object({ at: Where.describe("The middle of its first end: of its underside when it stands."), axis: AxisName.optional().describe("The way it goes from there. Left out: +z, up."), d: Expr, h: Expr.describe("How thick or how long, along its axis.") }))
    .max(6)
    .optional()
    .describe("Anything round: turntables, discs, wheels, rollers, round columns, a round product. Never corners of a line."),
  on: Id.optional().describe("The body it lies on or is fixed to, when no joint moves it itself."),
  grip: z.object({ at: Where, by: z.enum(GRIPS) }).optional().describe("Where it holds the product: in the middle of the face it touches."),
  kg: Expr.optional().describe("Its mass with all that is fixed to it. For the product, and for what moves your guess. A weight that one of your `sums` uses is one of `sizes`."),
});
export type ConceptBody = z.infer<typeof ConceptBody>;

export const DRIVES = ["cylinder", "motor", "belt", "screw", "rack", "gears", "hand", "spring", "weight"] as const;

/** What moves, against what, how far, and by which drive. 0 is where it is drawn: its place at rest. */
export const ConceptJoint = z.object({
  id: Id,
  name: z.string().min(1).max(40),
  kind: z.enum(["slide", "turn"]),
  moves: Id.describe("The body it moves. One joint for each body."),
  on: Id.optional().describe("The body it runs on, when that moves too. Left out: the frame."),
  at: Where.describe("A point of the turning axis, or where the guide of a slide is drawn."),
  axis: z.union([AxisName, z.tuple([Where, Where])]).describe("The way of a slide or the axis of a turn, or from one point to another."),
  from: Expr.describe("Lower limit, mm or degrees. At most 0."),
  to: Expr.describe("Upper limit. At least 0."),
  go: z.string().min(1).max(24).optional().describe('What a button says that moves it to its far end, such as "Lift" or "Swing to B".'),
  back: z.string().min(1).max(24).optional().describe('And back to rest, such as "Lower".'),
  drive: z
    .object({
      by: z.enum(DRIVES),
      from: Where.optional().describe("cylinder: its fixed end, on the body the joint runs on. belt or screw: its first end."),
      to: Where.optional().describe("cylinder: the end of its rod, on the moving body. The program works out its stroke and its force also when it stands at an angle or pushes a lever. belt or screw: its other end."),
      n: z.int().min(1).max(8).optional().describe("How many work side by side. Left out: 1."),
    })
    .optional()
    .describe("Left out: a follower, or what a pin moves."),
  follows: z.object({ joint: Id, ratio: Expr.describe("Its mm or degrees for each one of the other.") }).optional().describe("Moved by another joint over gears, a belt or a rack."),
  pin: z.object({ to: Id, at: Where }).optional().describe("The body it moves is pinned to the body `to` at this point, which closes a loop of exactly three joints, such as crank, rod and slide, or the three links of a four-bar. One of the three has the drive, and the pin moves the other two."),
});
export type ConceptJoint = z.infer<typeof ConceptJoint>;

const beside = z.boolean().optional().describe("true: starts together with the step before it. Left out: after it.");
/** One step of the cycle: a joint moves, or the product changes hands. */
export const ConceptStep = z.union([
  z.object({ joint: Id, to: Expr, time: Expr.describe("Seconds."), beside }),
  z.object({ hold: Id.describe("The product."), by: Id.describe("The body that has it from now on: a gripping one takes it, a place gets it back."), time: Expr, beside }),
]);
export type ConceptStep = z.infer<typeof ConceptStep>;

/** What a program can measure on a mechanism, and later on the blocks and the real machine. */
export const MEASURES = ["load", "lift", "carry", "turn", "cycle_time", "width", "depth", "height"] as const;
export type Measure = (typeof MEASURES)[number];

/** One line of what the machine must do. */
export const MakeNeed = z.object({
  id: Id,
  label: z.string().min(1).max(40).describe('What the number is, in two or three words, such as "Carton weight", "Lift height" or "Cycle time". Never a number in it: the size of a product is a line of its own.'),
  value: z.union([z.number(), z.string().min(1).max(80)]).describe('A number, or words such as "6 bar air, no cooling water".'),
  unit: z.string().max(12).describe('"" with words.'),
  is: z.enum(["least", "most", "exactly"]).optional().describe("For a number: whether it is the least, the most, or just that."),
  from: z.enum(["said", "guessed"]).describe("said: the engineer wrote it. guessed: you assumed it."),
  measure: z.enum(MEASURES).optional().describe("What a program measures it by: load the product's kg, lift how far it goes up, carry how far it goes sideways, turn its degrees, cycle_time s, width (x), depth (y) and height (z) the room all of it needs while it moves. Left out: none fits, and the engineer checks it."),
});
export type MakeNeed = z.infer<typeof MakeNeed>;

export const VIEWS = ["front", "side", "top"] as const;
export type ConceptView = (typeof VIEWS)[number];

/** One way to do it. While it is being written it may lack anything but its id, so a program says what is missing, and not this shape. */
export const ConceptIdea = z.object({
  id: Id,
  name: z.string().max(32).describe('How it works, in two or three words, such as "Swing arm" or "Two-axis gantry".'),
  how: z.string().max(200).describe("How it works, in one sentence."),
  good: z.array(z.string().max(90)).max(2).describe("Its two strong points."),
  weak: z.string().max(90).describe("Its weak point."),
  parts: z.int().min(0).max(400).describe("About how many parts it will have."),
  best: z.boolean().optional().describe("true for the one you recommend."),
  views: z.array(z.enum(VIEWS)).max(2).describe("The one or two views that show it best. front: x and z, side: y and z, top: x and y."),
  sizes: z.array(PlanSize).max(10).describe("3 to 8 sizes that make the mechanism what it is, for the engineer to play with."),
  derived: z.array(PlanDerived).max(8).optional(),
  points: z.array(ConceptPoint).max(40),
  bodies: z.array(ConceptBody).max(16),
  joints: z.array(ConceptJoint).max(8),
  cycle: z.array(ConceptStep).max(24),
  sums: z.array(PlanSum).max(4).optional().describe("The few sums that choose a drive which is no cylinder. Cylinders are worked out by the program."),
});
export type ConceptIdea = z.infer<typeof ConceptIdea>;

/** What the engineer asked for, and one or two ways to do it. */
export const Concept = z.object({
  name: z.string().max(40),
  needs: z.array(MakeNeed).max(10),
  ideas: z.array(ConceptIdea).max(2),
  /** Why there is no second idea. */
  only: z.string().max(200).nullable(),
});
export type Concept = z.infer<typeof Concept>;
