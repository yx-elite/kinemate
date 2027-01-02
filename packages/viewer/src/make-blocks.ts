import { BufferAttribute, BufferGeometry, Vector3 } from "three";

/** A point or a direction, in mm. */
type Point = readonly [x: number, y: number, z: number];

/** A simple body of a part that is not drawn yet: a box between two corners (a `tube` has walls `t` thick round a hollow along `axis`), or a round one `length` long from `at` along `axis`, with a hole of `bore` through it. In mm, in the part's own frame. */
export type MakeBlock = { shape: "box"; from: Point; to: Point; tube?: { axis: Point; t: number } } | { shape: "round"; at: Point; axis: Point; length: number; d: number; bore: number };

/** The real shape of a part, in mm, in the part's own frame. `edges` are its sharp edges: pairs of end points, 6 numbers each. */
export type MakeMesh = { points: Float32Array; normals: Float32Array; index: Uint32Array; edges: Float32Array };

/** How many flat faces a round block has, and how many of its corners one piece of its edge goes over. */
const FACES = 64;
/** A block is never thinner than this, in mm, so a size that is 0 for a moment still has a shape. */
const LEAST = 0.01;

/** Collects the faces and the edges of some blocks. */
function collector() {
  const points: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  const edges: number[] = [];
  return {
    /** A face with four corners, in turn round it, each with its normal. */
    face(corners: readonly Vector3[], facing: readonly Vector3[]) {
      const first = points.length / 3;
      corners.forEach((corner, at) => {
        points.push(...corner);
        normals.push(...facing[at % facing.length]!);
      });
      index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    },
    edge(from: Vector3, to: Vector3) {
      edges.push(...from, ...to);
    },
    mesh: (): MakeMesh => ({ points: new Float32Array(points), normals: new Float32Array(normals), index: new Uint32Array(index), edges: new Float32Array(edges) }),
  };
}
type Collector = ReturnType<typeof collector>;

function addBox(into: Collector, { from, to }: Extract<MakeBlock, { shape: "box" }>) {
  const low = from.map((value, at) => Math.min(value, to[at]!));
  const high = from.map((value, at) => Math.max(value, to[at]!, low[at]! + LEAST));
  for (const axis of [0, 1, 2]) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    const corner = (w: number, a: number, b: number) => {
      const at = [0, 0, 0];
      at[axis] = w;
      at[u] = a;
      at[v] = b;
      return new Vector3(...at);
    };
    for (const out of [1, -1]) {
      const w = out > 0 ? high[axis]! : low[axis]!;
      const round = [corner(w, low[u]!, low[v]!), corner(w, high[u]!, low[v]!), corner(w, high[u]!, high[v]!), corner(w, low[u]!, high[v]!)];
      into.face(out > 0 ? round : round.reverse(), [new Vector3().setComponent(axis, out)]);
    }
    for (const a of [low[u]!, high[u]!]) for (const b of [low[v]!, high[v]!]) into.edge(corner(low[axis]!, a, b), corner(high[axis]!, a, b));
  }
}

function addRound(into: Collector, { at, axis, length, d, bore }: Extract<MakeBlock, { shape: "round" }>) {
  const way = new Vector3(...axis).normalize();
  const start = new Vector3(...at);
  const end = start.clone().addScaledVector(way, Math.max(length, LEAST));
  // Any two directions across the axis will do: the block is round.
  const across = new Vector3(Math.abs(way.x) < 0.9 ? 1 : 0, Math.abs(way.x) < 0.9 ? 0 : 1, 0).cross(way).normalize();
  const other = way.clone().cross(across);
  const outer = Math.max(d, LEAST) / 2;
  const inner = Math.min(Math.max(bore, 0) / 2, outer * 0.98);
  const facing = (step: number) => {
    const angle = (step / FACES) * 2 * Math.PI;
    return across.clone().multiplyScalar(Math.cos(angle)).addScaledVector(other, Math.sin(angle));
  };
  const on = (middle: Vector3, out: Vector3, radius: number) => middle.clone().addScaledVector(out, radius);
  const back = way.clone().negate();
  for (let step = 0; step < FACES; step++) {
    const [a, b] = [facing(step), facing((step + 1) % FACES)];
    into.face([on(start, a, outer), on(start, b, outer), on(end, b, outer), on(end, a, outer)], [a, b, b, a]);
    into.face([on(end, a, inner), on(end, a, outer), on(end, b, outer), on(end, b, inner)], [way]);
    into.face([on(start, b, inner), on(start, b, outer), on(start, a, outer), on(start, a, inner)], [back]);
    if (inner > 0) into.face([on(start, b, inner), on(start, a, inner), on(end, a, inner), on(end, b, inner)], [b, a, a, b].map((out) => out.clone().negate()));
    for (const radius of inner > 0 ? [outer, inner] : [outer]) for (const middle of [start, end]) into.edge(on(middle, a, radius), on(middle, b, radius));
  }
}

/** The four walls of a tube with flat sides: two over its whole width, and two between them. */
function wallsOf({ from, to, tube }: Extract<MakeBlock, { shape: "box" }>): Extract<MakeBlock, { shape: "box" }>[] {
  if (!tube) return [{ shape: "box", from, to }];
  const { axis, t } = tube;
  const [u, v] = [0, 1, 2].filter((k) => Math.abs(axis[k]!) < 0.5) as [number, number];
  const wall = (across: number, high: boolean, inset: number) => {
    const [low, top] = [[...from], [...to]];
    if (high) low[across] = to[across]! - t;
    else top[across] = from[across]! + t;
    low[u]! += inset;
    top[u]! -= inset;
    return { shape: "box" as const, from: low as unknown as Point, to: top as unknown as Point };
  };
  return [wall(u, false, 0), wall(u, true, 0), wall(v, false, t), wall(v, true, t)];
}

/** The blocks of a part as one shape, with their edges. */
export function meshOfBlocks(blocks: readonly MakeBlock[]): MakeMesh {
  const into = collector();
  for (const block of blocks) {
    if (block.shape === "box") for (const wall of wallsOf(block)) addBox(into, wall);
    else addRound(into, block);
  }
  return into.mesh();
}

/** A shape as three.js draws it. The search for what is under the pointer puts the triangles in another order, so they are a copy. */
export const geometryOf = ({ points, normals, index }: MakeMesh) =>
  new BufferGeometry().setAttribute("position", new BufferAttribute(points, 3)).setAttribute("normal", new BufferAttribute(normals, 3)).setIndex(new BufferAttribute(index.slice(), 1));
