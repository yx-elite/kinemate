import { listProposals } from "@kinemate/workspace";
import { moduleListRoute } from "@/server/module-ref";

/** What AI runs handed in for the module, newest first. Everyone sees them. */
export const GET = moduleListRoute(listProposals);
