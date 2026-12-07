import { addModule, findWorkspacePath } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";

export const POST = defineRoute({
  input: z.object({ name: z.string() }),
  handler: async ({ name }, { id }: { id: string }) => addModule(await findWorkspacePath(id), name),
});
