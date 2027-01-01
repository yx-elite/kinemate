import { stageCompare } from "@kinemate/design/tokens";
import type { PartChanges } from "@kinemate/schema";
import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, SRGBColorSpace } from "three";
import { describe, expect, it } from "vitest";
import { changesOf, colourChanges, type CompareKind, createClay, takeApart, throughAll } from "./compare-parts.ts";

const changes: PartChanges = { moved: [["Line/Stop:1", "Line/Stop:2"]], reshaped: [["Line/Tray 300:1", "Line/Tray 400:1"]], added: ["Line/Guard:1"], removed: ["Line/Lamp:1"] };

/** The newer file: a frame that is the same, a stop that moved, drawn as a copy of one that didn't, a new tray and a new guard. */
function model() {
  const box = new BoxGeometry();
  const grey = new MeshStandardMaterial();
  const once = (part: string) => Object.assign(new Mesh(box, grey), { userData: { part } });
  const stops = new InstancedMesh(box, grey, 2);
  stops.userData = { paths: ["Line/Stop:1", "Line/Stop:2"] };
  [0, 3].forEach((x, copy) => stops.setMatrixAt(copy, new Matrix4().makeTranslation(x, 0, 0)));
  return new Group().add(once("Line/Frame:1"), stops, once("Line/Tray 400:1"), once("Line/Guard:1"));
}

const after = changesOf("after", changes);
/** The newer file on a dark stage, with the colour of each changed part. */
function coloured(options: { chosen?: ReadonlySet<string>; only?: CompareKind } = {}) {
  const clay = createClay(true);
  const parts = takeApart(model(), after, clay, true);
  colourChanges(parts.changed, after, { chosen: null, only: null, dark: true, ...options });
  const colours = new Map<string, Color>();
  for (const drawn of parts.changed.children as InstancedMesh[]) (drawn.userData.paths as string[]).forEach((path, copy) => colours.set(path, new Color().fromArray(drawn.instanceColor!.array, copy * 3)));
  return { parts, clay, of: (path: string) => colours.get(path)! };
}
const tone = (colour: Color) => colour.getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
const full = (kind: CompareKind) => new Color(stageCompare[kind]);

describe("changesOf", () => {
  it("knows each part by its path in its own file", () => {
    expect(Object.fromEntries(changesOf("before", changes))).toEqual({ "Line/Stop:1": "moved", "Line/Tray 300:1": "reshaped", "Line/Lamp:1": "removed" });
    expect(Object.fromEntries(after)).toEqual({ "Line/Stop:2": "moved", "Line/Tray 400:1": "reshaped", "Line/Guard:1": "added" });
  });
});

describe("takeApart", () => {
  it("draws what is the same apart from what changed, also when both are copies of one part", () => {
    const { parts } = coloured();
    const paths = (group: Group) => group.children.flatMap(({ userData }) => userData.paths as string[]).sort();
    expect(paths(parts.same)).toEqual(["Line/Frame:1", "Line/Stop:1"]);
    expect(paths(parts.changed)).toEqual(["Line/Guard:1", "Line/Stop:2", "Line/Tray 400:1"]);
  });
});

describe("glass", () => {
  const glass = { byPart: { "Line/Frame:1": { finish: "glass" }, "Line/Guard:1": { finish: "glass" } } } as const;
  /** The newer file with a frame and a new guard of glass, by the path of its parts. */
  const drawn = () => {
    // Each of them has a shape of its own: a choice goes to every copy of a shape.
    const machine = model();
    for (const mesh of machine.children as Mesh[]) mesh.geometry = mesh.geometry.clone();
    const clay = createClay(true);
    const parts = takeApart(machine, after, clay, true, glass);
    const by = (path: string) => [...parts.same.children, ...parts.changed.children].find(({ userData }) => (userData.paths as string[]).includes(path)) as InstancedMesh;
    return { clay, parts, by };
  };

  it("is see-through here too, casts no shadow and hides nothing behind it", () => {
    const { by } = drawn();
    for (const path of ["Line/Frame:1", "Line/Guard:1"]) {
      const { material, castShadow } = by(path);
      expect([path, castShadow, (material as MeshStandardMaterial).transparent, (material as MeshStandardMaterial).depthWrite]).toEqual([path, false, true, false]);
      expect((material as MeshStandardMaterial).opacity).toBeLessThan(0.5);
    }
    expect((by("Line/Tray 400:1").material as MeshStandardMaterial).transparent).toBe(false);
  });

  it("is so by its CAD colour as well, when nobody chose", () => {
    const machine = model();
    (machine.children[0] as Mesh).material = new MeshStandardMaterial({ transparent: true, opacity: 0.3 });
    const { same } = takeApart(machine, after, createClay(true), true);
    expect(same.children.map(({ userData }) => userData.pane)).toEqual([true, false]);
  });
});

describe("colourChanges", () => {
  it("shows every change pale in its own hue while nothing is chosen", () => {
    const { of } = coloured();
    for (const [path, kind] of after) {
      expect(tone(of(path)).h, path).toBeCloseTo(tone(full(kind)).h, 2);
      expect(tone(of(path)).s, path).toBeLessThan(tone(full(kind)).s * 0.7);
    }
  });

  it("gives the chosen one its full colour, and makes the others paler still", () => {
    const { of } = coloured({ chosen: new Set(["Line/Stop:2"]) });
    expect(of("Line/Stop:2").getHexString()).toBe(full("moved").getHexString());
    const guard = tone(of("Line/Guard:1")).s;
    expect(guard).toBeLessThan(tone(coloured().of("Line/Guard:1")).s);
    expect(guard).toBeGreaterThan(0.1);
  });

  it("leaves one kind in colour, and makes the others look like what is the same", () => {
    const { of } = coloured({ only: "added" });
    const clay = new Color(stageCompare.clay.dark).getHexString();
    expect(["Line/Stop:2", "Line/Tray 400:1"].map((path) => of(path).getHexString())).toEqual([clay, clay]);
    expect(of("Line/Guard:1").getHexString()).toBe(coloured().of("Line/Guard:1").getHexString());
  });
});

describe("throughAll", () => {
  it("draws only the chosen parts once more, and nothing when none of them changed", () => {
    const { parts, clay } = coloured();
    const through = throughAll(parts.changed, new Set(["Line/Stop:2"]), after, clay)!;
    // Once where it shows anyway, and once behind what stands in front of it.
    expect(through.children.map((drawn) => (drawn as InstancedMesh).count)).toEqual([1, 1]);
    expect(throughAll(parts.changed, new Set(["Line/Frame:1"]), after, clay)).toBeNull();
  });

  it("is only a hint of all that changed while nothing is chosen", () => {
    const { parts, clay } = coloured();
    const hidden = (faint: boolean) => (throughAll(parts.changed, new Set(after.keys()), after, clay, faint)!.children.at(-1) as InstancedMesh).material as MeshStandardMaterial;
    expect(hidden(true).opacity).toBeLessThan(hidden(false).opacity);
  });
});
