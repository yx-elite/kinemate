import { PlacementFile } from "@kinemate/schema";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute } from "@/server/module-ref";

/** Saves how the module's machine stands, for the window that builds: the whole placement.json, as the builder's screen made it. */
export const POST = builderChangeRoute({ placement: PlacementFile }, (module, window, { placement }) => helperBuilders().savePlacement(module, window, placement));
