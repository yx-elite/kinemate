import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, test } from "vitest";
import { z } from "zod";
import * as schema from "./index.ts";
import { formatsOf, mayStay, OWN_FILES, savedShapes, SHAPES_FOLDER, TEAM_FILES } from "./saved-shapes.ts";

/** What has a `format` and is no saved file: what a run's own folder holds, what is asked of the worker, what an older Kinemate wrote, what a shared page gets, and what comes from the internet. */
const NOT_SAVED = ["CameraLine", "FirstLookFile", "LibraryList", "OldLookFile", "PiecesFile", "Playback", "Recording", "RunNote", "ToolboxAnswer", "ToolboxChange", "ToolboxMessage", "ToolboxReceipt", "ToolboxReply", "ToolboxRequest"];

const HELP = [
  "The shape of this saved file changed, and its `format` is still the same.",
  "An older Kinemate reads such a file as its own: it drops a field it doesn't know, and a teammate loses that work.",
  'Raise its `format`: see "Raise a format" in docs/workspace-files.md. Then run `pnpm --filter @kinemate/schema shapes`.',
  "Answer its question about `readableFrom` too: may an older Kinemate show the file without the new part? When in doubt, leave it out.",
  "That command also takes a harmless change, such as a new setting, and says so when a change is not.",
].join("\n");

const stored = await Promise.all((await readdir(SHAPES_FOLDER)).map(async (name) => [name, JSON.parse(await readFile(path.join(SHAPES_FOLDER, name), "utf8"))] as const));

test.each(Object.entries(savedShapes()))("%s is the shape Kinemate saves", (name, { shape }) => {
  expect(shape, HELP).toEqual(Object.fromEntries(stored)[name]);
});

test("every shape with a format is stored, or known as no saved file", () => {
  const saved = Object.values({ ...TEAM_FILES, ...OWN_FILES }).flatMap((shape) => [...formatsOf(shape).values(), shape] as unknown[]);
  const found = Object.entries(schema).flatMap(([name, shape]) => (formatsOf(shape).size === 0 || saved.includes(shape) ? [] : [name]));
  expect(found.sort()).toEqual([...NOT_SAVED].sort());
});

test("every format a file ever had keeps its copy", () => {
  const formats = Object.entries({ ...TEAM_FILES, ...OWN_FILES }).flatMap(([name, shape]) => Array.from({ length: Math.max(...formatsOf(shape).keys()) }, (_, index) => `${name}.format-${index + 1}.json`));
  expect(stored.map(([name]) => name).sort()).toEqual(formats.sort());
});

describe("a change that keeps its format", () => {
  const shapeOf = (fields: z.ZodRawShape) => z.toJSONSchema(z.object({ format: z.literal(1), ...fields }), { io: "input" });
  const before = shapeOf({ theme: z.enum(["light", "dark"]), voice: z.object({ on: z.boolean() }) });

  it("is a new setting that a file may leave out, also in a group of settings", () => {
    const now = shapeOf({ theme: z.enum(["light", "dark"]), voice: z.object({ on: z.boolean(), speed: z.number().default(1) }), grid: z.boolean().default(true) });
    expect(mayStay(true, before, now)).toBe(true);
    expect(mayStay(false, before, now)).toBe(false);
  });

  it.each([
    ["a setting every file must have", { theme: z.enum(["light", "dark"]), voice: z.object({ on: z.boolean() }), grid: z.boolean() }],
    ["a new value", { theme: z.enum(["light", "dark", "system"]), voice: z.object({ on: z.boolean() }) }],
    ["a setting that is gone", { theme: z.enum(["light", "dark"]) }],
    ["another type", { theme: z.enum(["light", "dark"]), voice: z.object({ on: z.string() }) }],
  ])("is never %s", (_, fields) => {
    expect(mayStay(true, before, shapeOf(fields))).toBe(false);
  });
});

// Why any change to a team file needs a new format: what an older Kinemate, which has the shapes of today, makes of a file with something new in it.
describe("an older Kinemate that reads something new in a file of its own format", () => {
  const step = { id: "s1", do: "run", belt: "infeed", start: { first: true }, time: 1, by: "you" };

  it("drops a new field without a word, so its next save loses it", () => {
    expect(schema.PlacementFile.parse({ format: 1, up: "z", tilt: 3 })).toEqual({ format: 1, up: "z" });
  });

  it("takes the whole file for damaged when a value, or the way a step waits, is new to it", () => {
    expect(schema.PlacementFile.safeParse({ format: 1, up: "north" }).success).toBe(false);
    expect(schema.MotionStep.safeParse(step).success).toBe(true);
    expect(schema.MotionStep.safeParse({ ...step, start: { signal: "part-here" } }).success).toBe(false);
  });
});
