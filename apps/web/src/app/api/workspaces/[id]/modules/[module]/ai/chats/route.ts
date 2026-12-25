import { helperRuns } from "@/server/ai-runs";
import { defineRoute } from "@/server/define-route";
import type { ModuleParams } from "@/server/module-ref";

/** The module's past chats on this computer, newest first. Chats stay on the computer that ran them. */
export const GET = defineRoute({ handler: (_, { id, module }: ModuleParams) => helperRuns().chats(id, module) });
