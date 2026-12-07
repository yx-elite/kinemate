import { stat } from "node:fs/promises";

/** True when something exists at `target`. Any error, such as a missing folder, counts as no. */
export async function exists(target: string): Promise<boolean> {
  return stat(target).then(
    () => true,
    () => false,
  );
}
