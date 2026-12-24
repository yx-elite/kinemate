import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { addModule } from "./add-module.ts";
import { createWorkspace } from "./create-workspace.ts";
import { cleanLeftovers } from "./leftovers.ts";
import type { HeldLock } from "./lock/lock.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { type ModulePaths, modulePaths } from "./paths.ts";
import { tempFolder, tree, useTempHome } from "./test-helpers.ts";

useTempHome();
let paths: ModulePaths;
let held: HeldLock;
beforeEach(async () => {
  const { path: root } = await createWorkspace(await tempFolder("leftovers"), "Line A");
  await addModule(root, "Infeed");
  paths = modulePaths(root, "infeed");
  held = await takeLock(root, "infeed");
});

/** Leaves `target` half written, as a computer does that loses power before the finished text takes the file's place. */
async function halfWritten(target: string): Promise<string> {
  await mkdir(path.dirname(target), { recursive: true });
  const file = `${target}.${randomUUID()}.tmp`;
  await writeFile(file, "{");
  return path.relative(paths.root, file).split(path.sep).join("/");
}
const temporary = async () => (await tree(paths.root)).filter((name) => name.endsWith(".tmp"));

describe("half-written files a crash left", () => {
  it("go when the next builder starts, wherever a builder writes a file", async () => {
    const version = paths.version("v001");
    await mkdir(version.folder, { recursive: true });
    await writeFile(version.file, "{}");
    for (const target of [paths.motion, paths.lock, paths.lockBeat(randomUUID()), path.join(paths.history, "2026-12-17.json"), version.note, paths.revisionCache("rev01").parts]) await halfWritten(target);
    expect(await temporary()).toHaveLength(6);

    await cleanLeftovers(held);
    expect(await temporary()).toEqual([]);
    expect(await tree(version.folder)).toEqual(["version.json"]);
  });

  it("are not the beat this builder is just writing, nor a file someone else put there", async () => {
    const beat = await halfWritten(paths.lockBeat(held.lock.token));
    await writeFile(path.join(paths.root, "notes.tmp"), "from Excel");
    await cleanLeftovers(held);
    expect(await temporary()).toEqual([beat, "notes.tmp"]);
    await releaseLock(held);
  });
});
