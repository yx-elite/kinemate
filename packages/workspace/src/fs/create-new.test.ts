import { mkdir, readdir, readFile } from "node:fs/promises";
import { beforeEach, expect, it, vi } from "vitest";

/**
 * A full disk for the file `disk.full`: like a real one, it makes the file and keeps what fits of the
 * text, then says there is no space left. `meanwhile` runs just before it says so.
 */
const disk = vi.hoisted(() => ({ full: "", fits: 0, meanwhile: async () => {} }));
vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof import("node:fs/promises")>();
  const cut = (write: (text: string) => Promise<void>) => async (text: string) => {
    await write(text.slice(0, disk.fits));
    await disk.meanwhile();
    throw Object.assign(new Error("ENOSPC: no space left on device, write"), { code: "ENOSPC" });
  };
  return {
    ...real,
    writeFile: async (file: string, text: string, options: object) => (file === disk.full ? cut((part) => real.writeFile(file, part, options))(text) : real.writeFile(file, text, options)),
    open: async (...args: Parameters<typeof real.open>) => {
      const handle = await real.open(...args);
      if (args[0] === disk.full && args[1] === "wx") handle.writeFile = cut(handle.writeFile.bind(handle)) as typeof handle.writeFile;
      return handle;
    },
  };
});

const { takeLock, takeOver } = await import("../lock/take-lock.ts");
const { assertStillMine } = await import("../lock/lock.ts");
const { modulePaths } = await import("../paths.ts");
const { tempFolder } = await import("../test-helpers.ts");

let root: string;
beforeEach(async () => {
  root = await tempFolder("full-disk");
  await mkdir(modulePaths(root, "infeed").root, { recursive: true });
  Object.assign(disk, { full: "", fits: 0, meanwhile: async () => {} });
});

it.each([
  ["nothing", 0],
  ["a part of the text", 20],
])("leaves the module free when Start building fails on a full disk that takes %s", async (_, fits) => {
  Object.assign(disk, { full: modulePaths(root, "infeed").lock, fits });
  await expect(takeLock(root, "infeed")).rejects.toThrow("ENOSPC");
  expect(await readdir(modulePaths(root, "infeed").root)).toEqual(["lock-beats"]);

  // There is room again.
  disk.full = "";
  const held = await takeLock(root, "infeed");
  await expect(assertStillMine(held)).resolves.toBeUndefined();
});

// Windows never lets a file be replaced while its maker has it open.
it.skipIf(process.platform === "win32")("never deletes the lock of someone who took over while the write stalled on the full disk", async () => {
  const { lock } = modulePaths(root, "infeed");
  let theirs = "";
  const meanwhile = async () => {
    await takeOver(root, "infeed", { kind: "unknown-stale", lock: { token: "broken" }, claim: 0 }, { user: "Engineer B", computer: "Computer B" });
    theirs = await readFile(lock, "utf8");
  };
  Object.assign(disk, { full: lock, meanwhile });
  await expect(takeLock(root, "infeed")).rejects.toThrow("ENOSPC");
  expect(await readFile(lock, "utf8")).toBe(theirs);
});
