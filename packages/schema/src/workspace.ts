import { z } from "zod";
import { Person } from "./person.ts";

/** <workspace>/workspace.json, written when the workspace is made and when someone renames it. */
export const WorkspaceFile = z.object({
  format: z.literal(1),
  /** A random id, so a moved folder is still known as the same workspace. A copy has the same one: see `RecentWorkspace`. */
  id: z.uuid(),
  name: z.string().min(1),
  units: z.literal("mm"),
  createdAt: z.iso.datetime(),
  createdBy: Person,
  /** The names its folder had since Kinemate renamed it first, the one it should have now last. A teammate's computer finds the folder by them. */
  folders: z.array(z.string()).optional(),
});
export type WorkspaceFile = z.infer<typeof WorkspaceFile>;
