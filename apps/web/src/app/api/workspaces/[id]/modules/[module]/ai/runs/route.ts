import { z } from "zod";
import { helperRuns } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute } from "@/server/module-ref";

/** Starts finding what moves in the module, with the engineer's hint, for the window that builds. One run at a time on this computer. */
export const POST = builderChangeRoute({ hint: z.string().max(2000) }, (module, window, { hint }) =>
  helperBuilders().asBuilder(module, window, (held) => helperRuns().start(held, hint)),
);
