import { helperRuns } from "@/server/ai-runs";
import { defineRoute } from "@/server/define-route";
import type { ModuleParams } from "@/server/module-ref";

/** You look at the module now, so the sign that Kinora is done or stopped there goes, in every window. */
export const POST = defineRoute({ handler: async (_, { id, module }: ModuleParams) => helperRuns().looked({ workspace: id, module }) });
