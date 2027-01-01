import { CycleId, MotionChange, ProposalId } from "@kinemate/schema";
import { readMotion, unlessNewer } from "@kinemate/workspace";
import { z } from "zod";
import { helperRuns } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute, cycleRoute } from "@/server/module-ref";

/** The motion of one cycle (`cycle`), or of the main one, or null before a proposal was accepted, and when only a newer Kinemate can read it: the lock says so. Everyone sees it. */
export const GET = cycleRoute((root, moduleId, cycle) => unlessNewer(readMotion(root, moduleId, cycle), null));

/**
 * Changes one cycle of the module (`cycle`, or the main one), for the window that builds, and answers with its motion as it was saved: either
 * `accept`, everything a proposal found in place of the motion before, or `changes`, edits to it.
 * `on` is the motion the window made them on (`motionStamp`): one made on an older copy is refused.
 * A run of Kinora's going on there gets the check of the motion as it is now.
 */
export const POST = builderChangeRoute({ on: z.string(), cycle: CycleId.optional(), accept: ProposalId.optional(), changes: z.array(MotionChange).min(1).optional() }, async (module, window, { on, cycle, accept, changes }) => {
  const saved = await (accept ? helperBuilders().acceptProposal(module, window, accept, { madeOn: on, cycle }) : helperBuilders().changeMotion(module, window, changes ?? [], { madeOn: on, cycle }));
  await helperRuns().workChanged(module);
  return saved;
});
