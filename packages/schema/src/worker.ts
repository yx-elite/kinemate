import { z } from "zod";
import { madeFrom, Step } from "./cache.ts";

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
  z.object({ ...stepJob, job: z.literal("process"), out: z.string().min(1), reopen: z.string().min(1) }),
  /** Packs the raw GLB `raw` into model.glb and model-far.glb in the folder `out`. The pack program in Node does this job, not the Python worker. */
  z.object({ format: z.literal(1), job: z.literal("pack"), raw: z.string().min(1), out: z.string().min(1) }),
]);
export type WorkerRequest = z.infer<typeof WorkerRequest>;

/** Why a job failed, when the worker knows. A crash has no code: the worker ends without `done`. */
export const WorkerErrorCode = z.enum(["NOT_STEP", "NO_SOLIDS", "READ_FAILED"]);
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
  z.object({ type: z.literal("error"), code: WorkerErrorCode, message: z.string() }),
]);
export type WorkerMessage = z.infer<typeof WorkerMessage>;
