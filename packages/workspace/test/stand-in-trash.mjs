import { cp, mkdir, readFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";

/**
 * Stand-in trash program for tests (`KINEMATE_TRASH`). Moves folders into `KINEMATE_TRASH_DIR`.
 * Fail modes via `KINEMATE_TRASH_FAIL` or `KINEMATE_TRASH_FAIL_FILE`:
 * "unavailable" (exit 2), "busy" (exit 4), "still-there" (exit 0 without moving),
 * "gone-bad-exit" (moves folder then exits 1), "stderr-trap" (prints "in use" and exits 2).
 */
async function main() {
  const target = process.argv[2];
  if (!target) process.exit(2);
  const mode = await failMode();
  if (mode === "unavailable") process.exit(2);
  if (mode === "stderr-trap") {
    process.stderr.write("Press in use.kinemate: permission denied\n");
    process.exit(2);
  }
  if (mode === "busy") process.exit(4);
  if (mode === "still-there") process.exit(0);

  const trashDir = process.env.KINEMATE_TRASH_DIR;
  if (!trashDir) process.exit(2);
  await mkdir(trashDir, { recursive: true });
  const name = path.basename(target);
  let destination = path.join(trashDir, name);
  if (await exists(destination)) {
    destination = path.join(trashDir, `${name}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`);
  }
  try {
    await rename(target, destination);
  } catch (error) {
    if (error && error.code === "EXDEV") {
      await cp(target, destination, { recursive: true });
      await rm(target, { recursive: true, force: true });
    } else {
      throw error;
    }
  }
  if (mode === "gone-bad-exit") process.exit(1);
}

async function failMode() {
  if (process.env.KINEMATE_TRASH_FAIL) return process.env.KINEMATE_TRASH_FAIL.trim();
  const file = process.env.KINEMATE_TRASH_FAIL_FILE;
  if (!file) return "";
  try {
    return (await readFile(file, "utf8")).trim();
  } catch {
    return "";
  }
}

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
