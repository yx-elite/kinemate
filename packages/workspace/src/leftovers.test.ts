import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { addModule } from "./add-module.ts";
import { createWorkspace } from "./create-workspace.ts";
import { cleanLeftovers } from "./leftovers.ts";
import type { HeldLock } from "./lock/lock.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { JOB_PREFIX, type ModulePaths, modulePaths } from "./paths.ts";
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

/** Keeps `folder` from being deleted, as a virus scanner does, and gives what lets go of it: a Mac locks a file in it, and Windows never deletes the folder a program runs in. */
async function hold(folder: string): Promise<() => unknown> {
  if (process.platform === "darwin") {
    const file = path.join(folder, "model.step");
    execFileSync("chflags", ["uchg", file]);
    return () => execFileSync("chflags", ["nouchg", file]);
  }
  const program = spawn(process.execPath, ["-e", "console.log('here'); setInterval(() => {}, 1000)"], { cwd: folder, stdio: ["ignore", "pipe", "ignore"] });
  await once(program.stdout, "data");
  return () => program.kill();
}

// Linux deletes a folder whoever uses it.
it.skipIf(process.platform === "linux")("an unfinished job that another program holds for a moment goes too", async () => {
  const revision = paths.revisionCache("rev01").folder;
  const job = path.join(revision, `${JOB_PREFIX}1`);
  await mkdir(job, { recursive: true });
  await writeFile(path.join(job, "model.step"), "ISO-10303-21;");
  const letGo = await hold(job);
  setTimeout(letGo, 150);
  await cleanLeftovers(held);
  expect(await tree(revision)).toEqual([]);
});
