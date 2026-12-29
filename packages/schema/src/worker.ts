import { z } from "zod";
import { madeFrom, Step, TreeNode } from "./cache.ts";

// How the helper and the geometry worker talk. The helper writes request.json into a job folder
// and starts the worker with that folder. The worker answers with one WorkerMessage per line on
// its standard output. See docs/worker.md.

/** What a job on a STEP file reads, and what its result must name. */
const stepJob = { format: z.literal(1), step: z.string().min(1), ...madeFrom };

/** request.json: what one run of the worker must do. Paths are full paths, never command arguments. */
export const WorkerRequest = z.discriminatedUnion("job", [
  /** Answers at once. Tests use it to check the plumbing. */
  z.object({ format: z.literal(1), job: z.literal("hello") }),
  /** Reads the parts tree from the STEP text and writes it to the file `out`, tree.json. */
  z.object({ ...stepJob, job: z.literal("scan"), out: z.string().min(1) }),
  /**
   * Reads the STEP with OpenCascade and writes parts.json and raw.glb into the folder `out`.
   * `reopen` is the fast reopen copy on this computer's disk: opened instead of the STEP when it is
   * there, and saved after reading the STEP when it isn't.
   */
  z.object({
    ...stepJob,
    job: z.literal("process"),
    out: z.string().min(1),
    reopen: z.string().min(1),
    /** For a piece of a big file: its own parts, each with its path in the whole file. Every other part is left out. */
    parts: z.record(z.string(), z.string()).optional(),
  }),
  /**
   * Chooses the pieces of a STEP file too big for this computer's memory, each with a cut-out of at
   * most `most` bytes, writes the cut-outs into the folder `pieces`, and the list of pieces to `out`.
   */
  z.object({ ...stepJob, job: z.literal("cut"), out: z.string().min(1), pieces: z.string().min(1), most: z.int().positive() }),
  /**
   * Packs the raw GLBs `raws` into model.glb and model-far.glb in the folder `out`: one GLB for a
   * whole file, one for each piece. The pack program in Node does this job, not the Python worker.
   */
  z.object({ format: z.literal(1), job: z.literal("pack"), raws: z.array(z.string().min(1)).min(1), out: z.string().min(1) }),
]);
export type WorkerRequest = z.infer<typeof WorkerRequest>;

/**
 * Why a job failed, when the worker knows. A crash has no code: the worker ends without `done`.
 * NO_PARTS: the STEP file lists none. TOO_BIG: even one part alone, `part`, needs more memory than this
 * computer has. DISK_FULL: this computer's disk has no room for the result.
 */
export const WorkerErrorCode = z.enum(["NOT_STEP", "NO_PARTS", "NO_SOLIDS", "READ_FAILED", "TOO_BIG", "DISK_FULL"]);
export type WorkerErrorCode = z.infer<typeof WorkerErrorCode>;

/** Real progress inside a step, such as 412 of 991 shapes. */
export const Count = z.object({ done: z.int().nonnegative(), total: z.int().nonnegative() });
export type Count = z.infer<typeof Count>;

/** One line the worker prints. */
export const WorkerMessage = z.discriminatedUnion("type", [
  /**
   * A new step starts. `reopen`: this "read" opens the fast reopen copy instead of the STEP text,
   * which is quicker, so the helper's estimate uses its own speed.
   */
  z.object({ type: z.literal("step"), step: Step, reopen: z.boolean().optional() }),
  z.object({ type: z.literal("count"), ...Count.shape }),
  /** The job finished. `peakMemory` is the worker's highest memory use, in bytes. */
  z.object({ type: z.literal("done"), peakMemory: z.int().nonnegative() }),
  z.object({ type: z.literal("error"), code: WorkerErrorCode, part: z.string().optional() }),
]);
export type WorkerMessage = z.infer<typeof WorkerMessage>;

/** One piece of a big file: its cut-out, about how big it is, and its parts, each with its path in the whole file. */
export const Piece = z.object({
  /** Names the piece's files on this computer's disk. The same branches, cut the same way, give the same key. */
  key: z.string().regex(/^[0-9a-f]+$/),
  step: z.string().min(1),
  bytes: z.int().nonnegative(),
  parts: z.record(z.string(), z.string()),
});
export type Piece = z.infer<typeof Piece>;

/**
 * What the "cut" job writes: the pieces, in the order they are read, and the whole file's parts
 * tree, as tree.json holds it. The helper joins the pieces' part lists in the order of that tree,
 * so piece by piece never waits for the scan.
 */
export const PiecesFile = z.object({ format: z.literal(1), ...madeFrom, pieces: z.array(Piece).min(1), nodes: z.array(TreeNode) });
export type PiecesFile = z.infer<typeof PiecesFile>;
