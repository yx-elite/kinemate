import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { boxAround, cycleOf, type DrawnBox, EMPTY_MOTION, type LeaveOut, type LookFile, mergeProposal, type MotionFile, placesOf, Playback, type PlayedMotion, playedOf, Proposal, type ShareChoices, STILL, USUAL_SHARE } from "@kinemate/schema";
import { spokenLanguages } from "@kinemate/words";
import { Document, type TypedArray, WebIO } from "@gltf-transform/core";
import { EXTMeshGPUInstancing, EXTMeshoptCompression, type InstancedMesh, KHRMeshQuantization } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { expect, onTestFinished, test } from "vitest";
import { modelForSharing, openModel, partsOf, pathsIn } from "./model.ts";
import { type Player, sizeOf, writePage } from "./page.ts";
import { type Asked, cycleGone, leftOut, type MachineToShare, playbackOf } from "./playback.ts";
import { createRenamer } from "./renamer.ts";
import { filmPlayback, leavesNothing, previewPlayback, shareMachine } from "./share.ts";

const proposal = Proposal.parse(JSON.parse(readFileSync(new URL("../../schema/test/proposal-problems.json", import.meta.url), "utf-8")).proposal);
/** Words that must never reach a customer: each stands in one field of the machine below. */
const PRIVATE = ["secret", "p001", "Conveyor/", "Upper belt", "Stopper", "stop1", "Pallets", "pallets", "Station 1"];

const saved = mergeProposal(null, "p001", proposal);
const [belt] = saved.belts;
const [stopper, arm, pallets, part] = saved.groups;
/** The conveyor with one of everything that names something else: a pulley on its belt, a copy, a pin and a hand-over. */
const motion: MotionFile = {
  ...saved,
  belts: [{ ...belt, speed: 200, evidence: "secret-reason" }],
  groups: [
    { ...stopper, pinnedTo: { group: "arm", at: [1, 2, 3] } } as typeof stopper,
    arm,
    { ...pallets, copies: [{ id: "pallet-secret-supplier", name: "secret-copy", at: "Station 1", on: "top" }] } as typeof pallets,
    part,
    { ...arm, id: "secret-pulley", name: "secret-pulley", parts: ["Conveyor/secret-pulley:1"], drivenBy: { belt: "top", diameter: 60 } } as typeof arm,
  ],
  steps: [
    ...saved.steps.map((step, at) => ({
      ...(step.do === "run" ? { ...step, to: "Station 1" } : step),
      why: "secret-reason",
      approved: { by: "secret-person", at: "2026-12-22T09:00:00Z" },
      seeThrough: { parts: [belt.parts[0]], why: "secret-glass", accepted: at === 0 },
    })),
    { id: "secret-off", do: "pass", thing: "pallets", to: "away", start: { after: "s3" }, time: 0.5, by: "you" },
    { id: "secret-back", do: "pass", thing: "pallets", to: "top", at: "Station 1", start: { after: "secret-off" }, time: 0.5, by: "you" },
  ],
};
const look: LookFile = {
  format: 1,
  light: { scene: "lab" },
  materials: { byColour: { "#a9b0b8": { finish: "steel" } }, byPart: { [saved.belts[0].parts[0]]: { finish: "rubber" } } },
  fasteners: { "secret-mark": true },
  // The colour and the factory are what you chose before: the studio shows.
  background: { backdrop: "studio", colour: "#123456", factory: { levels: 2 } },
  views: [{ id: "2026-12-22T09-00-00-secret", name: "Lift", position: [1, 1, 1], target: [0, 0, 0], parts: [saved.groups[0].parts[0]] }],
  tours: [{ id: "secret-film", name: "secret-name", shots: [{ id: "s1", title: "secret-tour", from: [1, 0, 0], move: "push", seconds: 5 }] }],
};
/** The usual choices, without what the main tour hides, but for `change`. */
const chosen = ({ opens = null, leaveOut = "tour", ...change }: Partial<ShareChoices> & { opens?: string | null; leaveOut?: LeaveOut } = {}): Asked => ({ opens, leaveOut, choices: { ...USUAL_SHARE, ...change } });
const machine = (name = "Infeed"): MachineToShare => ({ name, machine: { motion, look }, placement: { up: "z", front: "-y" }, fasteners: ["Conveyor/secret-part:1"] });

