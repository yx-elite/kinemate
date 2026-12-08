import { z } from "zod";

/** The file in the job folder where the pack program leaves what it made. */
export const PACKED_FILE = "packed.json";

/**
 * What the pack program made: the two files' sizes in bytes, and what they draw. `parts` counts
 * the different paths; `drawings` is how many draw calls the browser makes.
 */
export const Packed = z.object({
  format: z.literal(1),
  files: z.object({ model: z.int().nonnegative(), far: z.int().nonnegative() }),
  parts: z.int().nonnegative(),
  drawings: z.int().nonnegative(),
  triangles: z.int().nonnegative(),
  farTriangles: z.int().nonnegative(),
});
export type Packed = z.infer<typeof Packed>;
