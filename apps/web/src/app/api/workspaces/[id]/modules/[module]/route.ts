import { helperBuilders } from "@/server/builders";
import { builderDeleteRoute } from "@/server/module-ref";

/** Deletes the whole module for everyone, for the window that builds it. */
export const DELETE = builderDeleteRoute((module, window) => helperBuilders().deleteModule(module, window));
