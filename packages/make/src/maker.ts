import { randomUUID } from "node:crypto";
import { copyFile, cp, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { retryWhileBusy, writeFileSafely } from "@kinemate/workspace";
import type { MayWrite } from "./files.ts";
import { runJob, warmUp } from "./helpers.ts";
import type { Matrix, Vec } from "./matrix.ts";
import { closeMoments, cycleOf, farEnds, moments, posesAt } from "./pose.ts";
import type { Part, Resolved } from "./resolve.ts";
import { isChosen } from "./seams.ts";

// The way to the Python side (apps/maker): one job, one program, its answer as plain data. Only the helper uses it.

/** What became of a part's program. `at` says where it stopped: reading the code, in the locked box, or the shape itself. */
export type Built = { ok: true; size: Vec; faces: number; mass: number | null; seconds: number } | { ok: false; at: "code" | "box" | "shape"; faults: string[]; seconds?: number };
/** Two copies that stand in each other: how much, when in the cycle, and the middle and size of the place, in the machine. */
export type Clash = { parts: [string, string]; mm3: number; at: number; where: number[]; rest: boolean };
/** `empty` names the steps of the cycle whose part is taken by, or given to, something it doesn't touch. */
export type Checked = { clashes: Clash[]; floating: string[]; empty: { step: string; thing: string; by: string }[]; /** Joints where two outer faces run on as one, and the edge of `open` leaves a groove. */ grooves: { parts: [string, string]; open: string; wide: number; where: number[] }[]; pairs: number; measured: number; poses: number; /** How far a part goes between two looks at most, in mm. */ apart: number };
/** A weld of a part: its two pieces by their places, what kind of seam, its throat or depth, and how long it is, in mm. */
export type Weld = { of: [number, number]; kind: "fillet" | "flush" | "corner" | "flare"; a: number; length: number; round: boolean; both: boolean };
/** `missed` names the sizes nobody can read from it, and `no_dwg` says why there is no DWG of it, when there is none. */
export type Drawing = { notes?: string[]; crossings?: number; missed: string[]; no_dwg: string | null };
/** The kinds of file one drawing has. The SVG is for the page, the others are to save. */
export type DrawingKind = "pdf" | "dxf" | "dwg" | "svg";

/** The locked box or the program behind it could not do its job: not the plan's fault, and not Kinora's. */
export class MakerError extends Error {}

const ENDS_AFTER = 10 * 60_000;
const STOPPED = "It was stopped.";
const [STAMP, PAIRS] = ["box-held", "checked-pairs.json"];

/** A folder of the machine, and where a job's room has it. `was`: what the job found there. `out`: what goes from the machine when the job made none. */
type Place = { at: string; folder: string; replaces: boolean; out: readonly string[]; was: Map<string, string> };
/** Gives the room's place for `folder`. `finds`: the files the job must find there. `replaces`: nothing of the old folder stays. */
type InRoom = (folder: string, how?: { finds?: readonly string[] | "all"; replaces?: boolean; out?: readonly string[] }) => Promise<string>;
/** A part's shape. Only one with teeth has a plain one beside it. */
const SHAPE = { out: ["plain.bin"] };
const unlessGone = (error: NodeJS.ErrnoException) => {
  if (error.code !== "ENOENT") throw error;
};
/** Every file in `folder`, with a mark that changes when somebody writes it. */
async function marksIn(folder: string): Promise<Map<string, string>> {
  const files = (await readdir(folder, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name));
  return new Map(await Promise.all(files.map(async (file) => [path.relative(folder, file), await stat(file).then(({ mtimeMs, size }) => `${mtimeMs} ${size}`)] as const)));
}

export class Maker {
  readonly folder: string;
  private readonly python: string;
  /** Asked right before anything is written into `folder`: fails once somebody else builds the module. */
  readonly mayWrite: MayWrite;
  private stopper = new AbortController();
  private closed = false;

  /** `python` is the one of the uv environment. `folder` holds all of this machine's files. */
  constructor(python: string, folder: string, mayWrite: MayWrite) {
    this.python = python;
    this.folder = folder;
    this.mayWrite = mayWrite;
  }

  partFolder = (id: string) => path.join(this.folder, "parts", id);
  drawingFolder = (id: string) => path.join(this.folder, "drawings", id);

  /**
   * Runs one job. What it makes, it makes in a room of its own on this computer: `request` gets the room's place for a folder of the
   * machine, with what the job has to find there. The files go to the machine once the job is done, and only when nobody else builds it.
   */
  protected async job<T>(job: string, asks: object | ((inRoom: InRoom) => Promise<object>)): Promise<T> {
    if (this.closed) throw new MakerError(STOPPED);
    const room = await mkdtemp(path.join(tmpdir(), "kinemate-make-"));
    const places: Place[] = [];
    const inRoom: InRoom = async (folder, { finds = [], replaces = false, out = [] } = {}) => {
      const at = path.join(room, "made", String(places.length));
      const place: Place = { at, folder, replaces, out, was: new Map() };
      places.push(place);
      await mkdir(at, { recursive: true });
      if (finds === "all") await cp(folder, at, { recursive: true }).catch(unlessGone);
      else for (const name of finds) await copyFile(path.join(folder, name), path.join(at, name)).catch(unlessGone);
      place.was = await marksIn(at);
      return at;
    };
    try {
      const request = typeof asks === "function" ? await asks(inRoom) : asks;
      await writeFile(path.join(room, "request.json"), JSON.stringify({ job, ...request }));
      const ended = await runJob(this.python, room, ENDS_AFTER, this.stopper.signal);
      const text = await readFile(path.join(room, "answer.json"), "utf8").catch(() => null);
      if (text === null) throw new MakerError(ended.timedOut ? "It took longer than 10 minutes." : ended.why || "The maker ended without an answer.");
      const answer = JSON.parse(text) as T & { error?: string; trace?: string };
      if (answer.error) throw new MakerError(answer.error, { cause: answer.trace });
      if (places.length > 0) {
        if (this.closed) throw new MakerError(STOPPED);
        for (const place of places) await this.bring(place);
      }
      return answer;
    } finally {
      await rm(room, { recursive: true, force: true });
    }
  }

  /** Puts what a job made where it belongs, each file whole or not at all. */
  private async bring({ at, folder, replaces, out, was }: Place) {
    const marks = await marksIn(at);
    const fresh = [...marks].flatMap(([name, mark]) => (was.get(name) === mark ? [] : [name]));
    if (fresh.length === 0) return;
    await this.mayWrite();
    if (replaces) await retryWhileBusy(() => rm(folder, { recursive: true, force: true }));
    for (const name of fresh) {
      const target = path.join(folder, name);
      await mkdir(path.dirname(target), { recursive: true });
      const coming = `${target}.${randomUUID()}.tmp`;
      try {
        await copyFile(path.join(at, name), coming);
        await retryWhileBusy(() => rename(coming, target));
      } catch (error) {
        await rm(coming, { force: true });
        throw error;
      }
    }
    for (const name of out) if (!marks.has(name)) await rm(path.join(folder, name), { force: true });
  }

  /** Writes one file of the machine that no job made. */
  keep = (folder: string, name: string, text: string) => this.mayWrite().then(() => writeFileSafely(path.join(folder, name), text, { beforeRename: this.mayWrite }));

  /** Puts a part's blocks where its real shape would stand. */
  standIn = async (blocks: string, folder: string) => {
    const was = new Map<string, string>([...(await marksIn(blocks))].filter(([name]) => !["body.bin", "mesh.json"].includes(name)));
    await this.bring({ at: blocks, folder, replaces: false, out: ["plain.bin"], was });
  };

  /** Ends every job for good: the module is somebody else's now, or gone. */
  close() {
    this.closed = true;
    this.stopper.abort();
  }

  /** Ends every job that runs or waits: what it makes is no longer needed. */
  drop() {
    this.stopper.abort();
    if (!this.closed) this.stopper = new AbortController();
  }

  /** Gets the Python side ready before there is a job for it. */
  warmUp = () => warmUp(this.python);

  /** Tries to break out of the locked box. Gives every way, and whether its wall held. */
  prove = async () => (await this.job<{ held: Record<string, boolean> }>("prove", {})).held;

  /** Runs Kinora's program for one part in the locked box. */
  build = (part: Part, sizes: Resolved["sizes"], code: string) => this.job<Built>("build", async (inRoom) => ({ part, sizes, code, folder: await inRoom(this.partFolder(part.id), SHAPE), stamp: path.join(await inRoom(this.folder, { finds: [STAMP] }), STAMP) }));

  /** Makes parts with our own kit, straight from the plan's data, and measures each. */
  kit = async (parts: readonly Part[]) => (await this.job<{ parts: Record<string, Built> }>("kit", (inRoom) => this.shapesIn(inRoom, parts, this.partFolder))).parts;

  private shapesIn = async (inRoom: InRoom, parts: readonly Part[], folderOf: (id: string) => string) => ({ parts: await Promise.all(parts.map(async (part) => ({ part, folder: await inRoom(folderOf(part.id), SHAPE) }))) });

  private readonly seams = new Map<string, { welds: Weld[]; faults: string[] }>();
  /** Finds the seams of welded parts on their real solids, and what is wrong with them. */
  welds = async (parts: readonly Part[]) => {
    const keyOf = ({ blocks, features, ports, weldment }: Part) => JSON.stringify([blocks, features, ports, weldment]);
    const fresh = parts.filter((part) => !this.seams.has(keyOf(part)));
    if (fresh.length > 0) {
      const found = (await this.job<{ parts: Record<string, { welds: Weld[]; faults: string[] }> }>("welds", { parts: fresh })).parts;
      for (const part of fresh) this.seams.set(keyOf(part), found[part.id]!);
    }
    return Object.fromEntries(parts.map((part) => [part.id, this.seams.get(keyOf(part))!]));
  };

  /** Small pictures of one finished part, as PNG in base64. */
  partPictures = async (part: Part) => (await this.job<{ pictures: string[] }>("pictures", { part, folder: this.partFolder(part.id) })).pictures;

  /** Small pictures of the machine: whole at rest from two sides, and what moves, with what it runs in, at both ends. */
  machinePictures = async (machine: Resolved, folderOf: (id: string) => string = this.partFolder) => {
    const moving = new Set(machine.joints.flatMap((joint) => joint.moves));
    const near = new Set(machine.parts.flatMap((part) => part.copies).flatMap((copy) => (moving.has(copy.id) && copy.on ? [copy.on, copy.id] : moving.has(copy.id) ? [copy.id] : [])));
    const ends = posesAt(machine, farEnds(machine));
    const shots = [
      { name: "the whole machine at rest, front left", view: "front left", moves: {}, only: null },
      { name: "the whole machine at the far end, from behind", view: "back right", moves: ends, only: null },
      ...(near.size > 0
        ? [
            { name: "what moves, at rest", view: "front left", moves: {}, only: [...near] },
            { name: "what moves, at the far end", view: "front left", moves: ends, only: [...near] },
          ]
        : []),
    ];
    const { pictures } = await this.job<{ pictures: string[] }>("pictures", { parts: machine.parts, folders: foldersOf(machine, folderOf), shots });
    return shots.map(({ name }, k) => ({ name, data: pictures[k]! }));
  };

  /** Draws bought parts from our list, and the rest as the plan's blocks with their holes. */
  rough = async (parts: readonly Part[], folderOf = this.partFolder) =>
    parts.length === 0 ? {} : (await this.job<{ parts: Record<string, { size: Vec; faces: number; mass: number | null }> }>("rough", (inRoom) => this.shapesIn(inRoom, parts, folderOf))).parts;

  /** Looks for clashes at rest and all through the cycle, and for parts that hang in the air. `close`: so often that no thin part is passed through. */
  check = async (machine: Resolved, folderOf: (id: string) => string = this.partFolder, close = true): Promise<Checked> => {
    const { looks, apart } = close ? closeMoments(machine) : { looks: moments(machine), apart: 0 };
    const found = await this.job<Omit<Checked, "apart">>("check", async (inRoom) => ({ parts: machine.parts, folders: foldersOf(machine, folderOf), ...playedFor(machine, looks), seams: sharpSeams(machine), remembered: path.join(await inRoom(this.folder, { finds: [PAIRS] }), PAIRS) }));
    return { ...found, apart };
  };

  /** Writes the machine as a STEP file. Gives the name of every copy in it. */
  step = async (machine: Resolved, file: string) => {
    const { names } = await this.job<{ names: string[] }>("step", async (inRoom) => ({ name: machine.name, parts: machine.parts, folders: foldersOf(machine, this.partFolder), file: path.join(await inRoom(path.dirname(file)), path.basename(file)) }));
    return new Map(machine.parts.flatMap((part) => part.copies).map((copy, k) => [copy.id, names[k]!]));
  };

  /** Draws parts as PDF, DXF, DWG and SVG, and packs all of them in `file`. `faults` says why one could not be drawn. */
  drawings = (machine: Resolved, parts: readonly Part[], file: string) =>
    this.job<{ drawings: Record<string, Drawing>; faults: Record<string, string> }>("drawing", async (inRoom) => ({
      machine: { name: machine.name, tolerances: machine.tolerances, sizes: machine.sizes },
      package: path.join(await inRoom(path.dirname(file)), path.basename(file)),
      // The same number as on the page and in the plan's drawing.
      parts: await Promise.all(parts.map(async (part) => ({ part, folder: this.partFolder(part.id), out: await inRoom(this.drawingFolder(part.id), { finds: "all", out: ["drawing.dwg"] }), title: `${machine.parts.indexOf(part) + 1} ${part.name.replace(/[^\p{L}\p{N} ._-]/gu, "-")}` }))),
    }));
}

/** The joints whose outer faces are one plane, but where a groove was chosen. */
const sharpSeams = (machine: Resolved) => machine.seams.filter(({ a, b, off }) => Math.abs(off) < 0.05 && !isChosen(machine.choices, "groove", [a, b].map((copy) => copy.split("#")[0]!)));

const foldersOf = (machine: Resolved, folderOf: (id: string) => string) => Object.fromEntries(machine.parts.map((part) => [part.id, folderOf(part.id)]));

/** Where the moving copies stand at each of `looks`, and who takes what, with all that is one piece with who takes it. */
export function playedFor(machine: Resolved, looks: readonly number[] = moments(machine)) {
  const cycle = cycleOf(machine);
  const hands = machine.holds.flatMap(({ id, things, by, start }) => things.map((thing) => ({ step: id, thing, by, one: cycle.oneWith(by, start, things), moves: cycle.at(start) })));
  // Two in mesh are the same again after one pitch, whatever the cycle does: three places within it are enough.
  const meshes = machine.meshes.map(({ pair, drive, pitch }) => ({ pair, poses: (drive ? [0, 1 / 3, 2 / 3] : [0]).map((part) => posesAt(machine, drive ? { [drive]: part * pitch } : {})) }));
  return { poses: looks.map((at) => ({ at, moves: cycle.at(at) })), hands, meshes };
}
