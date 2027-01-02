import { KinemateError } from "@kinemate/workspace";
import { say } from "@kinemate/words";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";
import { makeOf } from "@/server/make";
import { type ModuleParams, moduleOf } from "@/server/module-ref";

/** The finished shape of one part, for the 3D view. `mark` names the shape, so a browser can keep it. */
export const GET = defineRoute({
  input: z.object({ part: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/), mark: z.string() }),
  handler: async ({ part }, params: ModuleParams) => {
    const session = await makeOf(await moduleOf(params, { cached: true }));
    const mesh = await session.read("mesh", part);
    if (!mesh) throw new KinemateError("NOT_FOUND", say("errors.noPage"));
    return new Response(mesh, { headers: { "Content-Type": "application/json", "Cache-Control": "private, max-age=31536000, immutable" } });
  },
});
