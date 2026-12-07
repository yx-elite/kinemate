import { z } from "zod";
import { Person } from "./person.ts";

/** <workspace>/modules/<module>/module.json, written once, when the module is made. */
export const ModuleFile = z.object({
  format: z.literal(1),
  /** The folder name, such as "infeed". */
  id: z.string().min(1),
  /** The name as it was typed, such as "Infeed". */
  name: z.string().min(1),
  // "assembly" comes after Milestone 1.
  kind: z.literal("module"),
  createdAt: z.iso.datetime(),
  createdBy: Person,
});
export type ModuleFile = z.infer<typeof ModuleFile>;
