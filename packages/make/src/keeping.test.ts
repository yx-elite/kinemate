import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { LockLostError } from "@kinemate/workspace";
import { expect, test } from "vitest";
import { type Ai } from "./conversation.ts";
import { faultlessMaker } from "./maker.test-data.ts";
import { Maker } from "./maker.ts";
import { smallPlan } from "./plan.test-data.ts";
import { MakeSession } from "./session.ts";

const ai: Ai = async () => ({ end: "done", seconds: 1, cost: { tokens: { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 }, usd: 0, usdExact: false } });
const two = { auto: false, builders: 2 };
/** A design in an empty folder, or one where `was` stands in make.json. `mayWrite` is asked before every write. */
async function design({ was, mayWrite, ai: uses = ai }: { was?: string; mayWrite?: () => Promise<void>; ai?: Ai } = {}) {
  const maker = Object.assign(await faultlessMaker(), mayWrite && { mayWrite });
  const file = path.join(maker.folder, "make.json");
  if (was !== undefined) await writeFile(file, was);
  const session = new MakeSession({ maker, ai: uses, save: async () => "rev01" });
  return { folder: maker.folder, text: () => readFile(file, "utf8"), session, saved: async () => JSON.parse(await readFile(file, "utf8")) };
}

test("says that a design can't be saved, until a save goes well", async () => {
  let full = true;
  const { session, saved } = await design({ mayWrite: async () => { if (full) throw Object.assign(new Error("no space"), { code: "ENOSPC" }); } });
  session.setOptions(two);
  await session.saved();
  expect(session.unsaved).toBe("This design is not saved. The disk is full. Free up some space, then try again.");
  full = false;
  session.setOptions({ ...two, auto: true });
  await session.saved();
  expect(session.unsaved).toBeNull();
  expect(await saved()).toMatchObject({ format: 1, options: { auto: true } });
});

test("half a file doesn't shut the page, and is kept beside the new one", async () => {
  const half = '{"format":1,"step":"lay';
  const { session, folder, text, saved } = await design({ was: half });
  await session.open();
  expect(session.state.error).toContain("make.damaged.json");
  // Nobody began anew: the old file stays where it is.
  expect(await text()).toBe(half);
  session.setOptions(two);
  await session.saved();
  expect(await saved()).toMatchObject({ format: 1, options: two });
  expect(await readFile(path.join(folder, "make.damaged.json"), "utf8")).toBe(half);
  expect((await readdir(folder)).filter((name) => name.endsWith(".tmp"))).toEqual([]);
});

test("opens a design from before files had a format, and saves it with one", async () => {
  const before = await design();
  before.session.setOptions(two);
  await before.session.saved();
  const { format: _, ...old } = { ...(await before.saved()), step: "details", plan: smallPlan(), whole: true };
  const { session, folder, saved } = await design({ was: JSON.stringify(old) });
  await writeFile(path.join(folder, "made.json"), JSON.stringify({ base: { key: "k", code: "c" } }));
  await session.open();
  expect(session.state).toMatchObject({ error: null, step: "details", options: two });
  expect(session.state.plan!.parts).toHaveLength(smallPlan().parts.length);
  session.setOptions({ ...two, auto: true });
  await session.saved();
  expect(await saved()).toMatchObject({ format: 1, step: "details" });
  expect(JSON.parse(await readFile(path.join(folder, "made.json"), "utf8"))).toEqual({ format: 1, parts: { base: { key: "k", code: "c" } } });
});

test("refuses a design of a newer Kinemate, and leaves it as it is", async () => {
  const newer = JSON.stringify({ format: 2, something: "new" });
  const { session, text } = await design({ was: newer });
  await expect(session.open()).rejects.toMatchObject({ code: "NEWER_FORMAT" });
  expect(await text()).toBe(newer);
});

test("ends for good once somebody else builds the module", async () => {
  let lost = false;
  const stopped: boolean[] = [];
  const waits: Ai = ({ signal }) => new Promise((resolve) => signal!.addEventListener("abort", () => (stopped.push(true), resolve(ai({} as never)))));
  const { session, text } = await design({ mayWrite: async () => { if (lost) throw new LockLostError(); }, ai: waits });
  session.state = { ...session.state, step: "layout" };
  void session.say("A shelf.");
  await session.saved();
  const was = await text();
  lost = true;
  session.setOptions(two);
  await expect.poll(() => session.closed).toBe(true);
  expect(stopped).toEqual([true]);
  lost = false;
  session.setOptions({ ...two, auto: true });
  await session.saved();
  expect(await text()).toBe(was);
});

test("a second message while Kinora works is refused, not lost in silence", async () => {
  const waits: Ai = ({ signal }) => new Promise((resolve) => signal!.addEventListener("abort", () => resolve(ai({} as never))));
  const { session } = await design({ ai: waits });
  session.state = { ...session.state, step: "layout" };
  const first = session.say("A shelf.");
  await expect(session.say("Make it blue.")).rejects.toMatchObject({ code: "KINORA_BUSY", message: expect.stringContaining("still working") });
  session.stop();
  await first;
  expect(() => session.assertFree()).not.toThrow();
});

test("no shape reaches the machine once somebody else builds the module", async () => {
  const { folder } = await design();
  const blocks = path.join(folder, "blocks", "base");
  await mkdir(blocks, { recursive: true });
  await writeFile(path.join(blocks, "body.bin"), "shape");
  let mine = true;
  const maker = new Maker("python", folder, async () => { if (!mine) throw new LockLostError(); });
  await maker.standIn(blocks, maker.partFolder("base"));
  mine = false;
  await expect(maker.standIn(blocks, maker.partFolder("cover"))).rejects.toBeInstanceOf(LockLostError);
  await expect(maker.keep(folder, "box-held", "x")).rejects.toBeInstanceOf(LockLostError);
  expect(await readdir(path.join(folder, "parts"))).toEqual(["base"]);
});
