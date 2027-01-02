import path from "node:path";
import type { PartChange } from "@kinemate/schema";
import type { Move } from "@kinemate/schema/moves";
import { Maker } from "../maker.ts";
import type { Played } from "./given.ts";

/** What the Python side does to parts: every path is a leaf part. */
export type LeafChange = Omit<PartChange, "product" | "why" | "what">;
export type Fate = { what: "stays" | "moves" | "longer" | "shorter" | "changed"; by: [number, number, number]; fault: string | null; was: number[]; now: number[]; mark: string };
export type Ran = { parts: [string, string]; mm3: number; had: number; at: number; worst: number; deep: number[]; where: number[] };
export type Tried = { fates: Record<string, Fate>; clashes: Ran[]; loose: { parts: [string, string]; at: number }[]; measured: number; moments: number };
/** A whole round wall: a hole (`inside`), or the outside of something round. */
export type RoundWall = { d: number; inside: boolean; along: "x" | "y" | "z"; at: [number, number]; from: number; to: number };
export type Measured = { box: [number[], number[]]; volume: number; rounds: RoundWall[]; clean: Record<"x" | "y" | "z", [number, number][]> };
export type Files = { step: string; copy: string };

/** The way to the Python side for a machine a person gave. Its own file is only read. */
export class GivenMaker extends Maker {
  measure = async (files: Files, paths: readonly string[]) => (await this.job<{ parts: Record<string, Measured> }>("given measure", { ...files, paths })).parts;

  /** Carries the change out on the exact shapes, and looks at every pair it touches, through the whole cycle. */
  tried = (files: Files, changes: readonly LeafChange[], play: Played) => {
    const pairs = `pairs-${path.basename(path.dirname(files.step)).slice(0, 16)}.json`;
    return this.job<Tried>("given try", async (inRoom) => ({ ...files, changes, ...play, remembered: path.join(await inRoom(this.folder, { finds: [pairs] }), pairs) }));
  };

  /** Small pictures of some parts at one moment of the cycle, PNG in base64. The triangles of their shapes stay beside the copy of the file on this computer. */
  show = async (files: Files, changes: readonly LeafChange[], paths: readonly string[], movers: Played["movers"], moves: Move[], views: readonly string[]) =>
    (await this.job<{ pictures: string[] }>("given show", { ...files, changes, paths, movers, moves, views, folder: path.join(path.dirname(files.copy), "shapes") })).pictures;

  /**
   * Writes the changed machine, and each new part at `own` as a STEP file with its drawing, packed in `changes.zip` in `folder`.
   * `files` and `drawings` say which file and which drawing a part has, and `faults` why a drawing could not be made.
   */
  written = (name: string, files: Files, changes: readonly LeafChange[], own: readonly string[], file: string, folder: string) =>
    this.job<{ fates: Record<string, Fate>; files: Record<string, string>; drawings: Record<string, string>; dwg: string[]; missed: Record<string, string[]>; faults: Record<string, string> }>("given write", async (inRoom) => ({ name, ...files, changes, own, file: path.join(await inRoom(path.dirname(file)), path.basename(file)), folder: await inRoom(folder, { replaces: true }) }));
}
