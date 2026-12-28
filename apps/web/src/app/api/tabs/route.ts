import { listTabWorkspaces } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";

/** Lightweight workspace and module names for only the workspaces open in desktop tabs. */
export const GET = defineRoute({
  input: z.object({ ids: z.string().optional() }),
  handler: async ({ ids }) => ({ workspaces: await listTabWorkspaces(ids ? ids.split(",").filter(Boolean) : []) }),
});
