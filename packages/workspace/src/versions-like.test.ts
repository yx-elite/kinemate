import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { EMPTY_MOTION } from "@kinemate/schema";
import { beforeEach, describe, expect, it, vi } from "vitest";

const reads = vi.hoisted(() => ({ files: [] as string[] }));
vi.mock("node:fs/promises", async (original) => {
  const fs = await original<typeof import("node:fs/promises")>();
  const open = ((file: Parameters<typeof fs.open>[0], flags?: Parameters<typeof fs.open>[1], mode?: Parameters<typeof fs.open>[2]) => {
    if (flags === "r") reads.files.push(String(file));
    return fs.open(file, flags, mode);
  }) as typeof fs.open;
  return { ...fs, open };
});

const { takeLock } = await import("./lock/take-lock.ts");
const { readMachine } = await import("./machine.ts");
const { saveMotion } = await import("./motion.ts");
const { modulePaths } = await import("./paths.ts");
const { importStep } = await import("./revisions.ts");
const { stepText, tempFolder, useTempHome } = await import("./test-helpers.ts");
const { listVersions, saveVersion, versionLike } = await import("./versions.ts");

useTempHome();

describe("versionLike read budget and tie-breaking", () => {
  let root: string;
  beforeEach(async () => {
    reads.files = [];
    root = await tempFolder("version-like");
    await mkdir(modulePaths(root, "infeed").source, { recursive: true });
  });

  it("reads only 3 files when the newest version matches, never double-reads on misses, and picks the newest of two equal versions", async () => {
    const held = await takeLock(root, "infeed");
    await importStep(held, { name: "a.step", body: Readable.from([stepText("a")]) });
    for (let target = 1; target <= 6; target++) {
      await saveMotion(held, { ...EMPTY_MOTION, target });
      await saveVersion(held);
    }
    const paths = modulePaths(root, "infeed");
    const versions = await listVersions(root, "infeed");
    const current = await readMachine(paths);
    const versionReads = () => reads.files.filter((file) => file.includes(`${path.sep}versions${path.sep}v`) && !file.endsWith("version.json") && !file.endsWith("note.json"));

    // 1. Newest version matches (v006): must read only v006's 3 files, not the whole batch.
    reads.files = [];
    expect((await versionLike(paths, versions, "rev01", current))?.id).toBe("v006");
    expect(versionReads()).toHaveLength(3);

    // 2. No version matches: must read each of the 6 versions' 3 files exactly once (18 total, never 36).
    reads.files = [];
    expect(await versionLike(paths, versions, "rev01", { ...current, motion: { ...EMPTY_MOTION, target: 99 } })).toBeUndefined();
    expect(versionReads()).toHaveLength(18);

    // 3. Two equal versions inside the same older batch (v003 and v002 match target 2): newest (v003) wins.
    const matchTarget2 = { ...current, motion: { ...EMPTY_MOTION, target: 2 } };
    await writeFile(paths.version("v003").motion, JSON.stringify(matchTarget2.motion, null, 2) + "\n");
    expect((await versionLike(paths, versions, "rev01", matchTarget2))?.id).toBe("v003");
  });
});
