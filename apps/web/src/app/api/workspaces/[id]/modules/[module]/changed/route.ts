import type { ModuleChanged } from "@kinemate/schema";
import { moduleChangedAt } from "@kinemate/workspace";
import { moduleListRoute } from "@/server/module-ref";

/** When anything a teammate sees of the module last changed. Screens ask every few seconds while someone else builds. Anyone can look. */
export const GET = moduleListRoute(async (root, moduleId): Promise<ModuleChanged> => ({ changedAt: await moduleChangedAt(root, moduleId) }), { cached: true });
