import { helperRuns } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute, type ModuleParams } from "@/server/module-ref";

/**
 * Brings one version back, for the window that builds, after saving the work as it is now. Answers
 * with both versions. A run of Kinora's going on there gets the check of the motion as it is now.
 */
export const POST = builderChangeRoute({}, async (module, window, _, { version }: ModuleParams & { version: string }) => {
  const result = await helperBuilders().restoreVersion(module, window, version);
  await helperRuns().motionChanged(module);
  return result;
});
