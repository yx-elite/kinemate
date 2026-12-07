import { listFolders } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";

/** The folders inside `path`, for the folder browser. Without `path`, the default folder. */
export const GET = defineRoute({
  input: z.object({ path: z.string().optional() }),
  handler: ({ path }) => listFolders(path),
});
