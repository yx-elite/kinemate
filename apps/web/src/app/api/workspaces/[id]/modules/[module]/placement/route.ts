import { PlacementFile } from "@kinemate/schema";
import { z } from "zod";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute } from "@/server/module-ref";

/** Saves how the module's machine stands, for the window that builds: the whole placement.json, as the builder's screen made it. `on` as for the look. */
export const POST = builderChangeRoute({ on: z.string().optional(), placement: PlacementFile }, (module, window, { on, placement }) => helperBuilders().savePlacement(module, window, placement, on));
