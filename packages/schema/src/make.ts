import { z } from "zod";

// The plan of a machine Kinora makes from words: data, never code. A program places every part from it, draws it and
// checks it. This is a trial shape: it may still change, so nothing saved with it is promised to open later.

/** A short name of the plan: a part, a joint, a step. */
const Id = z
  .string()
  .regex(/^[a-z][a-z0-9_]*$/, "Use small letters, digits and _ only, starting with a letter.")
  .max(40);

/** A number, or a sum of the plan's sizes, such as "table_w / 2 - 20". mm and degrees. */
export const Expr = z.union([z.number(), z.string().max(200)]);
export type Expr = z.infer<typeof Expr>;
const Point = z.tuple([Expr, Expr, Expr]);

export const AXES = ["+x", "-x", "+y", "-y", "+z", "-z"] as const;
export const AxisName = z.enum(AXES);
export type AxisName = z.infer<typeof AxisName>;

const Source = z.string().max(600).optional().describe("The address of the web page its numbers come from. Only for what a search gave you.");

/** A named size the engineer can change afterwards, between its limits. */
export const PlanSize = z.object({
  name: Id,
  label: z.string().min(1).max(40).describe('What an engineer reads, such as "Table width". Never its unit.'),
  value: z.number(),
  min: z.number(),
  max: z.number(),
  unit: z.string().min(1).max(12).describe('As an engineer writes it: "mm", "deg", "kg", "N", "Nm", "bar", "s", "rpm", "rad/s²", "kg·m²". "pcs" only for a number of things. A bare number, such as a friction or a ratio: "none".'),
  why: z.string().min(1).max(160).describe("Where the number comes from: the words, a sum, a standard, or your guess."),
  source: Source,
});
export type PlanSize = z.infer<typeof PlanSize>;

/** A size worked out from others. */
export const PlanDerived = z.object({ name: Id, label: z.string().min(1).max(40), is: Expr, unit: PlanSize.shape.unit });
export type PlanDerived = z.infer<typeof PlanDerived>;

/** What the cut list of a welded part calls a piece. */
const Piece = z.string().min(1).max(30).optional().describe('In a welded part: what its cut list calls it, such as "Foot plate".');

/** A rough body of a part, in the part's own frame. */
export const PlanBlock = z.discriminatedUnion("shape", [
  z.object({ shape: z.literal("box"), name: Piece, from: Point.describe("One corner."), to: Point.describe("The opposite corner.") }),
  z.object({ shape: z.literal("round"), name: Piece, at: Point.describe("The middle of its first end."), axis: AxisName, length: Expr, d: Expr, bore: Expr.optional() }),
  z
    .object({
      shape: z.literal("tube"),
      name: Piece,
      at: Point.describe("The middle of its first end."),
      axis: AxisName,
      length: Expr,
      b: Expr.optional().describe("Outside, along `wide`."),
      h: Expr.optional().describe("Outside, the other way. Left out: square."),
      d: Expr.optional().describe("In place of `b`: a round one's outside."),
      t: Expr.describe("Its wall."),
      wide: AxisName.optional().describe("Left out: +x, or +y when it runs along x."),
    })
    .describe("A steel tube one can buy, with its real round corners. `show_ports` names sizes."),
]);
export type PlanBlock = z.infer<typeof PlanBlock>;

