import { z } from "zod";
import { Step } from "./cache.ts";
import { Sha256 } from "./revision.ts";

// How the helper and the geometry worker talk. The helper writes request.json into a job folder
// and starts the worker with that folder. The worker answers with one WorkerMessage per line on
// its standard output. See docs/worker.md.

/** request.json: what one run of the worker must do. Paths are full paths, never command arguments. */
export const WorkerRequest = z.discriminatedUnion("job", [
  /** Answers at once. Tests use it to check the plumbing. */
  z.object({ format: z.literal(1), job: z.literal("hello") }),
  /** Reads the parts tree from the STEP text and writes it to `out` as tree.json. */
  z.object({
    format: z.literal(1),
    job: z.literal("scan"),
    step: z.string().min(1),
    out: z.string().min(1),
    sha256: Sha256,
    recipe: z.int().positive(),
  }),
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
  /** A new step starts. `estimateSeconds` is set for steps that can't count, such as a long read. */
  z.object({ type: z.literal("step"), step: Step, estimateSeconds: z.number().nonnegative().optional() }),
  z.object({ type: z.literal("count"), ...Count.shape }),
  /** The job finished. `peakMemory` is the worker's highest memory use, in bytes. */
  z.object({ type: z.literal("done"), peakMemory: z.int().nonnegative() }),
  z.object({ type: z.literal("error"), code: WorkerErrorCode, message: z.string() }),
]);
export type WorkerMessage = z.infer<typeof WorkerMessage>;
