import { stat } from "node:fs/promises";

/** True when `file` exists and is a file, not a folder. */
export async function isFile(file: string): Promise<boolean> {
  return (await stat(file).catch(() => null))?.isFile() ?? false;
}
