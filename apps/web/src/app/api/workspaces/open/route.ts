import { openWorkspace } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";

export const POST = defineRoute({
  input: z.object({ path: z.string().min(1) }),
  handler: ({ path }) => openWorkspace(path),
});
