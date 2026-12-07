import { createWorkspace } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";

export const POST = defineRoute({
  input: z.object({ parent: z.string().min(1), name: z.string() }),
  handler: ({ parent, name }) => createWorkspace(parent, name),
});
