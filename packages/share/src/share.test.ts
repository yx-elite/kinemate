import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { type DrawnBox, type LookFile, mergeProposal, type MotionFile, placesOf, Playback, playedOf, Proposal, type ShareChoices, USUAL_SHARE } from "@kinemate/schema";
import { spokenLanguages } from "@kinemate/words";
import { Document, type TypedArray, WebIO } from "@gltf-transform/core";
import { EXTMeshGPUInstancing, EXTMeshoptCompression, type InstancedMesh, KHRMeshQuantization } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { expect, onTestFinished, test } from "vitest";
import { modelForSharing } from "./model.ts";
import { type Player, sizeOf, writePage } from "./page.ts";
import { type Asked, leftOut, type MachineToShare, playbackOf } from "./playback.ts";
import { createRenamer } from "./renamer.ts";
import { filmPlayback, previewPlayback, shareMachine } from "./share.ts";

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
/** The usual choices, but for `change`. */
const chosen = ({ opens = null, ...change }: Partial<ShareChoices> & { opens?: string | null } = {}): Asked => ({ opens, choices: { ...USUAL_SHARE, ...change } });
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

const player: Player = { script: 'document.title = "played";', style: "body { margin: 0 }" };
const whole = async (pieces: AsyncIterable<string>) => {
  let all = "";
  for await (const piece of pieces) all += piece;
  return all;
};
const pageOf = async (shared: MachineToShare, room?: string) => {
  const rename = createRenamer();
  return whole(writePage({ playback: playbackOf(shared, chosen(), rename), model: await modelForSharing(MODEL, rename), player: { ...player, ...(room && { room }) } }));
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
  const model = await read(await modelForSharing(MODEL, rename));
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
  const [before, after] = [await read(MODEL), await read(await modelForSharing(MODEL, (path) => path))];
  expect(after).toEqual(before);
});

test("the fasteners you leave out are gone from the file, shape, paint and place", async () => {
  const rename = createRenamer();
  const model = await modelOf([["Frame:1"], ["Bolt:1"], ["Washer:1", "Pallet:1/Washer:2", "Washer:3"], ["Nut:1", "Nut:2"]]);
  const gone = ["Bolt:1", "Washer:1", "Washer:3", "Nut:1", "Nut:2"];
  const left = await read(await modelForSharing(model, rename, (path) => gone.includes(path)));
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
  const { drawings } = await read(await modelForSharing(model, (path) => path, (path) => path === "Bolt:2"));
  expect(drawings).toMatchObject([{ places: [1, 3], turns: 2 }, { places: [1, 2, 3], turns: 3 }]);
});

test("a model that is something else fails", async () => {
  await expect(modelForSharing(Buffer.alloc(40), createRenamer())).rejects.toThrow();
});

/** A folder with a player in it, as `share-player/build.mjs` fills one. */
function playerFolder(): string {
  const folder = mkdtempSync(path.join(tmpdir(), "kinemate-player-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(path.join(folder, "player.js"), player.script);
  writeFileSync(path.join(folder, "player.css"), player.style);
  return folder;
}

test("a preview holds every part and hides what you left out, so each choice can show without a new page", async () => {
  const model = await modelOf([["Frame:1"], ["Bolt:1"]]);
  const shared: MachineToShare = { name: "Frame", machine: { motion: null, look: { format: 1, light: { scene: "studio" } } }, placement: { up: "z", front: "-y" }, fasteners: ["Bolt:1"] };
  const make = async (preview: boolean) => {
    const page = await whole(await shareMachine({ machine: shared, model, asked: chosen(), player: playerFolder(), preview }));
    return { playback: Playback.parse(JSON.parse(tag(page, "playback")!)), model: await read(gunzipSync(Buffer.from(tag(page, "model")!, "base64"))) };
  };
  const [file, preview] = [await make(false), await make(true)];
  // In the file there is nothing left to hide, and nothing that says so.
  expect([file.model.drawings.length, file.playback.hidden]).toEqual([1, []]);
  expect(preview.model.drawings[1].paths).toEqual(preview.playback.hidden);
  expect(preview.playback).toEqual(previewPlayback(shared, chosen()));
});

test("a fastener on something that moves stays in, hidden: where the thing stops is read from its size", () => {
  const onPallet = `${pallets.parts[0]}/Bolt:1`;
  const shared = { ...machine(), fasteners: ["Conveyor/Bolt:1", onPallet] };
  const gone = (choices: Partial<ShareChoices>) => shared.fasteners.filter(leftOut(shared, { ...USUAL_SHARE, ...choices }));
  expect(gone({})).toEqual(["Conveyor/Bolt:1"]);
  expect(gone({ motion: false })).toEqual(shared.fasteners);
  expect(gone({ fasteners: true })).toEqual([]);
  expect(playbackOf(shared, chosen(), createRenamer()).hidden).toHaveLength(2);
});

test("the size is the size of the whole page, in bytes", async () => {
  const rename = createRenamer();
  const model = await modelForSharing(MODEL, rename);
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
