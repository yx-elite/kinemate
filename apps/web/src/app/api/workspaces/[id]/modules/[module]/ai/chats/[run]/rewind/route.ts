import { z } from "zod";
import { helperRuns } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { builderChangeRoute, type ModuleParams, moduleOf } from "@/server/module-ref";

type Params = ModuleParams & { run: string };

/** What a rewind to the message of turn `?turn=` would do: whether anything goes back, and how much of it was changed by hand. Writes nothing. */
export const GET = defineRoute({
  input: z.object({ turn: z.coerce.number().int().min(0) }),
  handler: async ({ turn }, params: Params) => helperRuns().rewindLook(await moduleOf(params), params.id, params.run, turn),
});

/**
 * Rewinds the machine to just before the message of turn `turn`, and the chat with it unless `keepsChat`, for the window
 * that builds. Or takes the chat's newest rewind, `undo`, back. The work as it is now is kept first.
 */
export const POST = builderChangeRoute({ how: z.union([z.object({ turn: z.number().int().min(0), keepsChat: z.boolean() }), z.object({ undo: z.string().min(1).max(100) })]) }, (module, window, { how }, params: Params) =>
  helperBuilders().asBuilder(module, window, (held) => helperRuns().rewind(held, params.id, params.run, how)),
);
