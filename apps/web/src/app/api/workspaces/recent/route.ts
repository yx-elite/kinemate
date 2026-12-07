import { clearRecent } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";

/** Empties the recent list. No folder is touched. */
export const DELETE = defineRoute({ handler: clearRecent });
