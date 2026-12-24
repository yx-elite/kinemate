import { findWorkspacePath } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";
import { showInFolder } from "@/server/show-in-folder";

/** Shows the workspace's folder in Finder or Explorer, on the computer the helper runs on. */
export const POST = defineRoute({ input: z.object({}), handler: async (_, { id }: { id: string }) => showInFolder(await findWorkspacePath(id)) });
