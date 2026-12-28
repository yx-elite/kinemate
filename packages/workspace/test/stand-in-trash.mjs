import { cp, mkdir, readFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";

/**
 * Stand-in trash program for unit and browser tests, pointed to by `KINEMATE_TRASH`.
 * Moves a folder into `KINEMATE_TRASH_DIR` under its own name, never into the real system Trash.
 * Set `KINEMATE_TRASH_FAIL` (or write to `KINEMATE_TRASH_FAIL_FILE`) to simulate failures:
 * "unavailable" (exit 2), "not-allowed" (exit 3), "busy" (exit 4), or "still-there" (exit 0 without moving).
 */
async function main() {
  const target = process.argv[2];
  if (!target) {
    process.stderr.write("TRASH_UNAVAILABLE: missing path\n");
    process.exit(2);
  }
  const mode = await failMode();
  if (mode === "unavailable") {
    process.stderr.write("TRASH_UNAVAILABLE: simulated\n");
    process.exit(2);
  }
  if (mode === "not-allowed") {
    process.stderr.write("TRASH_NOT_ALLOWED: simulated\n");
    process.exit(3);
  }
  if (mode === "busy") {
    process.stderr.write("TRASH_BUSY: simulated\n");
    process.exit(4);
  }
  if (mode === "still-there") {
    process.exit(0);
  }
  const trashDir = process.env.KINEMATE_TRASH_DIR;
  if (!trashDir) {
    process.stderr.write("TRASH_UNAVAILABLE: KINEMATE_TRASH_DIR not set\n");
    process.exit(2);
  }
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
