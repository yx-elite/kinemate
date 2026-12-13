import { MotionChange, ProposalId } from "@kinemate/schema";
import { readMotion } from "@kinemate/workspace";
import { z } from "zod";
import { helperRuns } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute, moduleListRoute } from "@/server/module-ref";

/** The module's motion.json, or null before a proposal was accepted. Everyone sees it. */
export const GET = moduleListRoute(readMotion);

/**
 * Changes the module's motion, for the window that builds, and answers with the saved file: either
 * `accept`, everything a proposal found in place of the motion before, or `changes`, edits to it.
 * A run of Kinora's going on there gets the check of the motion as it is now.
 */
export const POST = builderChangeRoute({ accept: ProposalId.optional(), changes: z.array(MotionChange).min(1).optional() }, async (module, window, { accept, changes }) => {
  const saved = await (accept ? helperBuilders().acceptProposal(module, window, accept) : helperBuilders().changeMotion(module, window, changes ?? []));
  await helperRuns().motionChanged(module);
  return saved;
});
