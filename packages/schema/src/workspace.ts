import { z } from "zod";
import { Person } from "./person.ts";

/** <workspace>/workspace.json, written once, when the workspace is made. */
export const WorkspaceFile = z.object({
  format: z.literal(1),
  /** A random id, so a moved folder is still known as the same workspace. A copy has the same one: see `RecentWorkspace`. */
  id: z.uuid(),
  name: z.string().min(1),
  units: z.literal("mm"),
  createdAt: z.iso.datetime(),
  createdBy: Person,
});
export type WorkspaceFile = z.infer<typeof WorkspaceFile>;
