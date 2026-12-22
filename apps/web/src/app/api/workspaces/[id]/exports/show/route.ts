import { exportPath, findWorkspacePath } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";
import { showInFolder } from "@/server/show-in-folder";

/** Shows a file of the workspace's exports folder in Finder or Explorer, on the computer the helper runs on. */
export const POST = defineRoute({ input: z.object({ file: z.string().min(1) }), handler: async ({ file }, { id }: { id: string }) => showInFolder(await exportPath(await findWorkspacePath(id), file)) });
