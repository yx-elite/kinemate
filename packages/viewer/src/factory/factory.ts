import { FACTORY_LIMITS, type FactoryLayout, type FactorySide, type Fill, type Zone } from "@kinemate/schema";
import { BufferGeometry, CircleGeometry, Color, Group, InstancedMesh, Material, Mesh, MeshBasicMaterial, type Raycaster, Texture, type Vector3 } from "three";
import { stageFactory } from "@kinemate/design/tokens";
import { benchRow } from "./bench.ts";
import { type CraneLooks, crane, craneLooks } from "./crane.ts";
import { dockRow, gateRow, type HallKit, hallKit, LAMPS, lamps, type Opening, paintFloor, type Reach, safety, shell, steelwork } from "./hall.ts";
import { RACK, type RackKit, rackKit, rackRow, type Row, rowOn, SIDES, TOWARD } from "./racks.ts";
import { Drawings, facingDown, type HallPart, unit } from "./shapes.ts";
import { createPatterns, type Patterns } from "./textures.ts";

// A factory hall around the machine, built from code in real metres, so the machine stands at its
// true size among things everyone knows the size of: steel columns, roof trusses 10 m up, pallet
// racks and doors. Each side holds what its zone says, out from an aisle line `space` from the
// machine's sides. It casts no shadow, only a soft patch of shade under what stands on its floor, and
// is never picked: only the machine is. Each kind of piece is one drawing, many copies.
//
// It is a doll's house: seen from outside, its walls and roof don't show, and what stands on a side
// between the camera and the machine steps aside, and so does what hangs under the roof when the
// camera is up there. So the camera goes anywhere and the machine always shows.

/** The yellow lanes: how wide each line is, how far the walkway keeps from the machine, and the aisle line from the racks. */
const LANE = { width: 0.12, around: 1.5, racks: 0.6 };
/** The round handles on the aisle line: their radius, as a share of the machine's size, and its limits in metres. */
const HANDLE = { share: 0.06, least: 0.2, most: 0.6 };

/** A rectangle of lines on the floor, `reach` from the middle. */
function laneRectangle(drawings: Drawings, paint: Material, { x, y }: Reach) {
  for (const side of [-1, 1]) {
    drawings.box(paint, side * x, 0, 0.004, LANE.width, 2 * y + LANE.width, 0.004);
    drawings.box(paint, 0, side * y, 0.004, 2 * x + LANE.width, LANE.width, 0.004);
  }
}

/** How far something stands out from the middle on one side, and how long it runs along that side. */
type Span = { out: number; length: number };
const spanOn = ({ x, y }: Reach, side: FactorySide): Span => (TOWARD[side].x === 0 ? { out: y, length: 2 * x } : { out: x, length: 2 * y });

/** One side of the hall, as its zone fills it: the row along it, the front of that row and the wall behind it. */
type Side = { drawings: Drawings; hall: HallKit; rack: RackKit; fill: Fill; row: Row; front: Span; wall: Span };

/** What each zone builds on its side, and the opening it leaves in that side's wall, if any. A new zone is one more builder here. */
const ZONES: Record<Zone, (side: Side) => Opening | void> = {
  racks: ({ drawings, hall, rack, row, front, fill }) => rackRow(drawings, hall, rack, row, front.out, front.length, fill),
  benches: ({ drawings, hall, row, front, fill }) => benchRow(drawings, hall, row, front.out, front.length, fill),
  dock: ({ drawings, hall, rack, row, wall }) => dockRow(drawings, hall, rack, row, wall.out, wall.length),
  gate: ({ drawings, hall, row, front, wall }) => gateRow(drawings, hall, row, wall.out, wall.length, front.out - LANE.racks),
  open: () => {},
};

/** What a built hall shows, and what it holds on the graphics chip. */
type Built = { owned: Set<{ dispose(): void }>; drawings: Drawings; front: Reach; hidden: Set<HallPart> };

/** The materials and shapes a build takes, for its floor and its number of levels. */
type Kits = { hall: HallKit; rack: RackKit; crane: CraneLooks };

/** Adds everything in `value` the graphics chip holds to `into`, but not the pictures: they serve every build. */
function gather(value: unknown, into: Set<{ dispose(): void }>) {
  if (value instanceof BufferGeometry || value instanceof Material) into.add(value);
  else if (value && typeof value === "object" && !(value instanceof Texture)) for (const inner of Object.values(value)) gather(inner, into);
}