/** What a made part has beyond its blocks and holes, each measured on the finished solid. */
export const PlanFeature = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("pocket"), name: Id, from: Point, to: Point, opens: AxisName.describe("The way the cutter comes in. The pocket's box may stand out of the part there."), r: Expr.optional().describe("Radius of its corners along `opens`, 3 or more. Half its width makes a slot.") }).describe("Material taken away: a pocket, slot, window or cut-out."),
  z.object({ kind: z.literal("wedge"), name: Id, corner: Point.describe("The square corner, in the middle of its thickness."), legs: z.tuple([z.object({ way: AxisName, length: Expr }), z.object({ way: AxisName, length: Expr })]), thick: Expr }).describe("A triangular rib that stiffens a corner between two walls."),
  z.object({ kind: z.literal("corners"), axis: z.enum(["x", "y", "z"]), r: Expr, n: z.int().min(1).max(40).optional().describe("How many corners. Left out: every outer one.") }).describe("The outer corners along an axis, rounded."),
  z.object({ kind: z.literal("chamfer"), axis: z.enum(["x", "y", "z"]), width: Expr }).describe("The edges of the two end faces along an axis, broken at 45 degrees."),
  z
    .object({
      kind: z.literal("teeth"),
      name: Id,
      form: z.enum(["gear", "rack", "worm", "wheel", "ball_screw"]).describe("gear: spur or helical. wheel: turned by a worm."),
      at: Point.describe("The middle of the teeth's first end, on the axis. A rack: on the face of its tips."),
      axis: AxisName.describe("The turning axis. A rack: the way it runs."),
      width: Expr.describe("How long the teeth are along the axis: a gear's face width, the length of a worm or a ball screw's thread. A rack: across its teeth."),
      module: Expr.optional().describe("Normal module, a standard one such as 1, 1.5, 2. A worm's along its axis, and a wheel takes its worm's."),
      count: Expr.optional().describe("Teeth, or the starts of a worm."),
      helix: Expr.optional().describe("Helix angle of a helical gear or rack, in degrees, over 0. Left out: straight teeth."),
      hand: z.enum(["right", "left"]).optional().describe("Two helical gears in mesh have opposite hands. A worm's wheel takes its worm's."),
      shift: Expr.optional().describe("Profile shift x, in modules."),
      d: Expr.optional().describe("A worm's reference diameter."),
      out: AxisName.optional().describe("A rack: the way its teeth look."),
      height: Expr.optional().describe("A rack: from the tips to its back."),
      quality: z.string().regex(/^\d{1,2}$/).optional().describe('ISO 1328 class, such as "7". Left out: 8.'),
      meshes: z.string().regex(/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/).optional().describe('"part.feature" of the teeth that drive these. A wheel names its worm, a ball screw its nut ("nut.thread"). Only one of two in mesh names the other.'),
    })
    .describe("Real teeth. They bring their own round blank (a rack its bar): blocks are only for hubs, shafts and webs."),
  z.object({ kind: z.literal("clear"), name: Id, from: Point, to: Point, why: z.string().min(1).max(160) }).describe("Where no material may ever stand, such as the way of a screwdriver or a moving part."),
]);
export type PlanFeature = z.infer<typeof PlanFeature>;

/** A hole at a port. The program drills it: the part's own code never does. */
export const PlanHole = z.object({
  d: Expr.optional().describe("Diameter. Leave out with a thread."),
  thread: z.string().regex(/^M\d+(\.\d+)?(x\d+(\.\d+)?)?$/).optional().describe('A metric thread, such as "M6" or "M10x1.25".'),
  depth: Expr.optional().describe("Left out: right through the part."),
  head: z.object({ d: Expr, depth: Expr }).optional().describe("A counterbore for a screw head."),
});
export type PlanHole = z.infer<typeof PlanHole>;

/** A place where a part meets others: a face, a hole or a pattern of holes, a pin. `out` points away from the part's material. */
export const PlanPort = z.object({
  name: Id,
  at: Point.describe("Its middle, in the part's own frame, on the surface."),
  out: AxisName.describe("The way out of the part's material there."),
  along: AxisName.optional().describe("A direction in the face, square to `out`, that lines up with the other part's. Left out: +x, or +y when out is x."),
  spots: z.array(z.tuple([Expr, Expr])).max(60).optional().describe("Several places of one kind: each as [along, across] from `at`. `across` is out × along."),
  grid: z.object({ n: z.tuple([z.int().min(1).max(20), z.int().min(1).max(20)]), pitch: z.tuple([Expr, Expr]) }).optional().describe("Or a grid round `at`: how many and how far apart, along and across."),
  circle: z.object({ n: z.int().min(2).max(40), d: Expr, from: Expr.optional() }).optional().describe("Or a bolt circle round `at`: how many, its diameter, and the angle of the first one from `along`."),
  hole: PlanHole.optional(),
  fit: z.object({ d: Expr, zone: z.string().regex(/^[A-Za-z]{1,2}\d{1,2}$/), why: z.string().min(1).max(160) }).optional().describe('A bore or shaft here that needs an ISO 286 fit, such as { d: 32, zone: "H7" }.'),
  datum: z.object({ letter: z.enum(["A", "B", "C"]), why: z.string().min(1).max(160) }).optional(),
  controls: z
    .array(z.object({ kind: z.enum(["position", "flatness", "perpendicularity", "parallelism"]), tol: z.number().positive().max(5), to: z.array(z.enum(["A", "B", "C"])).max(3), why: z.string().min(1).max(160) }))
    .max(4)
    .optional()
    .describe("Geometric tolerances, only where the function asks for one."),
  ra: z.object({ um: z.number().positive().max(25), why: z.string().min(1).max(160) }).optional().describe("Roughness of this face, when it must be finer than the rest."),
});
export type PlanPort = z.infer<typeof PlanPort>;

