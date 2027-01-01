import { CycleId, CyclesChange, MotionChange } from "@kinemate/schema";
import { readCycles, readVersion, unlessNewer } from "@kinemate/workspace";
import { z } from "zod";
import { AiRunBusyError, helperRuns } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { builderChangeRoute, moduleOf, type ModuleParams } from "@/server/module-ref";

/** The module's whole motion.json, with every cycle, or that of a saved version (`version`). Null before there is a motion, and while only a newer Kinemate can read it. Anyone can look. */
export const GET = defineRoute({
  input: z.object({ version: z.string().optional() }),
  handler: async ({ version }, params: ModuleParams) => {
    const { root, moduleId } = await moduleOf(params);
    return version === undefined ? unlessNewer(readCycles(root, moduleId), null) : (await readVersion(root, moduleId, version)).machine.motion;
  },
});

const Edits = z.array(z.object({ cycle: CycleId, on: z.string(), changes: z.array(MotionChange).min(1) }));

/** Adds, removes, names and orders the module's cycles, for the window that builds, and makes the changes of single ones (`cycles`) that came with it, as an undo does. All in one write. Answers with the whole motion.json as it is then. Refuses to remove the one Kinora works on now. */
export const POST = builderChangeRoute({ changes: z.array(CyclesChange), cycles: Edits.optional() }, async (module, window, { changes, cycles }) => {
  const working = helperRuns().cycleWorkedOn(module);
  if (changes.some((change) => change.change === "remove" && change.id === working)) throw new AiRunBusyError(helperRuns().running(module)!);
  const saved = await helperBuilders().changeCycleList(module, window, changes, cycles);
  await helperRuns().workChanged(module);
  return saved;
});