/**
 * Builds the hall in `group` from `kits` around a machine whose floor print reaches `machine` from
 * its middle, laid out as `layout`.
 */
function build(group: Group, kits: Kits, machine: Reach, layout: FactoryLayout): Built {
  const { space, zones, fill } = layout;
  /** The fronts of the rows of racks or benches, and the walls, from the middle. */
  const front: Reach = { x: machine.x + space + LANE.racks, y: machine.y + space + LANE.racks };
  const wall: Reach = { x: front.x + RACK.depth + RACK.wall, y: front.y + RACK.depth + RACK.wall };
  const { hall, rack } = kits;
  const drawings = new Drawings();

  // The aisle line in front of the rows, and a walkway around the machine when there is room for it.
  laneRectangle(drawings, hall.paint, { x: machine.x + space, y: machine.y + space });
  if (space > LANE.around + 0.5) laneRectangle(drawings, hall.paint, { x: machine.x + LANE.around, y: machine.y + LANE.around });
  const columns = steelwork(drawings, hall, wall);
  safety(drawings, hall, columns);
  lamps(drawings, hall, wall);
  const openings: Partial<Record<FactorySide, Opening>> = {};
  for (const side of SIDES) {
    const opening = ZONES[zones[side]]({ drawings, hall, rack, fill, row: rowOn(side), front: spanOn(front, side), wall: spanOn(wall, side) });
    if (opening) openings[side] = opening;
  }
  if (layout.crane) crane(drawings, kits.crane, wall, rack.height, columns);
  group.add(...shell(hall, wall, openings), ...drawings.meshes());

  const owned = new Set<{ dispose(): void }>();
  group.traverse((piece) => {
    if (piece instanceof Mesh) gather([piece.geometry, piece.material], owned);
    if (piece instanceof InstancedMesh) owned.add(piece);
    // Nothing in the hall moves: its places are worked out once.
    piece.matrixAutoUpdate = false;
    piece.updateMatrix();
  });
  // Only what this build made itself: the kits serve every build.
  const kept = new Set<{ dispose(): void }>([unit, facingDown]);
  gather(kits, kept);
  for (const shared of kept) owned.delete(shared);
  return { owned, drawings, front, hidden: new Set() };
}

