import { removeRecent } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";

/** Takes one workspace off the recent list. Its folder is never touched. */
export const DELETE = defineRoute({ handler: (_: undefined, { id }: { id: string }) => removeRecent(id) });
