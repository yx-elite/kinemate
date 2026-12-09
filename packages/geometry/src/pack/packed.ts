import { ModelFile } from "@kinemate/schema";
import { z } from "zod";

/** The file in the job folder where the pack program leaves what it made. */
export const PACKED_FILE = "packed.json";

/** What the pack program made: the two files' sizes in bytes, as model.json keeps them, and what they draw. `parts` counts the different paths. */
export const Packed = z.object({
  format: z.literal(1),
  files: ModelFile.shape.files,
  parts: z.int().nonnegative(),
  triangles: z.int().nonnegative(),
  farTriangles: z.int().nonnegative(),
});
export type Packed = z.infer<typeof Packed>;
