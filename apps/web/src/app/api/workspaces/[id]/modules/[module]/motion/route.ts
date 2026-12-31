import { MotionChange, ProposalId } from "@kinemate/schema";
import { readMotion, unlessNewer } from "@kinemate/workspace";
import { z } from "zod";
import { helperRuns } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute, moduleListRoute } from "@/server/module-ref";

/** The module's motion.json, or null before a proposal was accepted, and when only a newer Kinemate can read it: the lock says so. Everyone sees it. */
export const GET = moduleListRoute((root, moduleId) => unlessNewer(readMotion(root, moduleId), null));

/**
 * Changes the module's motion, for the window that builds, and answers with the saved file: either
 * `accept`, everything a proposal found in place of the motion before, or `changes`, edits to it.
 * `on` is the motion the window made them on (`motionStamp`): one made on an older copy is refused.
 * A run of Kinora's going on there gets the check of the motion as it is now.
 */
export const POST = builderChangeRoute({ on: z.string(), accept: ProposalId.optional(), changes: z.array(MotionChange).min(1).optional() }, async (module, window, { on, accept, changes }) => {
  const saved = await (accept ? helperBuilders().acceptProposal(module, window, accept, on) : helperBuilders().changeMotion(module, window, changes ?? [], on));
  await helperRuns().workChanged(module);
  return saved;
});
