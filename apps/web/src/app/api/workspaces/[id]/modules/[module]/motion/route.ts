import { ProposalId } from "@kinemate/schema";
import { readMotion } from "@kinemate/workspace";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute, moduleListRoute } from "@/server/module-ref";

/** The module's motion.json, or null before a proposal was accepted. Everyone sees it. */
export const GET = moduleListRoute(readMotion);

/** Accepts everything proposal `accept` found as the module's motion, for the window that builds. Answers with the saved file. */
export const POST = builderChangeRoute({ accept: ProposalId }, (module, window, { accept }) => helperBuilders().acceptProposal(module, window, accept));
