import { createHash } from "node:crypto";
import type { PathLike } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { EMPTY_MOTION } from "@kinemate/schema";
import { beforeEach, expect, it, vi } from "vitest";
import { stepText, tempFolder, useTempHome } from "./test-helpers.ts";

// After a power cut, a file can have its new name and still be empty. It is safe only when the disk was asked to keep
// what is in it (`flush`, or `sync`) before its rename. So this disk notes both, and the renames that came too early.
const disk = vi.hoisted(() => ({ kept: new Set<string>(), renamed: [] as string[], early: [] as string[] }));
vi.mock("node:fs", async (original) => {
  const real = await original<typeof import("node:fs")>();
  const createWriteStream = (file: string, options?: { flush?: boolean }) => {
    if (options?.flush) disk.kept.add(file);
    return real.createWriteStream(file, options);
  };
  return { ...real, createWriteStream };
});
vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof import("node:fs/promises")>();
  const filesIn = async (from: string) => {
    if (!(await real.stat(from)).isDirectory()) return [from];
    return (await real.readdir(from, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name));
  };
  return {
    ...real,
    writeFile: (file: string, text: string, options?: { flush?: boolean }) => {
      if (options?.flush) disk.kept.add(file);
      return real.writeFile(file, text, options);
    },
    open: async (file: string, flags: string) => {
      const handle = await real.open(file, flags);
      const sync = handle.sync.bind(handle);
      handle.sync = () => sync().then(() => void disk.kept.add(file));
      return handle;
    },
    rename: async (from: PathLike, to: PathLike) => {
      const files = await filesIn(String(from));
      await real.rename(from, to);
      for (const file of files) {
        const now = path.join(String(to), path.relative(String(from), file));
        disk.renamed.push(path.basename(now));
        if (disk.kept.has(file)) disk.kept.add(now);
        else disk.early.push(path.basename(now));
      }
    },
  };
});

const { downloadFile } = await import("./download.ts");
const { saveExport } = await import("./exports.ts");
const { takeLock } = await import("./lock/take-lock.ts");
const { saveMotion } = await import("./motion.ts");
const { modulePaths } = await import("./paths.ts");
const { importStep } = await import("./revisions.ts");
const { saveVersion } = await import("./versions.ts");

useTempHome();
beforeEach(() => {
  disk.kept.clear();
  disk.renamed = [];
  disk.early = [];
});

it("asks the disk to keep every file before it gets its real name, so a power cut never leaves an empty one", async () => {
  const root = await tempFolder("power-cut");
  await mkdir(modulePaths(root, "infeed").source, { recursive: true });
  const held = await takeLock(root, "infeed");
  await importStep(held, { name: "infeed.stp", body: Readable.from([stepText("a")]) });
  await saveMotion(held, EMPTY_MOTION);
  await saveVersion(held, "Before the gripper change");
  await saveExport(root, { name: "Infeed", ending: ".html" }, Readable.from(["<html>"]));
  await downloadFile({ url: "data:,whole", size: 5, sha256: createHash("sha256").update("whole").digest("hex") }, path.join(root, "speech.gguf"));

  expect(disk.renamed).toEqual(expect.arrayContaining(["model.step", "revision.json", "motion.json", "version.json", "note.json", "Infeed.html", "speech.gguf"]));
  expect(disk.early).toEqual([]);
});
