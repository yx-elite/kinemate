import { listHistory } from "@kinemate/workspace";
import { moduleListRoute } from "@/server/module-ref";

/** What happened to the module, newest first: who built, stopped, took over, saved, restored and deleted versions. Anyone can look. */
export const GET = moduleListRoute((root, moduleId) => listHistory(root, moduleId));
