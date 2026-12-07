import { listSearchWorkspaces } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";

export const GET = defineRoute({
  handler: async () => ({ workspaces: await listSearchWorkspaces() }),
});
