import { helperBuilders } from "@/server/builders";
import { builderDeleteRoute } from "@/server/module-ref";

/** Deletes one version, for the window that builds. Its number is never used again. */
export const DELETE = builderDeleteRoute<{ id: string; module: string; version: string }>((module, window, { version }) =>
  helperBuilders().deleteVersion(module, window, decodeURIComponent(version)),
);