const io = async () => {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  return new WebIO().registerExtensions([EXTMeshGPUInstancing, EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
};
/** Where the four corners of a drawing's shape stand: each shape has a number of its own, so it can be found again. */
const corners = (shape: number) => new Int16Array([shape, 0, 0, 0, shape, 1, 0, 0, shape, 0, 1, 0, shape, 0, 0, 1]);
/**
 * A model as Kinemate packs it: one drawing for each entry of `drawings`, a shape of its own, that stands
 * once for each of its paths. All of them share the list that says how the copies are turned.
 */
async function modelOf(drawings: string[][]): Promise<Uint8Array> {
  const model = new Document();
  model.createExtension(KHRMeshQuantization).setRequired(true);
  model.createExtension(EXTMeshoptCompression).setRequired(true);
  const instancing = model.createExtension(EXTMeshGPUInstancing).setRequired(true);
  const buffer = model.createBuffer();
  const list = (type: "SCALAR" | "VEC3" | "VEC4", array: TypedArray, normalized = false) => model.createAccessor("secret-list").setBuffer(buffer).setType(type).setArray(array).setNormalized(normalized);
  const scene = model.createScene("secret-scene");
  const steel = model.createMaterial("secret-steel").setExtras({ note: "secret" });
  const turns = list("VEC4", new Int16Array([0, 1, 2].flatMap(() => [0, 0, 0, 32767])), true);
  drawings.forEach((paths, shape) => {
    const position = list("VEC3", corners(shape + 1).filter((_, at) => at % 4 !== 3));
    const primitive = model.createPrimitive().setAttribute("POSITION", position).setIndices(list("SCALAR", new Uint16Array([0, 1, 2, 0, 2, 3]))).setMaterial(steel);
    const node = model.createNode("secret-part").setMesh(model.createMesh("secret-mesh").addPrimitive(primitive)).setExtras({ paths });
    if (paths.length > 1) {
      const places = list("VEC3", new Float32Array(paths.flatMap((_, at) => [at + 1, 0, 0])));
      node.setExtension(EXTMeshGPUInstancing.EXTENSION_NAME, instancing.createInstancedMesh().setAttribute("TRANSLATION", places).setAttribute("ROTATION", turns));
    }
    scene.addChild(node);
  });
  return (await io()).writeBinary(model);
}
const MODEL = await modelOf([["Conveyor/secret-part:1", "Conveyor/secret-part:2", "Conveyor/secret-part:3"]]);
/** What a model holds, as any program reads it. */
async function read(model: Uint8Array) {
  const root = (await (await io()).readBinary(model)).getRoot();
  const drawings = root.listNodes().map((node) => {
    const copies = node.getExtension<InstancedMesh>(EXTMeshGPUInstancing.EXTENSION_NAME);
    const rows = (kind: string) => copies?.getAttribute(kind) && Array.from({ length: copies.getAttribute(kind)!.getCount() }, (_, at) => copies.getAttribute(kind)!.getElement(at, []));
    const [primitive] = node.getMesh()!.listPrimitives();
    return { paths: node.getExtras().paths as string[], shape: primitive.getAttribute("POSITION")!.getElement(0, [])[0], places: rows("TRANSLATION")?.map(([x]) => x), turns: rows("ROTATION")?.length };
  });
  return { drawings, shapes: root.listMeshes().length, lists: root.listAccessors().length, paints: root.listMaterials().length };
}

/** The model file `bytes` as it stands in a shared one. */
const sharedModel = async (bytes: Uint8Array, ...how: Parameters<typeof modelForSharing> extends [unknown, ...infer Rest] ? Rest : never) => modelForSharing(await openModel(bytes), ...how);

const player: Player = { script: 'document.title = "played";', style: "body { margin: 0 }" };
const whole = async (pieces: AsyncIterable<string>) => {
  let all = "";
  for await (const piece of pieces) all += piece;
  return all;
};
const pageOf = async (shared: MachineToShare, room?: string) => {
  const rename = createRenamer();
  return whole(writePage({ playback: playbackOf(shared, chosen(), rename), model: await sharedModel(MODEL, rename), player: { ...player, ...(room && { room }) } }));
};
/** What stands in the script tag `id`, as the player reads it. */
const tag = (page: string, id: string) => new RegExp(`<script[^>]* id="${id}">([^]*?)</script>`).exec(page)?.[1];

test("a shared file holds nothing the engineer keeps private", async () => {
  const page = await pageOf(machine());
  const model = gunzipSync(Buffer.from(tag(page, "model")!, "base64"));
  for (const word of PRIVATE) {
    expect(page).not.toContain(word);
    expect(model.toString("latin1")).not.toContain(word);
  }
});

test("the player finds the same parts in the model as in the motion, the look and the views", async () => {
  const rename = createRenamer();
  const played = playbackOf(machine(), chosen(), rename);
  expect(played.motion!.belts[0].parts).toEqual(belt.parts.map(rename));
  expect(Object.keys(played.materials!.byPart!)).toEqual([rename(belt.parts[0])]);
  expect(played.views[0].parts).toEqual([rename(stopper.parts[0])]);
  // Only what the engineer accepted turns see-through.
  expect(played.motion!.steps.map((step) => step.glass)).toEqual([[rename(belt.parts[0])], ...motion.steps.slice(1).map(() => undefined)]);
  const model = await read(await sharedModel(MODEL, rename));
  expect(model.drawings[0].paths[0]).toBe(played.hidden[0]);
});

test("the customer sees the engineer's own cycle: everything stands in the same place at every moment", () => {
  const played = playbackOf(machine(), chosen(), createRenamer()).motion!;
  const box: DrawnBox = [[0, 880, 0], [100, 900, 100]];
  const real = placesOf(playedOf(motion), new Map(motion.groups.map(({ id }) => [id, box])));
  const shared = placesOf(played, new Map(played.groups.map(({ id }) => [id, box])));
  expect(shared.cycle).toBe(real.cycle);
  const ids = [...motion.belts, ...motion.groups, ...motion.groups.flatMap((group) => (group.kind === "carried" ? (group.copies ?? []) : []))].map(({ id }) => id);
  const standIns = [...played.belts, ...played.groups, ...played.groups.flatMap((group) => (group.kind === "carried" ? (group.copies ?? []) : []))].map(({ id }) => id);
  const moments = Array.from({ length: 21 }, (_, at) => (at / 20) * real.cycle);
  expect(moments.some((t) => real.at(t).size > 1)).toBe(true);
  for (const t of moments) {
    const [mine, theirs] = [real.at(t), shared.at(t)];
    expect(standIns.map((id) => theirs.get(id))).toEqual(ids.map((id) => mine.get(id)));
  }
});

test("the file holds what you chose, and only that", () => {
  const of = (change: Parameters<typeof chosen>[0]) => playbackOf({ ...machine(), version: "v003" }, chosen(change), createRenamer());
  const usual = of({});
  expect(usual).toMatchObject({ version: "v003", plays: true, watermark: true, grid: false, hidden: [expect.any(String)], views: [{ name: "Lift" }] });
  // Not the colour and the factory of before.
  expect(usual.background).toEqual({ backdrop: "studio" });
  expect(usual).not.toHaveProperty("theme");
  expect(usual.opens).toBeUndefined();
  expect(of({ motion: false }).motion).toBeNull();
  expect(of({ views: false }).views).toEqual([]);
  expect(of({ fasteners: true }).hidden).toEqual([]);
  expect(of({ watermark: false, plays: false, colours: "dark" })).toMatchObject({ watermark: false, plays: false, theme: "dark" });
  const plain = of({ background: "plain" });
  expect(plain.background).toBeUndefined();
  expect(plain.grid).toBe(false);
  // The file can open on a view whose name stays home. A view that is gone counts for nothing.
  const { opens, views } = of({ opens: look.views![0].id, views: false });
  expect(opens).toMatchObject({ position: [1, 1, 1], target: [0, 0, 0] });
  expect(JSON.stringify([opens, views])).not.toContain("Lift");
  expect(of({ opens: "gone" }).opens).toBeUndefined();
});

test("the file is in the visual style of the Look page, or in the one you chose for it", () => {
  const styled = { ...machine(), machine: { motion, look: { ...look, style: { visual: "outline" } } } } as MachineToShare;
  const styleOf = (asked: MachineToShare, change: Parameters<typeof chosen>[0] = {}) => playbackOf(asked, chosen(change), createRenamer()).style;
  expect(styleOf(styled)).toBe("outline");
  expect(styleOf(styled, { style: "realistic" })).toBe("realistic");
  // A ray traced picture is a still, so realistic goes out in its place.
  const traced = { ...machine(), machine: { motion, look: { ...look, style: { visual: "raytraced" } } } } as MachineToShare;
  expect(styleOf(traced)).toBe("realistic");
  // Nobody chose one: the file says nothing, and is shaded.
  expect(styleOf(machine())).toBeUndefined();
});

test("a part has one stand-in whatever you choose, so the open preview can follow each choice", () => {
  const hiddenAs = (change: Parameters<typeof chosen>[0]) => playbackOf(machine(), chosen(change), createRenamer()).hidden;
  expect(hiddenAs({ motion: false, views: false, colours: "light" })).toEqual(hiddenAs({}));
});

test("the machine stands on the floor grid only on the page's own background", () => {
  const plainStage = { ...machine(), machine: { motion, look: { format: 1 } } } as MachineToShare;
  expect(playbackOf(plainStage, chosen(), createRenamer()).grid).toBe(true);
  expect(playbackOf(plainStage, chosen({ background: "plain" }), createRenamer()).grid).toBe(false);
});

test("a renamed part stays inside its sub-assembly, and two parts never get one name", () => {
  const rename = createRenamer();
  const [line, frame, leg, other] = ["Line", "Line/Frame:1", "Line/Frame:1/Leg:2", "Line/Frame:10"].map(rename);
  expect(leg.startsWith(`${frame}/`)).toBe(true);
  expect(frame.startsWith(`${line}/`)).toBe(true);
  expect(other).not.toBe(frame);
  expect(rename("Line/Frame:1/Leg:2")).toBe(leg);
});

test("the model stays whole, its shapes untouched", async () => {
  const [before, after] = [await read(MODEL), await read(await sharedModel(MODEL, (path) => path))];
  expect(after).toEqual(before);
});

test("the fasteners you leave out are gone from the file, shape, paint and place", async () => {
  const rename = createRenamer();
  const model = await modelOf([["Frame:1"], ["Bolt:1"], ["Washer:1", "Pallet:1/Washer:2", "Washer:3"], ["Nut:1", "Nut:2"]]);
  const gone = ["Bolt:1", "Washer:1", "Washer:3", "Nut:1", "Nut:2"];
  const left = await read(await sharedModel(model, rename, (path) => gone.includes(path)));
  expect(left.drawings).toEqual([
    { paths: [rename("Frame:1")], shape: 1, places: undefined, turns: undefined },
    // Two of its three copies went, with where they stood. The other stands where it was.
    { paths: [rename("Pallet:1/Washer:2")], shape: 3, places: [2], turns: 1 },
  ]);
  // Two shapes with two lists each, and the two lists of the copy.
  expect(left).toMatchObject({ shapes: 2, lists: 6, paints: 1 });
});

test("a drawing keeps its copies when another one loses some, though both are turned by one list", async () => {
  const model = await modelOf([["Bolt:1", "Bolt:2", "Bolt:3"], ["Leg:1", "Leg:2", "Leg:3"]]);
  const { drawings } = await read(await sharedModel(model, (path) => path, (path) => path === "Bolt:2"));
  expect(drawings).toMatchObject([{ places: [1, 3], turns: 2 }, { places: [1, 2, 3], turns: 3 }]);
});

test("a model that is something else fails", async () => {
  await expect(openModel(Buffer.alloc(40))).rejects.toThrow();
});

/** A folder with a player in it, as `share-player/build.mjs` fills one. */
function playerFolder(): string {
  const folder = mkdtempSync(path.join(tmpdir(), "kinemate-player-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(path.join(folder, "player.js"), player.script);
  writeFileSync(path.join(folder, "player.css"), player.style);
  return folder;
}

/** The page of a machine as it is written, read back: what the player gets, and what is in its model. */
async function written(machine: MachineToShare, model: Uint8Array, change: Parameters<typeof chosen>[0] = {}, preview = false) {
  const page = await whole(await shareMachine({ machine, model, asked: chosen(change), player: playerFolder(), preview }));
  const bytes = gunzipSync(Buffer.from(tag(page, "model")!, "base64"));
  return { playback: Playback.parse(JSON.parse(tag(page, "playback")!)), bytes, ...(await read(bytes)) };
}

test("a preview holds every part and hides what you left out, so each choice can show without a new page", async () => {
  const model = await modelOf([["Frame:1"], ["Bolt:1"]]);
  const shared: MachineToShare = { name: "Frame", machine: { motion: null, look: { format: 1, light: { scene: "studio" } } }, placement: { up: "z", front: "-y" }, fasteners: ["Bolt:1"] };
  const [file, preview] = [await written(shared, model), await written(shared, model, {}, true)];
  // In the file there is nothing left to hide, and nothing that says so.
  expect([file.drawings.length, file.playback.hidden]).toEqual([1, []]);
  expect(preview.drawings[1].paths).toEqual(preview.playback.hidden);
  const paths = await pathsIn(model);
  expect(preview.playback).toEqual(previewPlayback(shared, paths, chosen()));
  // Also a part that nothing named when the page opened.
  const later = previewPlayback(shared, paths, chosen({ leaveOut: ["Frame:1"], fasteners: true }));
  expect(later.hidden).toEqual(preview.drawings[0].paths);
});

/** Every part of the line below, one shape to a list. A shape stands as many metres along the line as its number says. */
const LINE = [["Line/Belt:1"], ["Line/Pallet:1/Plate:1"], ["Line/Guard:1/Door:1"], ["Line/Guard:1/Post:1", "Line/Guard:1/Post:2", "Line/Post:3"], ["Line/Pallet:1/Cover:1"], ["Line/Pallet:1/Bolt:1"], ["Line/Pusher:1"]];
/** A belt that carries a pallet to a station, and a pusher beside it. */
const lineMotion: MotionFile = {
  ...EMPTY_MOTION,
  belts: [{ id: "belt", name: "Belt", parts: ["Line/Belt:1"], direction: [1, 0, 0], surface: 0, evidence: "Seen", sure: "high" }],
  groups: [
    { id: "pallet", name: "Pallet", kind: "carried", parts: ["Line/Pallet:1"], on: "belt", evidence: "Seen", sure: "high" },
    { id: "pusher", name: "Pusher", kind: "slide", parts: ["Line/Pusher:1"], axis: [0, 1, 0], travel: 50, modelledAt: 0, evidence: "Seen", sure: "high" },
  ],
  stations: [{ name: "Stop", at: [9000, 500, 500] }],
  steps: [
    { id: "run", do: "run", belt: "belt", start: { first: true }, time: 2, by: "you", seeThrough: { parts: ["Line/Pallet:1/Cover:1"], why: "Seen", accepted: true } },
    { id: "push", do: "move", group: "pusher", to: 50, profile: "smooth", start: { after: "run" }, time: 1, by: "you" },
  ],
};
const [guard, cover, pusher] = ["Line/Guard:1", "Line/Pallet:1/Cover:1", "Line/Pusher:1"];
const view = (name: string, parts: string[]) => ({ id: name, name, position: [1, 1, 1], target: [0, 0, 0], parts }) satisfies NonNullable<LookFile["views"]>[number];
/** That line, whose main tour hides `hides`. One shot of it hides and shows other parts, and so does another tour: none of that counts for a file. */
const line = (hides: string[] = [guard, cover, pusher]): MachineToShare => ({
  name: "Line",
  machine: {
    motion: lineMotion,
    look: {
      format: 1,
      materials: { byPart: { [`${guard}/Door:1`]: { finish: "steel" }, "Line/Belt:1": { finish: "rubber" } } },
      views: [view("Pallet", [cover, "Line/Pallet:1/Plate:1"]), view("Guard", [guard])],
      tours: [
        { id: "main", hides, shots: [{ id: "s1", title: "Door", from: [1, 0, 0], move: "push", seconds: 5, hides: ["Line/Belt:1"], shows: [`${guard}/Door:1`] }] },
        { id: "other", hides: ["Line/Post:3"] },
      ],
    },
  },
  placement: { up: "z", front: "-y" },
  fasteners: ["Line/Pallet:1/Bolt:1"],
});

test("what the main tour hides is not in the file: no shape, no place, no copy and no code. With nothing left out it is, and shows", async () => {
  const model = await modelOf(LINE);
  const all = await written(line(), model, { leaveOut: [], fasteners: true });
  expect(all.drawings.map(({ shape }) => shape)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  expect(all.playback.hidden).toEqual([]);
  /** The code of each part, the same in every file of this line. */
  const codes = new Map(all.drawings.flatMap(({ paths }, at) => paths.map((code, copy) => [LINE[at][copy], code] as const)));

  const file = await written(line(), model);
  // Of the three posts, the one outside the guard stays where it stood.
  expect(file.drawings.map(({ shape, places }) => [shape, places])).toEqual([[1, undefined], [2, undefined], [4, [3]]]);
  // Each shape with its two lists, and the two lists of the copy that is left.
  expect(file).toMatchObject({ shapes: 3, lists: 8 });
  const left = ["Line/Belt:1", "Line/Pallet:1/Plate:1", "Line/Post:3"];
  expect(file.drawings.flatMap(({ paths }) => paths)).toEqual(left.map((path) => codes.get(path)));
  const said = JSON.stringify(file.playback);
  for (const [path, code] of codes) if (!left.includes(path)) expect(said, path).not.toContain(`"${code}"`);
  expect(said).not.toContain(`"${codes.get(`${guard}/Door:1`)!.replace(/\/[^/]+$/, "")}"`);
  expect(file.playback.hidden).toEqual([]);

  // The fasteners and the rest are two choices.
  expect((await written(line(), model, { fasteners: true })).drawings.map(({ shape }) => shape)).toEqual([1, 2, 4, 6]);
  expect((await written(line(), model, { leaveOut: [] })).drawings.map(({ shape }) => shape)).toEqual([1, 2, 3, 4, 5, 7]);
});

test("the parts you name stay out in place of those of the tour, also of a machine that never had a motion", async () => {
  const model = await modelOf(LINE);
  const still: MachineToShare = { ...line(), machine: { motion: null, look: { format: 1 } } };
  // A sub-assembly takes all in it along. A path the machine no longer has counts for nothing.
  const leaveOut = ["Line/Pallet:1", "Line/Post:3", "Line/Gone:1"];
  for (const machine of [line(), still]) {
    const { drawings, playback } = await written(machine, model, { leaveOut, fasteners: true });
    expect(drawings.map(({ shape, places }) => [shape, places])).toEqual([[1, undefined], [3, undefined], [4, [1, 2]], [7, undefined]]);
    expect(playback.hidden).toEqual([]);
  }
  // Until you choose, a machine with no tour of its own goes out whole.
  expect((await written(still, model, { fasteners: true })).drawings).toHaveLength(LINE.length);
});

test("everything moves and stops as it did, though the thing that rides is smaller in the file", async () => {
  const model = await modelOf(LINE);
  /** Where the things of `motion` stand as its cycle plays, by the sizes of the parts the file `bytes` holds. */
  const standing = async (motion: PlayedMotion, bytes: Uint8Array, sizes = true) => {
    const parts = partsOf(await openModel(bytes));
    const boxes = new Map(motion.groups.flatMap((group) => [(sizes && group.box) || boxAround(group.parts, parts)].flatMap((box) => (box ? [[group.id, box] as const] : []))));
    const places = placesOf(motion, boxes);
    return [0, 0.5, 1, 1.5, 2, 2.5, 3].map((t) => motion.groups.map(({ id }) => places.at(t).get(id)));
  };
  const real = await standing(playedOf(lineMotion), model);
  // The pallet's middle, 4 m along with its cover and its bolt, goes to the station at 9 m.
  expect(real.at(-1)![0]!.move[3]).toBe(5000);
  for (const choices of [{}, { leaveOut: [] }]) {
    const { playback, bytes } = await written(line(), model, choices);
    expect(await standing(playback.motion!, bytes)).toEqual(real);
    // By what is in the file alone it would stop at another place.
    expect(await standing(playback.motion!, bytes, false)).not.toEqual(real);
  }
  // The cover sits within the size of the rest once the bolt is there: then the file needs to say nothing of it.
  const bolted = await written(line(), model, { fasteners: true });
  expect(bolted.playback.motion!.groups[0].box).toBeUndefined();
  expect(await standing(bolted.playback.motion!, bolted.bytes)).toEqual(real);
  // Nor of the pusher, though none of it is there: its size moves nothing.
  const { groups, belts } = (await written(line(), model)).playback.motion!;
  expect(groups.map(({ parts, box }) => [parts.length, box])).toEqual([[1, [[2000, 0, 0], [6000, 1000, 1000]]], [0, undefined]]);
  expect(belts[0].parts).toHaveLength(1);
});

test("views, colours and see-through parts name no part that stays out, and the file still opens on its view", async () => {
  const { playback, drawings } = await written(line(), await modelOf(LINE), { opens: "Guard" });
  const [[belt], [plate]] = drawings.map(({ paths }) => paths);
  expect(playback.views).toMatchObject([{ name: "Pallet", parts: [plate] }, { name: "Guard", position: [1, 1, 1] }]);
  expect([playback.views[1].parts, playback.opens!.parts]).toEqual([undefined, undefined]);
  expect(playback.opens).toMatchObject({ position: [1, 1, 1], target: [0, 0, 0] });
  expect(playback.materials).toEqual({ byPart: { [belt]: { finish: "rubber" } } });
  expect(playback.motion!.steps.map(({ glass }) => glass)).toEqual([undefined, undefined]);
});

test("says when nothing would be left for a file", async () => {
  const paths = await pathsIn(await modelOf(LINE));
  expect(leavesNothing(line([guard]), paths, chosen())).toBe(false);
  expect(leavesNothing(line(["Line"]), paths, chosen())).toBe(true);
  expect(leavesNothing(line(["Line"]), paths, chosen({ leaveOut: [] }))).toBe(false);
  // Everything but the bolt: the fasteners stay out by themselves.
  expect(leavesNothing(line(), paths, chosen({ leaveOut: paths.filter((path) => !path.includes("Bolt")) }))).toBe(true);
});

test("the size is the size of the whole page, in bytes", async () => {
  const rename = createRenamer();
  const model = await sharedModel(MODEL, rename);
  const make = () => writePage({ playback: playbackOf(machine("Förderer"), chosen(), rename), model, player });
  expect(await sizeOf(make())).toBe(Buffer.byteLength(await whole(make())));
});

test("the page is light or dark before the player starts, so it never blinks", async () => {
  const rename = createRenamer();
  const make = (colours: ShareChoices["colours"]) => whole(writePage({ playback: playbackOf(machine(), chosen({ colours }), rename), model: MODEL, player }));
  expect(await make("dark")).toContain('data-theme="dark"');
  expect(await make("own")).toContain('data-theme="system"');
});

test("a program that opens the page but runs nothing of it still shows what to do, in every language Kinemate speaks", async () => {
  const page = await pageOf(machine());
  const lines = [.../<noscript>(.*?)<\/noscript>/.exec(page)![1].matchAll(/<p lang="([^"]+)">([^<]+)<\/p>/g)];
  expect(lines.map(([, language]) => language)).toEqual(spokenLanguages().map(({ id }) => id));
  expect(lines[0][2]).toBe("Open this file in a browser to see the machine move.");
});

test("a name with markup in it stands as text", async () => {
  const name = '</script><script>alert("x")</script>';
  const page = await pageOf(machine(name));
  expect(page).not.toContain("<script>alert");
  expect(page).not.toContain("</title><");
  expect(Playback.parse(JSON.parse(tag(page, "playback")!)).name).toBe(name);
});

test("the page may run only its own player, and load nothing from anywhere", async () => {
  const page = await pageOf(machine());
  const policy = /Content-Security-Policy" content="([^"]+)"/.exec(page)![1];
  expect(policy).toContain("default-src 'none'");
  expect(policy).not.toMatch(/https?:|unsafe-inline|\*/);
  expect(page).not.toMatch(/(src|href)=/);
});

test("the photo of the room goes along only when there is one", async () => {
  expect(tag(await pageOf(machine()), "room")).toBeUndefined();
  expect(JSON.parse(tag(await pageOf(machine(), "data:image/exr;base64,AAAA"), "room")!)).toBe("data:image/exr;base64,AAAA");
});

test("a machine with no motion and nothing chosen is shared too", async () => {
  const page = await pageOf({ name: "Frame", machine: { motion: null, look: { format: 1 } }, placement: { up: "y", front: "+z" }, fasteners: [] });
  expect(Playback.parse(JSON.parse(tag(page, "playback")!))).toEqual({ format: 1, name: "Frame", placement: { up: "y", front: "+z" }, motion: null, plays: true, grid: true, views: [], hidden: [], watermark: true });
});

test("a video keeps every id, so the builder's tour finds its steps, and its views stay the same from version to version", () => {
  const film = filmPlayback(machine(), chosen({ motion: false, views: false }));
  expect(film.motion).toEqual(playedOf(motion));
  expect(film.views).toEqual(look.views);
  expect(Playback.parse(film)).toEqual(film);
});

const { format: _format, steps, target: _target, ...things } = motion;
/** The machine with a second cycle that has one step and a tour of its own, and a third with no name. */
const several: MachineToShare = {
  ...machine(),
  machine: {
    motion: { format: 2, ...things, cycles: [{ id: "c1", name: "Normal", steps }, { id: "c2", name: "Scrap", steps: steps.slice(0, 1) }, { id: "secret-c3", steps: [] }] },
    look: { ...look, format: 2, tours: [...look.tours!, { id: "secret-two", cycle: "c2", hides: ["Conveyor/secret-part:1"] }] },
  },
};
const played = (asked: Partial<Asked> = {}) => playbackOf(several, { ...chosen(), ...asked }, createRenamer());

test("a file holds every cycle by its name, each as the file with that one alone has it", () => {
  const all = played();
  expect(Playback.parse(all)).toEqual(all);
  expect(all.cycles?.map(({ name }) => name)).toEqual(["Normal", "Scrap", "Cycle 3"]);
  expect(all.motion).toEqual(playbackOf(machine(), chosen(), createRenamer()).motion);
  expect(all.cycles![0]!.steps).toEqual(all.motion!.steps);
  for (const [at, cycle] of ["c1", "c2", "secret-c3"].entries()) expect(played({ cycle }).motion!.steps).toHaveLength(all.cycles![at]!.steps.length);
});

/** What the file with cycle `cycle` alone has to play, with the parts under their own paths. */
const alone = (cycle: string) => playbackOf(several, { ...chosen(), cycle }, (path) => path).motion!;

test("a file with one cycle has only the belts and groups it needs, and plays it as before", () => {
  const box: DrawnBox = [[0, 880, 0], [100, 900, 100]];
  const placesIn = (motion: PlayedMotion) => {
    const places = placesOf(motion, new Map(motion.groups.map(({ id }) => [id, box])));
    return [0, 0.3, 0.7, 1].map((share) => new Map([...motion.belts, ...motion.groups].map(({ id, parts }) => [parts.join(), places.at(places.cycle * share).get(id) ?? { move: STILL, shown: 1 }])));
  };
  // The second one only runs the belt: the pallet, the part on it and the pulley go along, and the stopper and the arm move in the others alone.
  const needed = { c1: [belt, ...motion.groups], c2: [belt, pallets, part, motion.groups[4]], "secret-c3": [belt, pallets, part] };
  for (const [cycle, things] of Object.entries(needed)) {
    const { belts, groups } = alone(cycle);
    expect([...belts, ...groups].map(({ parts }) => parts)).toEqual(things.map(({ parts }) => parts));
    const whole = placesIn(playedOf(cycleOf(several.machine.motion!, cycle)!));
    placesIn(alone(cycle)).forEach((places, at) => {
      // What stays out of the file stands as it is drawn.
      for (const [parts, place] of whole[at]!) expect(place).toEqual(places.get(parts) ?? { move: STILL, shown: 1 });
    });
  }
});

test("the finished file of one cycle holds no name, no way and no stroke of what only the others move", async () => {
  const model = await modelOf([...motion.belts, ...motion.groups].map(({ parts }) => parts));
  const { format: _, steps, ...rest } = motion;
  const named: MachineToShare = { ...several, machine: { look: { ...look, light: { scene: "studio" } }, motion: { ...rest, format: 2, cycles: [{ id: "c1", name: "Normal", steps }, { id: "c2", name: "Scrap", steps: steps.slice(0, 1) }] } } };
  const page = await whole(await shareMachine({ machine: named, model, asked: { ...chosen(), cycle: "c2" }, player: playerFolder() }));
  const { motion: moves } = Playback.parse(JSON.parse(tag(page, "playback")!));
  expect(moves!.groups.map(({ kind }) => kind)).toEqual(["carried", "carried", "turn"]);
  for (const word of [...PRIVATE, "Normal", "Scrap", "Arm", '"slide"', "pinnedTo"]) expect(page).not.toContain(word);
  const everything = await whole(await shareMachine({ machine: named, model, asked: chosen(), player: playerFolder() }));
  for (const word of ["Normal", "Scrap", '"slide"', "pinnedTo"]) expect(everything).toContain(word);
});

test("a file with one cycle says nothing of the others", () => {
  for (const one of [played({ cycle: "c2" }), filmPlayback(several, { ...chosen(), cycle: "c2" })]) {
    expect(one.cycles).toBeUndefined();
    expect(one.motion!.steps).toHaveLength(1);
    for (const word of ["Normal", "Scrap"]) expect(JSON.stringify(one)).not.toContain(word);
  }
  expect(played({ choices: { ...USUAL_SHARE, motion: false } })).toMatchObject({ motion: null });
  expect(played({ choices: { ...USUAL_SHARE, motion: false } }).cycles).toBeUndefined();
  for (const word of PRIVATE) expect(JSON.stringify(played())).not.toContain(word);
});

test("a chosen cycle that is gone lets no other one out in its place", () => {
  const gone = { ...chosen(), cycle: "gone" };
  expect([cycleGone(several, gone), cycleGone(several, { cycle: "c2" }), cycleGone(several, {})]).toEqual([true, false, false]);
  for (const one of [playbackOf(several, gone, createRenamer()), filmPlayback(several, gone)]) {
    expect(one).toMatchObject({ motion: null });
    for (const word of ["Normal", "Scrap", "Cycle 3"]) expect(JSON.stringify(one)).not.toContain(word);
  }
});

test("what the main tour hides is that of the cycle that goes out", () => {
  const fasteners = { ...USUAL_SHARE, fasteners: true };
  expect(leftOut(several, { ...chosen(), choices: fasteners })).toEqual([]);
  expect(leftOut(several, { ...chosen(), choices: fasteners, cycle: "c2" })).toEqual(["Conveyor/secret-part:1"]);
});
