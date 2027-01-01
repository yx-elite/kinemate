import { z } from "zod";
import { Person } from "./person.ts";
import { Sha256 } from "./revision.ts";

// The files Kinemate makes from a STEP file, in <module>/cache/revNN/rN/. Each can always be made
// again from the STEP, so the whole cache folder is safe to delete. The worker writes some of them
// in Python, which checks them against JSON Schema copies of these shapes (see `pnpm --filter
// @kinemate/schema json`).

/**
 * How Kinemate makes its cache files. A newer Kinemate that makes them differently raises it, and
 * writes into a new rN folder beside the old one, so two versions on one team never mix files.
 * 2: the 3D model leaves out loose lines and points, such as sketch curves, and a "/" inside a
 * part's name no longer splits its path.
 * 3: each shape says whether it is a fastener.
 * 4: a name written with old raw letters (CP1252) gets the same path in the scan and the full
 * read, so a part in a big file read piece by piece is no longer lost.
 * 5: a top part or assembly with no name is called "Unnamed", so its path is never empty,
 * a ball screw, a lead screw or a screw conveyor is no fastener, and a part in a big file read
 * piece by piece is never listed twice.
 *
 * Raising it takes every machine made before off the screen until someone builds it again, and for good
 * when its STEP file is gone, so raise it only when the old files are wrong to show. A new fastener rule
 * is no such change: a part list made before keeps what the old rule said, and both can be compared.
 */
export const CACHE_RECIPE = 5;

/** A point or a direction, as X, Y and Z. */
export const Vector = z.tuple([z.number(), z.number(), z.number()]);
/** The smallest and the largest corner, in mm. */
export const Box = z.tuple([Vector, Vector]);

/** Every cache file names the STEP it came from and the recipe that made it. A file that doesn't match its revision is ignored. */
export const madeFrom = { sha256: Sha256, recipe: z.int().positive() };

/** One sub-assembly or part placed in the tree. */
export const TreeNode = z.object({
  /** The id, unique in the file: the names from the top down, such as "Line/Conveyor:1/Leg 870:3". A repeated path gets " #2". */
  path: z.string().min(1),
  /** As the STEP writes it. A top part or assembly with no name is "Unnamed". */
  name: z.string(),
  /** The parent's path. Null for a top assembly. */
  parent: z.string().nullable(),
  /** Copies of one part or sub-assembly share this, so the tree can say "×4". */
  design: z.string().min(1),
  kind: z.enum(["assembly", "part"]),
});
export type TreeNode = z.infer<typeof TreeNode>;

/** cache/revNN/rN/tree.json: the parts tree, from a quick read of the STEP text. */
export const TreeFile = z.object({
  format: z.literal(1),
  ...madeFrom,
  scannedAt: z.iso.datetime({ offset: true }),
  /** In file order. A parent always comes before its children. */
  nodes: z.array(TreeNode),
});
export type TreeFile = z.infer<typeof TreeFile>;

/** A screw, bolt, nut or washer: "sure" by its name, "maybe" by its shape alone. */
export const FastenerFound = z.enum(["sure", "maybe"]);
export type FastenerFound = z.infer<typeof FastenerFound>;

/** One different part shape, measured once however many copies are placed. In mm. */
export const Shape = z.object({
  name: z.string(),
  /** mm³ */
  volume: z.number(),
  /** mm² */
  area: z.number(),
  /** How the volume spreads around its three main axes, smallest first. The same wherever the part sits. */
  moments: Vector,
  /** In the part's own coordinates. */
  box: Box,
  triangles: z.int().nonnegative(),
  /** 0 to 1. The colour that covers the most of a part whose solids or faces have their own, which stay in the 3D file. None when more of it has no colour. */
  colour: Vector.nullable(),
  /** Whether it is a fastener. The 3D view hides the sure ones at first. */
  fastener: FastenerFound.nullable(),
});
export type Shape = z.infer<typeof Shape>;

/** One placed copy of a part that has a solid shape. */
export const Part = z.object({
  /** The same path as in tree.json. */
  path: z.string().min(1),
  /** A key of `shapes`. */
  shape: z.string().min(1),
  /** Where this copy sits: 16 numbers, column by column, in mm. */
  transform: z.array(z.number()).length(16),
  /** In the machine's coordinates. */
  box: Box,
  /** The centre of volume, in the machine's coordinates. */
  center: Vector,
});
export type Part = z.infer<typeof Part>;

/** cache/revNN/rN/parts.json: facts about every placed part, from the full read. */
export const PartsFile = z.object({
  format: z.literal(1),
  ...madeFrom,
  units: z.literal("mm"),
  shapes: z.record(z.string(), Shape),
  parts: z.array(Part),
  /** Parts left out: surfaces or sketches with no volume, or no shape at all. */
  skipped: z.array(z.object({ path: z.string(), why: z.enum(["no-volume", "no-shape"]) })),
});
export type PartsFile = z.infer<typeof PartsFile>;

/** Something worth knowing that didn't stop processing, such as parts with no solid shape. */
export const Warning = z.object({ code: z.string().min(1), message: z.string(), paths: z.array(z.string()) });
export type Warning = z.infer<typeof Warning>;

/**
 * How near a shape in model-far.glb stays to the one in model.glb: within this many metres, and within this share of
 * the shape's own size, so a tiny part never vanishes from far away.
 */
export const FAR_SHAPE = { metres: 0.003, share: 0.1 };

/** cache/revNN/rN/model/model.json: written last into the model folder, so the 3D files beside it are whole. */
export const ModelFile = z.object({
  format: z.literal(1),
  ...madeFrom,
  madeAt: z.iso.datetime({ offset: true }),
  madeBy: Person,
  /** "pieces" when the file was too big for this computer and was read one sub-assembly at a time. */
  mode: z.enum(["whole", "pieces"]),
  /** Bytes of model.glb and model-far.glb. */
  files: z.object({ model: z.int().nonnegative(), far: z.int().nonnegative() }),
  counts: z.object({
    parts: z.int().nonnegative(),
    shapes: z.int().nonnegative(),
    triangles: z.int().nonnegative(),
    farTriangles: z.int().nonnegative(),
  }),
  /** Seconds per step, for the speed checks. */
  seconds: z.record(z.string(), z.number().nonnegative()),
  /** The worker's highest memory use, in bytes, measured the honest way for each system. */
  peakMemory: z.int().nonnegative(),
  warnings: z.array(Warning),
});
export type ModelFile = z.infer<typeof ModelFile>;

/**
 * The steps of the jobs, in order. Each shows as one line on the processing card. "read" and
 * "shapes" are two long OpenCascade calls that can't count, so the screen shows an estimate for them.
 * "cut" cuts a file too big for this computer into pieces, which are then read one at a time.
 */
export const Step = z.enum(["scan", "cut", "read", "shapes", "triangles", "parts", "model", "far"]);
export type Step = z.infer<typeof Step>;

/** What a job makes. "scan" makes the parts tree, and "process" the part list from the full read. */
export const JobKind = z.enum(["scan", "process"]);
export type JobKind = z.infer<typeof JobKind>;

/** cache/revNN/rN/.job-<id>/job.json: a job that runs, so teammates on other computers see it. */
export const JobFile = z.object({
  format: z.literal(1),
  person: Person,
  kind: JobKind,
  startedAt: z.iso.datetime({ offset: true }),
  /** Null until the worker says which step runs. */
  step: Step.nullable(),
  /** Goes up every 5 s while the job lives. Teammates compare only this number, never clocks. */
  beat: z.int().nonnegative(),
});
export type JobFile = z.infer<typeof JobFile>;
