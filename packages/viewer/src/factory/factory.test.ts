import { stageFactory } from "@kinemate/design/tokens";
import { FACTORY_DEFAULTS, type FactoryLayout, type FactorySide } from "@kinemate/schema";
import { Box3, Color, InstancedMesh, type Material, Matrix4, Mesh, type MeshStandardMaterial, type Object3D, Raycaster, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { createFactory } from "./factory.ts";
import { LAMPS } from "./hall.ts";

// The tests run without a browser, so plain pictures stand in for the ones drawn on a canvas. Each
// still tells its material apart: the shutter picture is on the roller doors only.
const pictures = vi.hoisted(() => ({}) as Record<string, unknown>);
vi.mock("./textures.ts", async (importOriginal) => {
  const { Texture } = await import("three");
  for (const name of ["concrete", "ribs", "slots", "mesh", "carton", "wood", "shutter", "stripes", "warning", "arrows", "profile", "pegboard", "parts"]) pictures[name] = new Texture();
  return { ...(await importOriginal<object>()), createPatterns: () => ({ ...pictures, dispose() {} }) };
});

/** Which way each side lies from the middle. */
const OUT: Record<FactorySide, Vector3> = { left: new Vector3(-1, 0, 0), right: new Vector3(1, 0, 0), back: new Vector3(0, 1, 0), front: new Vector3(0, -1, 0) };
const SIDES = Object.keys(OUT) as FactorySide[];
/** Which way runs along each side's wall. */
const alongOf = (side: FactorySide) => new Vector3(Math.abs(OUT[side].y), Math.abs(OUT[side].x), 0);

/** A factory built around a 2 m square machine, laid out as the defaults with `change`. */
function built(change: Partial<FactoryLayout> = {}) {
  const factory = createFactory();
  factory.show({ ...FACTORY_DEFAULTS, ...change, zones: { ...FACTORY_DEFAULTS.zones, ...change.zones } });
  factory.place(new Vector3(-1, -1, 0), new Vector3(1, 1, 0));
  return factory;
}

/** Every drawing in `group` whose material shows `picture`, or is `colour`. */
function drawn(group: Object3D, look: { picture?: unknown; colour?: string }) {
  const found: Mesh[] = [];
  group.traverse((piece) => {
    if (!(piece instanceof Mesh) || Array.isArray(piece.material)) return;
    const { map, color } = piece.material as { map?: unknown; color?: Color };
    if (look.picture ? map === look.picture : color?.equals(new Color(look.colour))) found.push(piece);
  });
  return found;
}

/** Where each copy of `mesh` stands and what it covers, as it shows now. */
function copies(mesh: Mesh) {
  mesh.geometry.computeBoundingBox();
  const count = mesh instanceof InstancedMesh ? mesh.count : 1;
  return Array.from({ length: count }, (_, at) => {
    const place = new Matrix4();
    if (mesh instanceof InstancedMesh) mesh.getMatrixAt(at, place);
    return { place, box: mesh.geometry.boundingBox!.clone().applyMatrix4(place) };
  });
}

/** The roller doors: where each stands, and which way its face looks. */
function doors(group: Object3D) {
  return drawn(group, { picture: pictures.shutter })
    .flatMap(copies)
    // A copy that stepped aside is shrunk to nothing.
    .filter(({ place }) => place.determinant() !== 0)
    .map(({ place }) => ({ at: new Vector3().setFromMatrixPosition(place), facing: new Vector3(0, 1, 0).transformDirection(place) }));
}

/** How far the hall's walls stand from the middle. */
const wallsOf = (group: Object3D) => new Box3().setFromObject(drawn(group, { picture: pictures.ribs })[0]);

/** How far `side`'s wall stands from the middle, and how far it runs each way along it. */
function wallOn(group: Object3D, side: FactorySide) {
  const walls = wallsOf(group);
  return { out: walls.max.dot(OUT[side].clone().max(new Vector3())) + walls.min.dot(OUT[side].clone().min(new Vector3())), half: walls.max.dot(alongOf(side)) };
}

/**
 * Where `side`'s wall is open `z` metres up: from where to where along it a look out from just
 * inside the hall sees no wall facing it. Undefined when it is closed all along.
 */
function openingIn(group: Object3D, side: FactorySide, z: number) {
  group.updateMatrixWorld(true);
  const walls = drawn(group, { picture: pictures.ribs });
  const { out, half } = wallOn(group, side);
  const open: number[] = [];
  for (let along = -half + 0.05; along < half; along += 0.1) {
    const from = alongOf(side).multiplyScalar(along).addScaledVector(OUT[side], out - 1).setZ(z);
    if (new Raycaster(from, OUT[side], 0, 2).intersectObjects(walls).length === 0) open.push(along);
  }
  return open.length ? { from: Math.min(...open), to: Math.max(...open) } : undefined;
}

/** Where the steel columns in `side`'s wall stand along it. */
function columnsIn(group: Object3D, side: FactorySide) {
  const { out } = wallOn(group, side);
  return drawn(group, { colour: stageFactory.steel })
    .flatMap(copies)
    .filter(({ box }) => box.max.z - box.min.z > 9)
    .map(({ box }) => box.getCenter(new Vector3()))
    .filter((centre) => Math.abs(centre.dot(OUT[side]) - out) < 0.5)
    .map((centre) => centre.dot(alongOf(side)));
}

/** The striped pieces shown in front of `side`'s wall between `from` and `to` along it, a metre or so either side. */
function stripedAt(group: Object3D, side: FactorySide, { from, to }: { from: number; to: number }) {
  const { out } = wallOn(group, side);
  return drawn(group, { picture: pictures.stripes })
    .flatMap(copies)
    .filter(({ place }) => place.determinant() !== 0)
    .map(({ box }) => box.getCenter(new Vector3()))
    .filter((centre) => Math.abs(centre.dot(OUT[side]) - out) < 1.5 && centre.dot(alongOf(side)) > from - 1 && centre.dot(alongOf(side)) < to + 1);
}

/** A factory with a gate on `side` and nothing on the others. */
const gateOn = (side: FactorySide) => built({ zones: { left: "open", right: "open", back: "open", front: "open", [side]: "gate" } });

describe("createFactory", () => {
  it("builds no roller doors unless a side is a dock, also with an open front", () => {
    expect(FACTORY_DEFAULTS.zones.front).toBe("open");
    expect(doors(built().group)).toEqual([]);
  });

  it("puts a dock's roller doors in its own wall, facing the machine", () => {
    for (const side of SIDES) {
      const { group } = built({ zones: { ...FACTORY_DEFAULTS.zones, [side]: "dock" } });
      const wall = wallOn(group, side).out;
      const found = doors(group);
      expect(found.length, side).toBeGreaterThan(0);
      for (const { at, facing } of found) {
        expect(at.dot(OUT[side]), side).toBeCloseTo(wall - 0.03);
        expect(facing.dot(OUT[side]), side).toBeCloseTo(-1);
      }
    }
  });

  it("steps a dock aside with its side when the camera is beyond it", () => {
    const factory = built({ zones: { left: "dock", right: "dock", back: "racks", front: "open" } });
    expect(factory.facing(new Vector3(-100, 0, 2))).toBe(true);
    const shown = doors(factory.group);
    expect(shown.length).toBeGreaterThan(0);
    for (const { at } of shown) expect(at.x).toBeGreaterThan(0);
  });

  it("leaves nothing of the building between the machine and the camera, wherever it is", () => {
    const factory = built({ crane: true });
    const { out } = wallOn(factory.group, "right");
    const machine = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [0.1, 1, 2].map((z) => new Vector3(x, y, z))));
    for (const height of [1.5, 6, LAMPS, 14, 25]) {
      for (const far of [0.6 * out, 1.6 * out, 3 * out]) {
        for (let turn = 0; turn < 360; turn += 15) {
          const camera = new Vector3(far, 0, height).applyAxisAngle(new Vector3(0, 0, 1), (turn * Math.PI) / 180);
          factory.facing(camera);
          const building = [stageFactory.steel, stageFactory.lampHousing, stageFactory.runway, stageFactory.crane].flatMap((colour) => drawn(factory.group, { colour }));
          for (const point of machine) {
            const way = point.clone().sub(camera);
            expect(new Raycaster(camera, way.clone().normalize(), 0, way.length()).intersectObjects(building, false), `${turn}°, ${height} m up, ${far} m away`).toEqual([]);
          }
        }
      }
    }
  });

  it("shows the columns, the roof's steel and the lamps again when the camera is back inside", () => {
    const factory = built();
    const steel = () => drawn(factory.group, { colour: stageFactory.steel }).flatMap(copies).filter(({ place }) => place.determinant() !== 0).length;
    const all = steel();
    factory.facing(new Vector3(0, -100, LAMPS));
    expect(steel()).toBeLessThan(all);
    factory.facing(new Vector3(0, 0, 2));
    expect(steel()).toBe(all);
  });

  it("leaves every wall closed unless its side is a gate", () => {
    for (const zone of ["racks", "benches", "dock", "open"] as const) {
      const { group } = built({ zones: { left: zone, right: zone, back: zone, front: zone } });
      for (const side of SIDES) expect(openingIn(group, side, 2), `${zone} ${side}`).toBeUndefined();
    }
  });

  it("opens a gate through its own wall, in the bay nearest the middle, between its columns", () => {
    for (const side of SIDES) {
      const { group } = gateOn(side);
      const opening = openingIn(group, side, 2);
      expect(opening, side).toBeDefined();
      const { from, to } = opening!;
      // Wide enough for a forklift and people, and the wall closed over it.
      expect(to - from, side).toBeGreaterThan(4);
      expect(openingIn(group, side, 6), side).toBeUndefined();
      for (const other of SIDES.filter((other) => other !== side)) expect(openingIn(group, other, 2), `${side} ${other}`).toBeUndefined();
      const columns = columnsIn(group, side);
      const before = Math.max(...columns.filter((at) => at < from));
      const after = Math.min(...columns.filter((at) => at > to));
      expect(columns.filter((at) => at >= from - 0.3 && at <= to + 0.3), side).toEqual([]);
      expect((from + to) / 2, side).toBeCloseTo((before + after) / 2, 1);
      expect(Math.abs((from + to) / 2), side).toBeLessThanOrEqual((after - before) / 2);
    }
  });

  it("stands a gate's striped posts and bollards inside its wall, and steps them aside when the camera is beyond it", () => {
    for (const side of SIDES) {
      const factory = gateOn(side);
      const opening = openingIn(factory.group, side, 2)!;
      const { out } = wallOn(factory.group, side);
      const striped = stripedAt(factory.group, side, opening);
      expect(striped.length, side).toBeGreaterThanOrEqual(4);
      for (const centre of striped) expect(centre.dot(OUT[side]), side).toBeLessThan(out);
      const opposite = SIDES.find((other) => OUT[other].dot(OUT[side]) === -1)!;
      factory.facing(OUT[opposite].clone().multiplyScalar(100));
      expect(stripedAt(factory.group, side, opening).length, side).toBe(striped.length);
      expect(factory.facing(OUT[side].clone().multiplyScalar(100)), side).toBe(true);
      expect(stripedAt(factory.group, side, opening), side).toEqual([]);
    }
  });

  it("stands each workbench facing the machine, its pegboard toward the wall, and steps a row aside when the camera is beyond it", () => {
    const sides = Object.keys(OUT) as FactorySide[];
    const factory = built({ zones: { left: "benches", right: "benches", back: "benches", front: "benches" } });
    /** Each bench's pegboard and frame, in the same order, with the side each stands on and how far out its middle is. */
    const pieces = (picture: unknown) =>
      drawn(factory.group, { picture })
        .flatMap(copies)
        .map(({ place, box }) => {
          const middle = box.getCenter(new Vector3());
          const side = sides.reduce((best, next) => (middle.dot(OUT[next]) > middle.dot(OUT[best]) ? next : best));
          return { side, out: middle.dot(OUT[side]), shown: place.determinant() !== 0 };
        });
    const boards = pieces(pictures.pegboard);
    const frames = pieces(pictures.profile);
    expect(new Set(boards.map(({ side }) => side))).toEqual(new Set(sides));
    expect(frames.length).toBe(boards.length);
    boards.forEach((board, at) => {
      expect(frames[at].side).toBe(board.side);
      // The frame's arms reach out over the worktop toward the machine; the pegboard stands at its back.
      expect(board.out, board.side).toBeGreaterThan(frames[at].out + 0.1);
    });

    factory.facing(new Vector3(-100, 0, 2));
    for (const { side, shown } of pieces(pictures.pegboard)) expect(shown, side).toBe(side !== "left");
  });

  it("keeps its materials when the layout changes, so their shaders are never built again, and frees them only when it goes", () => {
    const factory = built();
    const seen = new Set<Material>();
    const freed = new Set<Material>();
    /** The materials the hall draws in now, each watched for being freed. */
    const drawnIn = () => {
      const found = new Set<Material>();
      factory.group.traverse((piece) => {
        if (piece instanceof Mesh) found.add(piece.material as Material);
      });
      for (const material of found) {
        if (!seen.has(material)) material.addEventListener("dispose", () => freed.add(material));
        seen.add(material);
      }
      return found;
    };
    const first = drawnIn();
    for (const space of [5, 6, 7]) {
      factory.show({ ...FACTORY_DEFAULTS, space });
      expect([...drawnIn()].filter((material) => !first.has(material)), `space ${space}`).toEqual([]);
    }
    factory.show({ ...FACTORY_DEFAULTS, levels: 3, floor: "epoxy", crane: true, zones: { left: "benches", right: "dock", back: "racks", front: "gate" } });
    drawnIn();
    factory.show({ ...FACTORY_DEFAULTS, space: 8 });
    expect(freed.size).toBe(0);
    factory.dispose();
    expect([...seen].filter((material) => !freed.has(material))).toEqual([]);
  });

  it("lays the epoxy floor only when chosen", () => {
    const floorOf = (layout?: Partial<FactoryLayout>) => drawn(built(layout).group, { picture: pictures.concrete })[0].material as MeshStandardMaterial;
    expect(floorOf().color.equals(new Color(stageFactory.floor))).toBe(true);
    expect(floorOf({ floor: "epoxy" }).color.equals(new Color(FACTORY_DEFAULTS.epoxy))).toBe(true);
  });

  it("paints the epoxy floor in the colour you choose, with lines that show on it, and builds nothing anew for it", () => {
    const factory = built({ floor: "epoxy" });
    const floor = drawn(factory.group, { picture: pictures.concrete })[0]!;
    const pieces = [...factory.hall.children];
    for (const colour of ["#ffffff", "#111111", stageFactory.walkway, stageFactory.lane]) {
      factory.show({ ...FACTORY_DEFAULTS, floor: "epoxy", epoxy: colour });
      expect((floor.material as MeshStandardMaterial).color.equals(new Color(colour))).toBe(true);
      const lines = [stageFactory.walkway, stageFactory.lane, stageFactory.white].filter((line) => line !== colour);
      expect(lines.some((line) => drawn(factory.group, { colour: line }).some((piece) => (piece.material as Material).name === "paint")), colour).toBe(true);
      expect(drawn(factory.group, { colour }).some((piece) => (piece.material as Material).name === "paint"), colour).toBe(false);
    }
    expect(pieces.length).toBeGreaterThan(0);
    expect(factory.hall.children.length).toBe(pieces.length);
    factory.hall.children.forEach((piece, at) => expect(piece).toBe(pieces[at]));
  });

  it("names a hall that was built again as another one, also when it looks like one before", () => {
    const factory = built({ space: 2 });
    const first = factory.standing;
    expect(factory.standing).toBe(first);
    factory.show({ ...FACTORY_DEFAULTS, space: 3 });
    factory.show({ ...FACTORY_DEFAULTS, space: 2 });
    expect(factory.standing).not.toBe(first);
  });

  it("runs the crane's bridge over the tallest racks and their loads", () => {
    expect(drawn(built().group, { colour: stageFactory.crane })).toEqual([]);
    const { group } = built({ crane: true, levels: 5, fill: "full" });
    const bridge = Math.min(...drawn(group, { colour: stageFactory.crane }).flatMap(copies).filter(({ box }) => box.max.x - box.min.x > 5).map(({ box }) => box.min.z));
    const racks = Math.max(...[pictures.slots, pictures.carton].flatMap((picture) => drawn(group, { picture }).flatMap(copies).map(({ box }) => box.max.z)));
    expect(racks).toBeGreaterThan(7.45);
    expect(bridge).toBeGreaterThan(racks);
  });
});
