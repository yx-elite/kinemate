import { createWorkspace, listRecentBuilders } from "@kinemate/workspace";
import { z } from "zod";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";

/** Who builds what in each recent workspace, for the home cards. Home asks every few seconds. */
export const GET = defineRoute({
  handler: () => listRecentBuilders(helperBuilders().check),
});

export const POST = defineRoute({
  input: z.object({ parent: z.string().min(1), name: z.string() }),
  handler: ({ parent, name }) => createWorkspace(parent, name),
});
