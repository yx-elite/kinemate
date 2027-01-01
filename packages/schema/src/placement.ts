import { z } from "zod";

/** Which axis of a module's own drawing points up. Every workspace has Z up, so a "y" module is turned once, at its root. */
export const Up = z.enum(["y", "z"]);
export type Up = z.infer<typeof Up>;

/** A direction along one axis of a module's own drawing, such as "-y". */
export const Side = z.enum(["+x", "-x", "+y", "-y", "+z", "-z"]);
export type Side = z.infer<typeof Side>;

/**
 * The four sides of a machine that stands with `up` up: the directions of its drawing that lie
 * along the floor. Each list goes once around, counter-clockwise seen from above, and starts at
 * the front a module has when nobody chose one. That front faces the workspace's -Y, where the
 * camera starts: -Y with Z up, and +Z with Y up, because standing a Y-up drawing upright turns its
 * +Z to the workspace's -Y.
 */
export const SIDES: Record<Up, readonly [Side, Side, Side, Side]> = { z: ["-y", "+x", "+y", "-x"], y: ["+z", "+x", "-z", "-x"] };

/** The floor's height: mm along the up axis, in the module's own drawing. */
const Height = z.number().finite();

/** Whether `front` lies along the floor of a machine that stands with `up` up. */
const liesFlat = ({ up, front }: { up?: Up; front?: Side }) => front === undefined || (up !== undefined && SIDES[up].includes(front));
const NOT_FLAT = { message: "The front must lie along the floor, across the up axis.", path: ["front"] };

/**
 * <workspace>/modules/<module>/placement.json: how the module's machine stands in the world, as
 * its builder chose it. Written only by its builder. What is absent is worked out (see `placedBy`),
 * so a module without the file stands fine. `front` is the side of the drawing that faces the
 * front, and `floor` is the height of the floor it stands on, such as the bottom of a foot. Both
 * were set along one up axis and mean nothing along another, so they are kept only with the `up`
 * they were set with.
 */
export const PlacementFile = z
  .object({
    format: z.literal(1),
    up: Up.optional(),
    front: Side.optional(),
    floor: Height.optional(),
  })
  .refine((file) => file.up !== undefined || (file.front === undefined && file.floor === undefined), { message: "A front or a floor is kept only with the up axis it was set with." })
  .refine(liesFlat, NOT_FLAT);
export type PlacementFile = z.infer<typeof PlacementFile>;

/** What a builder can choose about the placement: placement.json without its format. */
export type PlacementChoice = Omit<PlacementFile, "format">;

/** Where a module's machine stands, every part filled in. `floor` is absent for the model's lowest point. */
export const Placement = z
  .object({ up: Up, front: Side, floor: Height.optional() })
  .refine(liesFlat, NOT_FLAT);
export type Placement = z.infer<typeof Placement>;

/** Where the machine stands: the builder's choices, then the up axis `guess` and that axis's own front. */
export function placedBy({ up, front, floor }: PlacementChoice, guess: Up): Placement {
  const stood = up ?? guess;
  return { up: stood, front: front ?? SIDES[stood][0], ...(floor !== undefined && { floor }) };
}

/** One change to the placement: a new up axis, a new front, or a new floor height (undefined for the lowest point). */
export type PlacementChange = { up: Up } | { front: Side } | { floor: number | undefined };

/**
 * What the builder chose after `change`, from `chosen`, with `guess` as the up axis nobody chose.
 * A new up axis drops the front and the floor: both were set along the old one. A front or a floor
 * keeps the up axis it was set with, so that axis is chosen with it.
 */
export function placedAfter(chosen: PlacementChoice, guess: Up, change: PlacementChange): PlacementChoice {
  const up = chosen.up ?? guess;
  if ("up" in change) return change.up === up ? chosen : { up: change.up };
  const { floor, ...rest } = { ...chosen, up, ...change };
  return floor === undefined ? rest : { ...rest, floor };
}

/** Design programs that draw with Y up unless told otherwise. The others draw with Z up. */
const Y_UP_PROGRAMS = /inventor|solidworks|creo|pro\/?engineer/i;

/**
 * The up axis a STEP file most likely has. The file itself never says, so this goes by the design
 * program named in its header, and by Z, the workspace's own up, when it names none.
 */
export function guessUp(program: string | undefined): Up {
  return program && Y_UP_PROGRAMS.test(program) ? "y" : "z";
}

/**
 * look.json as it was before placement.json: it held the builder's up axis. Read only for a module
 * without placement.json, so that choice is kept. Kinemate never writes it.
 */
export const OldLookFile = z.discriminatedUnion("format", [z.object({ format: z.literal(1), up: Up.optional() }), z.object({ format: z.literal(2), up: Up.optional() })]);
