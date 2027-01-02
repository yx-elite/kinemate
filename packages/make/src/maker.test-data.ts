import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { MakeNews } from "@kinemate/schema";
import { afterEach, expect } from "vitest";
import type { Maker } from "./maker.ts";
import type { MakeSession } from "./session.ts";

const folders: string[] = [];
afterEach(() => Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true, maxRetries: 5 }))));

/** A maker with an empty folder, gone after the test, whose programs find no fault in any shape. */
export async function faultlessMaker(): Promise<Maker> {
  const folder = await mkdtemp(path.join(tmpdir(), "kinemate-make-test-"));
  folders.push(folder);
  const maker = { folder, mayWrite: async () => {}, close: () => {}, drop: () => {}, warmUp: async () => {}, partFolder: (id: string) => path.join(folder, id), rough: async () => ({}), welds: async () => ({}), check: async () => ({ clashes: [], floating: [], empty: [], grooves: [], pairs: 0, measured: 0, poses: 1, apart: 5 }), machinePictures: async () => [] };
  return maker as unknown as Maker;
}

/** Every state this talk goes through must fit what the page reads: one that doesn't leaves the page standing still, with no word why. */
export function read<S extends MakeSession>(session: S): S {
  const change = session["change"].bind(session);
  session["change"] = (next) => {
    change(next);
    const { version, state } = session;
    expect.soft(MakeNews.safeParse(JSON.parse(JSON.stringify({ version, state }))).error?.issues ?? [], `${state.step}, ${state.stage}`).toEqual([]);
  };
  return session;
}
