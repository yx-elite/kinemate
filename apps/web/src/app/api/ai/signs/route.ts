import { loadSettings } from "@kinemate/workspace";
import { helperRuns } from "@/server/ai-runs";
import { defineRoute } from "@/server/define-route";

/** What Kinora does on each module of this computer, for the signs on the tabs and in the sidebar. None of a workspace you took off your list: there is no way to it. */
export const GET = defineRoute({
  handler: async () => {
    const { recentWorkspaces } = await loadSettings();
    return helperRuns()
      .signs()
      .filter(({ workspace }) => recentWorkspaces.some(({ id }) => id === workspace));
  },
});
