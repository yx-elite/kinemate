import { randomBytes } from "node:crypto";
import { rmSync } from "node:fs";
import { mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import { connect, createServer } from "node:net";
import path from "node:path";
import { readFolder } from "./fs/read-folder.ts";
import { localHelpersFolder } from "./paths.ts";

/**
 * What a helper makes on this computer for work that goes on: a folder per job and per AI run, and a half one per
 * download. Two helpers can share them, such as the desktop app and `pnpm dev`, and each deletes what a dead one
 * left as it starts. So the name says whose it is, `run-<helper>-<id>` or `<name>.<helper>-<id>.part`, and a helper shows it lives by
 * a local socket (a named pipe on Windows) it listens on. The system closes that the moment the helper
 * ends, also after a crash, so there is no time to wait out, no clock, and no process number that another
 * program may have by now.
 */
const NAMED = /^[a-z]+-((?:mute)?[0-9a-f]{12})-/;
const NAMED_PART = /\.((?:mute)?[0-9a-f]{12})-[0-9a-f]+\.part$/;

/**
 * The id of a helper that couldn't listen, such as when its folder can't be written, starts with this. Nobody can ask it
 * whether it lives, so what it makes stays for a week: no run, job or download goes on that long.
 */
const MUTE = "mute";
const MUTE_KEEP_MS = 7 * 24 * 60 * 60_000;

/** A download on its way, a file or a folder, ends in this. */
const PART = ".part";

/** How long to wait for a helper's socket before it counts as alive: a folder left a while longer does no harm. */
const ANSWER_MS = 2000;

const KEY = Symbol.for("kinemate.workspace.life");

/**
 * Where helper `id` listens. The socket's path has a limit of about 100 bytes, so a long one goes in /tmp: the system's
 * temporary folder (TMPDIR) can be another one for each program, and then no helper would find the other's.
 */
function addressOf(id: string): string {
  if (process.platform === "win32") return `\\\\.\\pipe\\kinemate-${id}`;
  const own = path.join(localHelpersFolder(), `${id}.sock`);
  return Buffer.byteLength(own) <= 100 ? own : `/tmp/kinemate-${id}.sock`;
}

/** Listens as helper `id` for as long as this program runs, without keeping it from ending. */
async function live(id: string): Promise<void> {
  const address = addressOf(id);
  if (process.platform !== "win32") await mkdir(path.dirname(address), { recursive: true });
  const server = createServer((caller) => caller.on("error", () => {}).destroy());
  await new Promise<void>((resolve, reject) => server.once("error", reject).listen(address, resolve));
  server.on("error", () => {});
  server.unref();
  if (process.platform !== "win32") process.once("exit", () => rmSync(address, { force: true }));
}

/** This helper's own id, once it listens, or a mute one when it can't. Kept on globalThis, because Next.js may load this file more than once. */
function ownId(): Promise<string> {
  const store = globalThis as { [KEY]?: Promise<string> };
  return (store[KEY] ??= (async () => {
    const id = randomBytes(6).toString("hex");
    try {
      await live(id);
      return id;
    } catch (error) {
      console.error("Kinemate couldn't show other copies of it that it runs:", error);
      return `${MUTE}${id}`;
    }
  })());
}

/** Whether helper `id` still runs. Only a socket nobody listens on says no, and a mute helper has none. */
async function lives(id: string): Promise<boolean> {
  if (id === (await ownId())) return true;
  const address = addressOf(id);
  const alive = await new Promise<boolean>((resolve) => {
    const caller = connect(address, () => done(true));
    const timer = setTimeout(() => done(true), ANSWER_MS);
    const done = (answer: boolean) => {
      clearTimeout(timer);
      caller.destroy();
      resolve(answer);
    };
    caller.on("error", (error: NodeJS.ErrnoException) => done(error.code !== "ENOENT" && error.code !== "ECONNREFUSED"));
  });
  if (!alive && process.platform !== "win32") await rm(address, { force: true }).catch(() => {});
  return alive;
}

/** A new, empty folder of this helper's in `parent`, such as "run-<helper>-<id>" for the kind "run". */
export async function makeOwnFolder(parent: string, kind: "job" | "run"): Promise<string> {
  const id = await ownId();
  await mkdir(parent, { recursive: true });
  return mkdtemp(path.join(parent, `${kind}-${id}-`));
}

/** Where this helper keeps what it downloads for `target` until it is whole: beside it, under a name no other download has. */
export async function ownPart(target: string): Promise<string> {
  return `${target}.${await ownId()}-${randomBytes(4).toString("hex")}${PART}`;
}

/** Whether nothing was put into the folder, or written to the file, at `where` for a week. */
const isOld = async (where: string) => ((await stat(where).catch(() => null))?.mtimeMs ?? Infinity) < Date.now() - MUTE_KEEP_MS;

/**
 * Those of `paths` whose helper, which `named` finds in the name, no longer runs, or is a mute one and they are old. One
 * that names no helper is from an older Kinemate, and counts too.
 */
async function leftovers(paths: string[], named: RegExp): Promise<string[]> {
  const owned = paths.map((where) => ({ where, owner: named.exec(path.basename(where))?.[1] }));
  const owners = [...new Set(owned.flatMap(({ owner }) => owner ?? []))];
  const alive = new Set((await Promise.all(owners.map(async (owner) => ((await lives(owner)) ? [owner] : [])))).flat());
  const left = owned.filter(({ owner }) => !owner || !alive.has(owner));
  return (await Promise.all(left.map(async ({ where, owner }) => (!owner?.startsWith(MUTE) || (await isOld(where)) ? [where] : [])))).flat();
}

/** The folders in `parent` whose helper no longer runs. */
export async function leftoverFolders(parent: string): Promise<string[]> {
  const folders = (await readFolder(parent)).filter((entry) => entry.isDirectory());
  return leftovers(folders.map(({ name }) => path.join(parent, name)), NAMED);
}

/**
 * Deletes the half downloads (`ownPart`) a helper that no longer runs left in the folders in `parent`, such as after a
 * crash. Call it when the helper starts. Those of another Kinemate that is open on this computer stay.
 */
export async function removeLeftoverParts(parent: string): Promise<void> {
  const folders = (await readFolder(parent)).filter((entry) => entry.isDirectory()).map(({ name }) => path.join(parent, name));
  const parts = await Promise.all(folders.map(async (folder) => (await readFolder(folder)).filter(({ name }) => name.endsWith(PART)).map(({ name }) => path.join(folder, name))));
  await Promise.all((await leftovers(parts.flat(), NAMED_PART)).map((part) => rm(part, { recursive: true, force: true })));
}
