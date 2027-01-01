import { CyclesChange, cyclesOf } from "@kinemate/schema";
import { readCycles, readVersion, unlessNewer } from "@kinemate/workspace";
import { z } from "zod";
import { AiRunBusyError, helperRuns } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { builderChangeRoute, moduleOf, type ModuleParams } from "@/server/module-ref";

/** The module's cycles, the main one first, or those a saved version kept (`version`). None before there is a motion, and while only a newer Kinemate can read it. Anyone can look. */
export const GET = defineRoute({
  input: z.object({ version: z.string().optional() }),
  handler: async ({ version }, params: ModuleParams) => {
    const { root, moduleId } = await moduleOf(params);
    return cyclesOf(version === undefined ? await unlessNewer(readCycles(root, moduleId), null) : (await readVersion(root, moduleId, version)).machine.motion);
  },
});

/** Adds, removes, names and orders the module's cycles, for the window that builds, and answers with the list as it is then. Refuses to remove the one Kinora works on now. */
export const POST = builderChangeRoute({ changes: z.array(CyclesChange).min(1) }, async (module, window, { changes }) => {
  const working = helperRuns().cycleWorkedOn(module);
  if (changes.some((change) => change.change === "remove" && change.id === working)) throw new AiRunBusyError(helperRuns().running(module)!);
  const cycles = await helperBuilders().changeCycleList(module, window, changes);
  await helperRuns().workChanged(module);
  return cycles;
});
