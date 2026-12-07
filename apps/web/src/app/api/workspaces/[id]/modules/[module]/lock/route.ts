import { LockAction } from "@kinemate/schema";
import { findWorkspacePath } from "@kinemate/workspace";
import { z } from "zod";
import { helperBuilders, type ModuleRef } from "@/server/builders";
import { defineRoute } from "@/server/define-route";

type Params = { id: string; module: string };

/** Each browser window sends its own id, so only one window builds. */
const WindowId = z.uuid();

/** How the module's lock looks to one window. Screens ask every few seconds. */
export const GET = defineRoute({
  input: z.object({ window: WindowId }),
  handler: async ({ window }, params: Params) => helperBuilders().state(await moduleOf(params), window),
});

/** Starts building, stops building or takes over, for one window. Answers with the new state. */
export const POST = defineRoute({
  input: z.object({ window: WindowId, action: LockAction }),
  handler: async ({ window, action }, params: Params) => helperBuilders().act(await moduleOf(params), window, action),
});

async function moduleOf({ id, module }: Params): Promise<ModuleRef> {
  // Module ids never hold "%", so decoding twice does no harm.
  return { root: await findWorkspacePath(id), moduleId: decodeURIComponent(module) };
}