/** Where a part sits: one of its ports on a port of another part, face to face. */
export const PlanPlace = z.object({
  port: Id.describe("This part's own port."),
  on: z.string().regex(/^(ground|[a-z][a-z0-9_]*(#\d+)?\.[a-z][a-z0-9_]*)$/).describe('"part.port" of the part it sits on. That part may have many copies or its port many spots: this part then gets one copy for each. "part#2.port" takes only the second copy. "ground" for the one part everything stands on.'),
  gap: Expr.optional().describe("Distance between the two faces, such as the height a slide starts at. 0 when left out. Below 0 the part goes in."),
  shift: z.tuple([Expr, Expr]).optional().describe("Moves it in the face, along and across the other port. Only when no port can say it."),
  turn: Expr.optional().describe("Degrees about the other port's `out`."),
});
export type PlanPlace = z.infer<typeof PlanPlace>;

/** A part that is bought: from Kinemate's own list. Its blocks and ports come from the list. */
export const PlanStock = z.object({
  item: z.string().min(1).describe("The name on the list of standard parts (see the stock tool)."),
  with: z.record(z.string(), z.union([z.string(), z.number()])).describe('What you choose, such as { "bore": 32, "stroke": "lift" }. Numbers may be sums of sizes.'),
});
export type PlanStock = z.infer<typeof PlanStock>;

/** "part", "part.port", or one copy of it. */
const Meets = z.string().regex(/^[a-z][a-z0-9_]*(#\d+)?(\.[a-z][a-z0-9_]*)?$/, 'Name a part, or one of its ports such as "drive.base_holes".');

/** Screws or pins that hold two parts together. A program makes the holes in both, chooses the length and puts them in. */
export const PlanScrews = z.object({
  id: Id,
  thread: z.enum(["M3", "M4", "M5", "M6", "M8", "M10", "M12", "M16"]).optional(),
  pin: z.union([z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(8), z.literal(10), z.literal(12)]).optional().describe("In place of `thread`: dowel pins of this diameter, which give `through` its exact place on `into`. Without `n` two: one in a round hole and one in a slot, so they never fight each other. n: 1 where a spigot places the part already."),
  through: Meets.describe("The part their heads hold."),
  into: Meets.describe("The part with the thread."),
  n: z.int().min(1).max(12).optional().describe("How many. Kinemate sets them out on the face the two share. Left out where a bought part has the holes."),
  circle: z.object({ d: Expr, from: Expr.optional() }).optional().describe("With `n`, where it matters: on this bolt circle round the middle of that face."),
  spots: z.array(z.tuple([Expr, Expr])).max(60).optional().describe("In place of `n`, where it matters: each as [along, across] from the middle of the port, or of the place, where the two meet."),
  head: z
    .preprocess((head) => (head === "sunk" || head === "on top" ? "socket" : head), z.enum(["socket", "button", "countersunk", "hexagon"]).optional())
    .optional()
    .describe("Left out: socket, which is sunk where the part is thick enough. hexagon: big joints, feet, where a spanner gets at it. button: guards and covers people touch. countersunk: a flush face on a thin plate, or where something slides over it."),
  press: z.boolean().optional().describe("true: set screws. `through` is the port on the outside of a hub or collar, looking away from its axis, `into` the shaft in it. `n`: 1, or 2 at a right angle."),
  second: z.enum(["slot", "diamond"]).optional().describe("With `pin`: how the second one leaves the distance free. Left out: a slot, milled with the part. diamond: a flattened pin in a round hole, for a hardened part or where a slot finds no room."),
  nut: z.boolean().optional().describe("true: through both, with a nut behind."),
  bracket: z.literal("gusset").optional().describe("In place of `thread`: `through` and `into` are two aluminium profiles that meet at right angles. Every corner with room gets a gusset and what holds it."),
  slot: z.enum(["bolt", "nut"]).optional().describe("On an aluminium profile. bolt: a hammer head bolt in the slot and a flanged nut outside: few pieces, quickly put on, for a plate of 6 mm at most, and it stands 16 mm out. nut: a screw into a slot nut: low, and for any thickness. Left out: gussets get bolts where a spanner has room, plates get nuts."),
});
export type PlanScrews = z.infer<typeof PlanScrews>;

/** A ready group of parts that belong together. A program writes its parts, sizes, joint and screws into the plan, where each can still be changed. */
export const PlanGroup = z.object({
  id: Id.describe("Its parts, sizes and screws begin with it."),
  group: z.enum(["guided_lift", "guided_push", "rotary_base", "clamp"]),
  on: PlanPlace.shape.on.describe('What it stands on: "ground", or the port of a level face such as "base.top".'),
  gap: PlanPlace.shape.gap,
  shift: PlanPlace.shape.shift,
  turn: PlanPlace.shape.turn,
  moves: Id.optional().describe("The id its moving part gets. Give the idea's body that moves, and the joint and cycle that are there find it."),
  with: z.record(z.string(), z.union([z.string(), z.number()])).describe("The numbers that matter to you, each a number or a sum of sizes. The rest keeps its usual value."),
  screwed: z.boolean().optional(),
});
export type PlanGroup = z.infer<typeof PlanGroup>;

/** Colours by what a part is, so every machine reads the same. */
export const PART_COLOURS = ["steel", "zinc", "aluminium", "black", "frame", "cover", "clear", "accent", "plastic", "rubber", "brass", "product"] as const;

export const PlanPart = z.object({
  id: Id,
  name: z.string().min(1).max(60).describe('What an engineer calls it, such as "Base Plate".'),
  kind: z.enum(["made", "bought", "product"]).describe("product: what the machine handles. It is drawn from its blocks only."),
  origin: z.enum(["new", "kept", "changed"]).optional().describe("Only for a machine that was there before. Left out: new."),
  does: z.string().min(1).max(200).describe("What it is for, in one sentence."),
  material: z.string().max(60).optional().describe('Such as "EN AW-6082 T6" or "S235JR". For made parts.'),
  how: z.enum(["milled", "turned", "welded"]).optional().describe("How a made part is made. Left out: turned when it is round, else milled from one piece. welded: put together from tubes, plates and bars, one block each, then milled and drilled where it matters."),
  welds: z
    .array(
      z.object({
        of: z.tuple([z.string().max(40), z.string().max(40)]).describe("The names of its two pieces, or of a wedge."),
        a: Expr.optional().describe("Throat of a fillet, mm."),
        length: Expr.optional().describe("mm of each bead, with `gap` between them. Left out: all along."),
        gap: Expr.optional(),
        sides: z.enum(["one", "both"]).optional(),
        why: z.string().min(1).max(160),
      }),
    )
    .max(12)
    .optional()
    .describe("Only where a weld must be another than Kinemate sets by itself."),
  mass: Expr.optional().describe("kg, for a product or when you know it."),
  colour: z.enum(PART_COLOURS).describe("What it looks like. clear: a sheet one sees through, such as a guard of polycarbonate."),
  blocks: z.array(PlanBlock).max(30).optional().describe("The rough shape, in the part's own frame, for made parts and products. Its outer size is binding: the finished part may not stand out of it."),
  ports: z.array(PlanPort).max(24).optional().describe("For made parts and products. A bought part has the ports of the list."),
  stock: PlanStock.optional(),
  source: Source,
  places: z.array(PlanPlace).min(1).max(40),
  features: z.array(PlanFeature).max(30).optional().describe("For a made part: what its finished shape has beyond blocks and holes. A program makes it and measures each one."),
  build: z.string().max(1200).optional().describe("Only for a shape that blocks, holes and features can't say, such as a curved or tapered outline: what it is, in words with the plan's sizes. Someone then writes that part by hand."),
});
export type PlanPart = z.infer<typeof PlanPart>;

/** What moves: a part, and every part that sits on it, along or about the port it sits on. */
export const PlanJoint = z.object({
  id: Id,
  name: z.string().min(1).max(60),
  kind: z.enum(["slide", "turn"]),
  part: Id.describe("The part that moves against what it sits on. All that sits on it goes along."),
  axis: AxisName.optional().describe("World direction of a slide, or the turning axis. Left out: the `out` of the port the part sits on."),
  from: Expr.describe("Lower limit, mm or degrees. 0 is where the places put the part."),
  to: Expr.describe("Upper limit."),
  follows: z.object({ joint: Id, ratio: Expr.describe("Its mm or degrees for each one of the other, such as \"-z1 / z2\".") }).optional().describe("It has no drive of its own and moves with another joint."),
  pin: z.object({ port: Id.describe("This part's own port, at the pin."), to: Id.describe("The part it is pinned to, which another joint moves.") }).optional().describe("Closes a loop of exactly three joints, such as crank, rod and slide, or a cylinder that swings with its rod on a lever. The cycle moves one of the three, and the pin the other two."),
  drive: z.string().max(120).describe("What moves it, such as the id of its cylinder."),
});
export type PlanJoint = z.infer<typeof PlanJoint>;

const CopyName = z.string().regex(/^[a-z][a-z0-9_]*(#\d+)?$/, 'Name a part, or one copy of it such as "pad#2".');
const when = {
  time: Expr.describe("Seconds, over 0 and at most 120."),
  after: Id.optional().describe("The step it waits for. Left out: the start of the cycle."),
  with: Id.optional().describe("Or the step it starts together with."),
  wait: Expr.optional().describe("Seconds it waits first."),
  why: z.string().min(1).max(160),
};
/** A joint moves. */
export const PlanMove = z.object({ id: Id, joint: Id, to: Expr, ...when });
/** A part changes hands: from the step's start on it goes along with `by`, from just where it is. */
export const PlanHold = z.object({
  id: Id,
  hold: CopyName.describe("The part that is taken or let go, such as the product. With no number: all its copies."),
  by: CopyName.describe("The part that has it from now on: one that moves takes it, and one that stands still gets it back."),
  ...when,
});

/** One step of the first cycle: a joint moves, or a part changes hands. */
export const PlanStep = z.union([PlanMove, PlanHold]);
export type PlanStep = z.infer<typeof PlanStep>;

/** A sum the program works out, with what it must keep to. */
export const PlanSum = z.object({
  id: Id,
  name: z.string().min(1).max(60),
  formula: z.string().min(1).max(160).describe('As an engineer writes it, such as "F = p · A · η".'),
  is: Expr,
  unit: z.string().max(12),
  atLeast: Expr.optional(),
  atMost: Expr.optional(),
  why: z.string().min(1).max(200),
});
export type PlanSum = z.infer<typeof PlanSum>;

/** A beam the program works out: how far it bends and how hard it is pulled. */
export const PlanBend = z.object({
  part: Id,
  name: z.string().min(1).max(60),
  held: z.enum(["one end", "both ends"]),
  length: Expr,
  force: Expr.describe("N, at the free end, or in the middle between two supports."),
  section: z.union([z.object({ width: Expr, height: Expr }), z.object({ d: Expr }), z.object({ profile: Id.describe("The id of an aluminium profile, or of a made part with a steel tube. Kinemate takes its real section, e and yield, and checks the weld at the tube's foot."), push: z.enum(["x", "y"]).describe("Along which of its own sides the force pushes. A made part: of its own frame.") })]),
  e: z.number().positive().optional().describe("N/mm²: 210000 for steel, 70000 for aluminium. Left out for a profile."),
  yield: z.number().positive().optional().describe("Yield strength, N/mm². Left out for a profile."),
  atMost: z.number().positive().describe("mm it may bend."),
});
export type PlanBend = z.infer<typeof PlanBend>;

/** A chain of sizes worked out at its worst: what is left of a gap when every part is at its limit. */
export const PlanChain = z.object({
  name: z.string().min(1).max(60),
  why: z.string().min(1).max(200),
  links: z
    .array(z.object({ name: z.string().min(1).max(60), size: Expr, way: z.enum(["+", "-"]), zone: z.string().optional().describe("An ISO 286 zone, such as H7."), plus: z.number().optional(), minus: z.number().optional().describe("As a positive number. With no zone, plus or minus, the general tolerance holds.") }))
    .min(2)
    .max(12),
  atLeast: z.number(),
  atMost: z.number(),
});
export type PlanChain = z.infer<typeof PlanChain>;

/** What is usual in a shop, and may be left on purpose. */
export const CHOICE_RULES = ["round_edges", "groove", "step", "fitting", "tube", "place"] as const;
export const PlanChoice = z.object({
  id: Id,
  rule: z.enum(CHOICE_RULES).describe("round_edges: outer edges rounded, not chamfered. groove: a broken edge on both plates of a joint, seen as a line between them. step: two outer faces or corners that don't run on as one. fitting: another fitting in the air connections of the drives in `parts` than Kinemate puts in, or one that no spanner gets to. tube: a hollow put together from plates, or a tube of a size that isn't on the list. place: no pins in a joint that Kinemate wants placed, or more than place it."),
  parts: z.array(Id).max(4).optional().describe("Which parts, or the two of a joint. Left out: the whole machine."),
  size: Expr.optional().describe("mm, where it has one. Of a fitting its tube: 4, 6, 8 or 10."),
  use: z.enum(["flow_control", "elbow", "straight", "plug", "silencer"]).optional().describe("Only for fitting: what goes in. Left out: what Kinemate picks."),
  port: z.enum(["front", "rear", "left", "right"]).optional().describe("Only for fitting: one connection. A cylinder has front (draws its rod in) and rear, a turning drive or a stopper left and right."),
  why: z.string().min(1).max(160),
});
export type PlanChoice = z.infer<typeof PlanChoice>;

export const MakePlanShape = {
  name: z.string().min(1).max(40),
  purpose: z.string().min(1).max(300),
  sizes: z.array(PlanSize).min(1).max(60),
  derived: z.array(PlanDerived).max(60),
  parts: z.array(PlanPart).min(1).max(60),
  screws: z.array(PlanScrews).max(30).optional(),
  groups: z.array(PlanGroup).max(8).optional(),
  choices: z.array(PlanChoice).max(20).optional().describe("Where you leave what is usual on purpose, each with its reason. The check then counts it as chosen."),
  joints: z.array(PlanJoint).max(12),
  cycle: z.array(PlanStep).max(40),
  sums: z.array(PlanSum).max(20),
  bends: z.array(PlanBend).max(10),
  chains: z.array(PlanChain).max(4),
  tolerances: z.enum(["ISO 2768-fH", "ISO 2768-mK", "ISO 2768-cL"]),
  notes: z.array(z.string().max(300)).max(12).describe("What you guessed or left out, so the engineer can check it."),
};

/** The plan of a machine. */
export const MakePlan = z.object(MakePlanShape);
export type MakePlan = z.infer<typeof MakePlan>;
/** A plan under way: an idea that was just chosen has sizes, joints and a cycle, and no part yet. */
export const MakePlanSoFar = MakePlan.extend({ name: z.string().max(40), purpose: z.string().max(300), sizes: z.array(PlanSize).max(60), parts: z.array(PlanPart).max(60) });

/** What a step of the plan, or a change to it, holds: only what is new or different. */
export const MakePlanChangeShape: z.ZodRawShape = {
  ...Object.fromEntries(Object.entries(MakePlanShape).map(([key, shape]) => [key, (shape as z.ZodType).optional()])),
  parts: z
    .array(PlanPart.partial().required({ id: true }))
    .max(60)
    .optional()
    .describe("A new part with all it needs: id, name, kind, does, colour, places, and blocks with ports, or stock. For a part that is there already only its id and what is new: `ports` and `features` go in beside the ones it has, and take the place of one with the same name; anything else takes the place of what it had."),
  remove: z.array(z.string()).max(60).optional().describe('What to take away: ids of parts, joints, steps and sums, names of sizes, and "part.port" or "part.feature" for one port or feature.'),
};
/** A change to a plan, as it is kept: it may hold part of a part. */
export type MakePlanChange = Partial<Omit<MakePlan, "parts">> & { parts?: (Partial<PlanPart> & Pick<PlanPart, "id">)[]; remove?: string[] };
