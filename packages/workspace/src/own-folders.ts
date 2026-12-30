import { randomBytes } from "node:crypto";
import { rmSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { connect, createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { readFolder } from "./fs/read-folder.ts";
import { localHelpersFolder } from "./paths.ts";

/**
 * The folders a helper makes on this computer for work that goes on, one per job and per AI run. Two
 * helpers can share them, such as the desktop app and `pnpm dev`, and each deletes what a dead one
 * left as it starts. So a folder's name says whose it is, `run-<helper>-<id>`, and a helper shows it lives by
 * a local socket (a named pipe on Windows) it listens on. The system closes that the moment the helper
 * ends, also after a crash, so there is no time to wait out, no clock, and no process number that another
 * program may have by now.
 */
const NAMED = /^[a-z]+-([0-9a-f]{12})-/;

/** How long to wait for a helper's socket before it counts as alive: a folder left a while longer does no harm. */
const ANSWER_MS = 2000;

const KEY = Symbol.for("kinemate.workspace.life");

/** Where helper `id` listens. The socket's path has a limit of about 100 bytes, so a long one goes in the system's temporary folder. */
function addressOf(id: string): string {
  if (process.platform === "win32") return `\\\\.\\pipe\\kinemate-${id}`;
  const own = path.join(localHelpersFolder(), `${id}.sock`);
  return Buffer.byteLength(own) <= 100 ? own : path.join(os.tmpdir(), `kinemate-${id}.sock`);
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

/** This helper's own id, once it listens. Kept on globalThis, because Next.js may load this file more than once. */
function ownId(): Promise<string> {
  const store = globalThis as { [KEY]?: Promise<string> };
  return (store[KEY] ??= (async () => {
    const id = randomBytes(6).toString("hex");
    // Without its socket the work still goes on; only a second Kinemate would take it for a dead one's.
    await live(id).catch((error: unknown) => console.error("Kinemate couldn't show other copies of it that it runs:", error));
    return id;
  })());
}

/** Whether helper `id` still runs. Only a socket nobody listens on says no. */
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

/** The folders in `parent` whose helper no longer runs. One that names no helper is from an older Kinemate, and counts too. */
export async function leftoverFolders(parent: string): Promise<string[]> {
  const folders = (await readFolder(parent)).filter((entry) => entry.isDirectory()).map(({ name }) => ({ name, owner: NAMED.exec(name)?.[1] }));
  const owners = [...new Set(folders.flatMap(({ owner }) => owner ?? []))];
  const alive = new Set((await Promise.all(owners.map(async (owner) => ((await lives(owner)) ? [owner] : [])))).flat());
  return folders.filter(({ owner }) => !owner || !alive.has(owner)).map(({ name }) => path.join(parent, name));
}