/** The factory of one stage. Built when it shows, and again when its layout or the machine changes. */
export function createFactory() {
  const group = new Group();
  group.visible = false;
  group.matrixAutoUpdate = false;
  const hall = new Group();
  /** The round handles you drag to move the aisle line and what stands beyond it: one on it on each side. */
  const handles = new Group();
  handles.visible = false;
  group.add(hall, handles);
  let patterns: Patterns | undefined;
  /**
   * The kits made so far, by what they depend on. They stay until the factory goes: freeing a
   * material frees its shaders, which three.js would then have to build again for the next layout.
   */
  const kits = new Map<string, object>();
  /** The kit at `key`, made the first time it is asked for. */
  const kit = <Kit extends object>(key: string, make: (patterns: Patterns) => Kit): Kit => {
    patterns ??= createPatterns();
    let found = kits.get(key) as Kit | undefined;
    if (!found) kits.set(key, (found = make(patterns)));
    return found;
  };
  let built: (Built & { key: string; kits: Kits; number: number }) | undefined;
  /** How many halls were built. */
  let halls = 0;
  let layout: FactoryLayout | null = null;
  /** The floor print of the machine on the stage, from its middle, rounded to 1 cm. */
  let machine: Reach = { x: 1, y: 1 };
  let handlesWanted = false;
  const free = () => {
    for (const thing of built?.owned ?? []) thing.dispose();
    hall.clear();
    built = undefined;
  };
  const handleLook = new MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: false });
  const disc = new CircleGeometry(1, 48);
  for (const side of SIDES) {
    const handle = new Mesh(disc, handleLook);
    handle.name = side;
    handle.renderOrder = 2;
    // Its arrow points the way it moves.
    handle.rotation.z = TOWARD[side].x === 0 ? Math.PI / 2 : 0;
    handles.add(handle);
  }
  /** Builds the hall again when what it shows changed, and stands the handles on the aisle line. */
  const fresh = () => {
    handles.visible = handlesWanted && layout !== null;
    if (!layout) return;
    for (const handle of handles.children) {
      const { x, y } = TOWARD[handle.name as FactorySide];
      handle.position.set(x * (machine.x + layout.space), y * (machine.y + layout.space), 0.01);
      handle.updateMatrix();
    }
    if (!group.visible) return;
    // Another colour is only other paint on the hall that stands.
    const { epoxy, ...shape } = layout;
    const { floor, levels } = layout;
    const key = JSON.stringify([machine, shape]);
    if (built?.key === key) {
      if (floor === "epoxy") paintFloor(built.kits.hall, epoxy);
      return;
    }
    free();
    const made = { hall: kit(`hall ${floor}`, (patterns) => hallKit(patterns, floor)), rack: kit(`rack ${levels}`, (patterns) => rackKit(patterns, levels)), crane: kit("crane", craneLooks) };
    if (floor === "epoxy") paintFloor(made.hall, epoxy);
    built = { key, kits: made, number: ++halls, ...build(hall, made, machine, layout) };
  };

  return {
    group,
    /** The hall alone, and the handles alone: a style may draw them apart. */
    hall,
    handles,
    /** What stands now and where, as one text: another one once the hall was built again, painted or moved, also when it looks like one before. Undefined while there is none. */
    get standing() {
      return group.visible && built ? `${built.number} ${layout?.epoxy} ${group.position.toArray().join()}` : undefined;
    },
    /** The air far away, which the far end of the hall fades into. */
    haze: new Color(stageFactory.haze),
    /** Shows the hall laid out as `next`, or no hall. */
    show(next: FactoryLayout | null) {
      layout = next;
      group.visible = next !== null;
      fresh();
    },
    /** Shows or hides the round handles on the aisle line. */
    showHandles(on: boolean) {
      handlesWanted = on;
      patterns ??= createPatterns();
      handleLook.map ??= patterns.arrows;
      fresh();
    },
    /** Stands the hall around a machine whose floor print runs from `low` to `high`, its floor at their height. */
    place(low: Vector3, high: Vector3) {
      const round = (metres: number) => Math.ceil(metres * 100) / 100;
      machine = { x: round((high.x - low.x) / 2), y: round((high.y - low.y) / 2) };
      const size = Math.min(HANDLE.most, Math.max(HANDLE.least, low.distanceTo(high) * HANDLE.share));
      for (const handle of handles.children) handle.scale.setScalar(size);
      group.position.set((low.x + high.x) / 2, (low.y + high.y) / 2, low.z);
      group.updateMatrix();
      fresh();
    },
    /**
     * Hides what stands on each side the camera is beyond, such as a row of racks, the doors or the
     * columns, and what hangs under the roof once the camera is as high as the lamps, so nothing
     * stands between the camera and the machine. Says whether anything changed.
     */
    facing(camera: Vector3) {
      if (!built) return false;
      const { front } = built;
      const hidden = new Set<HallPart>(
        SIDES.filter((side) => {
          const { x, y } = TOWARD[side];
          return x * (camera.x - group.position.x) + y * (camera.y - group.position.y) >= spanOn(front, side).out;
        }),
      );
      if (camera.z - group.position.z >= LAMPS) hidden.add("roof");
      if (hidden.size === built.hidden.size && [...hidden].every((side) => built?.hidden.has(side))) return false;
      built.hidden = hidden;
      built.drawings.hide(hidden);
      return true;
    },
    /** The side of the handle `raycaster` points at, if any. */
    handleAt(raycaster: Raycaster): FactorySide | undefined {
      if (!handles.visible) return undefined;
      return raycaster.intersectObjects(handles.children, false)[0]?.object.name as FactorySide | undefined;
    },
    /** How high the floor is, for dragging a handle along it. */
    floorHeight: () => group.position.z,
    /** The space a handle on `side`, dragged to `point` on the floor, stands for: within the limits, to 10 cm. */
    spaceAt(side: FactorySide, point: Vector3) {
      const { x, y } = TOWARD[side];
      const out = x === 0 ? y * (point.y - group.position.y) - machine.y : x * (point.x - group.position.x) - machine.x;
      const { min, max } = FACTORY_LIMITS.space;
      return Math.min(max, Math.max(min, Math.round(out * 10) / 10));
    },
    dispose() {
      free();
      const kept = new Set<{ dispose(): void }>();
      gather([...kits.values()], kept);
      for (const thing of kept) thing.dispose();
      patterns?.dispose();
      handleLook.dispose();
      disc.dispose();
    },
  };
}
