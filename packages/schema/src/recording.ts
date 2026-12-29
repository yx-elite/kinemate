import { z } from "zod";
import { Proposal, RunEvent } from "./ai-run.ts";

/** What Kinora said and looked at, in order. Its questions, its costs and its end are not in it. */
const Played = z.array(RunEvent.refine((event) => event.type === "text" || event.type === "tool" || event.type === "tool-end", "A recording holds only what Kinora said and looked at."));

/**
 * One real run of Kinora's that found what moves in a sample machine, kept to be played again with no AI. The run asked
 * one question. Each of its answers has a run of its own from there on, and what that run handed in.
 */
export const Recording = z.object({
  format: z.literal(1),
  /** The STEP file it is about: its paths are those of this file. */
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  /** The model it ran on. */
  model: z.string().min(1),
  before: Played.min(1),
  question: z.string().min(1),
  /** The first is the one Kinora recommends. */
  ways: z.array(z.object({ answer: z.string().min(1), /** How long the real run took. */ seconds: z.number().positive(), after: Played.min(1), proposal: Proposal })).min(1),
});
export type Recording = z.infer<typeof Recording>;
