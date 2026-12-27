import { BufferAttribute, BufferGeometry, Int16BufferAttribute, Int8BufferAttribute, type InterleavedBufferAttribute, MathUtils, Uint32BufferAttribute } from "three";
import { placesOf } from "../far-shapes.ts";

/** Two faces meet at a line when the surface turns by more than this there: the cosine of the angle between its normals. */
const SHARP = Math.cos(MathUtils.degToRad(18));
/** Two triangles this flat lie in one face: no line can ever run between them. */
const FLAT = Math.cos(MathUtils.degToRad(0.6));

/** A corner this close to its triangle's own direction belongs to a flat face. */
const EVEN = Math.cos(MathUtils.degToRad(1));
/** How strong the line is where a flat face runs into a round one, beside that of a sharp edge. */
const SOFT = 0.65;

/** A table from pairs of whole numbers to a place, much quicker than a Map: a machine has a million edges. */
function table(most: number) {
  let size = 16;
  while (size < most * 2) size *= 2;
  return { slots: new Int32Array(size).fill(-1), mask: size - 1 };
}
const mixed = (a: number, b: number, c = 0) => {
  let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return h ^ (h >>> 13);
};

/**
 * Every edge of `shape` once, with the triangles on both of its sides. Corners at one place count as one, for faces
 * don't share theirs.
 */
export function meetsOf(shape: BufferGeometry) {
  const places = placesOf(shape);
  const normal = shape.getAttribute("normal") as BufferAttribute | InterleavedBufferAttribute;
  const corners = places.length / 3;
  // A shape with no list of triangles has three corners of its own for each.
  const index = shape.getIndex() ?? new BufferAttribute(Uint32Array.from({ length: corners }, (_, corner) => corner), 1);

  // Faces don't share their corners, so corners at one place are found again by where they are.
  let far = shape.getAttribute("position").normalized ? 1 : 1e-9;
  for (let at = 0; at < places.length; at++) far = Math.max(far, Math.abs(places[at]!));
  const spots = new Int32Array(corners);
  const packed = new Int32Array(corners * 3);
  for (let at = 0; at < packed.length; at++) packed[at] = Math.round((places[at]! / far) * 32767);
  const { slots, mask } = table(corners);
  for (let corner = 0; corner < corners; corner++) {
    const [x, y, z] = [packed[corner * 3]!, packed[corner * 3 + 1]!, packed[corner * 3 + 2]!];
    let slot = mixed(x, y, z) & mask;
    for (;;) {
      const found = slots[slot]!;
      if (found < 0) {
        slots[slot] = spots[corner] = corner;
        break;
      }
      if (packed[found * 3] === x && packed[found * 3 + 1] === y && packed[found * 3 + 2] === z) {
        spots[corner] = found;
        break;
      }
      slot = (slot + 1) & mask;
    }
  }

  // Each edge once, with the triangles on both of its sides.
  const count = index.count / 3;
  const looks = new Float32Array(count * 3);
  const edges = table(index.count);
  const [from, to, left, right] = [new Int32Array(index.count), new Int32Array(index.count), new Int32Array(index.count), new Int32Array(index.count).fill(-1)];
  /** The corner of the second triangle at the edge's first and last place. */
  const [otherFrom, otherTo] = [new Int32Array(index.count), new Int32Array(index.count)];
  let made = 0;
  for (let triangle = 0; triangle < count; triangle++) {
    const own = [index.getX(triangle * 3), index.getX(triangle * 3 + 1), index.getX(triangle * 3 + 2)];
    const [a, b, c] = own.map((corner) => corner * 3) as [number, number, number];
    const [ux, uy, uz] = [places[b]! - places[a]!, places[b + 1]! - places[a + 1]!, places[b + 2]! - places[a + 2]!];
    const [vx, vy, vz] = [places[c]! - places[a]!, places[c + 1]! - places[a + 1]!, places[c + 2]! - places[a + 2]!];
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const size = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (size < 1e-20) continue;
    looks.set([nx / size, ny / size, nz / size], triangle * 3);
    for (let side = 0; side < 3; side++) {
      const [p, q] = [own[side]!, own[(side + 1) % 3]!];
      const [low, high] = [Math.min(spots[p]!, spots[q]!), Math.max(spots[p]!, spots[q]!)];
      if (low === high) continue;
      let slot = mixed(low, high) & edges.mask;
      for (;;) {
        const found = edges.slots[slot]!;
        if (found < 0) {
          edges.slots[slot] = made;
          from[made] = p;
          to[made] = q;
          left[made++] = triangle;
          break;
        }
        if (Math.min(spots[from[found]!]!, spots[to[found]!]!) === low && Math.max(spots[from[found]!]!, spots[to[found]!]!) === high) {
          if (right[found]! < 0) {
            right[found] = triangle;
            const same = spots[from[found]!] === spots[p];
            otherFrom[found] = same ? p : q;
            otherTo[found] = same ? q : p;
          }
          break;
        }
        slot = (slot + 1) & edges.mask;
      }
    }
  }

  const alike = (p: number, q: number) => normal.getX(p) * normal.getX(q) + normal.getY(p) * normal.getY(q) + normal.getZ(p) * normal.getZ(q);
  /** Whether a triangle lies in a flat face: every corner looks the way it does. */
  const flat = new Uint8Array(count);
  for (let triangle = 0; triangle < count; triangle++) {
    const at = triangle * 3;
    let least = 1;
    for (let side = 0; side < 3; side++) {
      const corner = index.getX(at + side);
      least = Math.min(least, normal.getX(corner) * looks[at]! + normal.getY(corner) * looks[at + 1]! + normal.getZ(corner) * looks[at + 2]!);
    }
    flat[triangle] = least > EVEN ? 1 : 0;
  }
  return {
    count: made,
    /** The corners at both ends of an edge, in the triangle at its left. */
    from,
    to,
    /** The same two in the triangle at its right. */
    otherFrom,
    otherTo,
    /** The triangle on each side; the right one is -1 where nothing is. */
    left,
    right,
    index,
    places,
    /** Where each corner is, as whole numbers: `far` is 32767. */
    packed,
    far,
    /** Which way each triangle looks. */
    looks,
    flat,
    /** Whether the surface breaks at an edge that has both sides: a line in a drawing. */
    sharp: (edge: number) => Math.max(alike(from[edge]!, otherFrom[edge]!), alike(to[edge]!, otherTo[edge]!)) < SHARP,
    /** How alike the triangles on both sides look: 1 for one flat face. */
    turn: (edge: number) => looks[left[edge]! * 3]! * looks[right[edge]! * 3]! + looks[left[edge]! * 3 + 1]! * looks[right[edge]! * 3 + 1]! + looks[left[edge]! * 3 + 2]! * looks[right[edge]! * 3 + 2]!,
  };
}

/**
 * The edges of `shape` where a line may run, as thin strips that the shader turns to the camera: a sharp edge
 * always, one between two triangles of a round face only while it is the shape's outline. A strip has both ends of
 * its edge, which way the faces on both sides look, and which of its four corners it is.
 */
export function edgesOf(shape: BufferGeometry): BufferGeometry {
  const meets = meetsOf(shape);
  const { count: made, from, to, left, right, places, packed, far, looks, flat } = meets;
  let kept: number[] = [];
  /** How strong the line of each edge is: 0 for one that shows only as an outline. */
  let hard: number[] = [];
  for (let edge = 0; edge < made; edge++) {
    if (right[edge]! < 0) {
      kept.push(edge);
      hard.push(1);
      continue;
    }
    const sharp = meets.sharp(edge);
    // Where a flat face runs into a round one, such as at a rounded corner: a fainter line, as in a CAD program.
    const soft = !sharp && flat[left[edge]!] !== flat[right[edge]!];
    if (!sharp && !soft && meets.turn(edge) > FLAT) continue;
    kept.push(edge);
    hard.push(sharp ? 1 : soft ? SOFT : 0);
  }

  // The longest first: a picture leaves out the end of the list, all that is too short to see.
  const long = (edge: number) => Math.hypot(places[from[edge]! * 3]! - places[to[edge]! * 3]!, places[from[edge]! * 3 + 1]! - places[to[edge]! * 3 + 1]!, places[from[edge]! * 3 + 2]! - places[to[edge]! * 3 + 2]!);
  const lengths = Float32Array.from(kept, long);
  const sorted = Array.from(kept, (_, at) => at).sort((a, b) => lengths[b]! - lengths[a]!);
  kept = sorted.map((at) => kept[at]!);
  hard = sorted.map((at) => hard[at]!);
  lengths.sort().reverse();

  const start = new Int16Array(kept.length * 16);
  const end = new Int16Array(kept.length * 16);
  const lookA = new Int8Array(kept.length * 16);
  const lookB = new Int8Array(kept.length * 16);
  const ends = new Uint8Array(kept.length * 4);
  const order = new Uint32Array(kept.length * 6);
  kept.forEach((edge, at) => {
    const [p, q] = [from[edge]! * 3, to[edge]! * 3];
    const [l, r] = [left[edge]! * 3, (right[edge]! < 0 ? left[edge]! : right[edge]!) * 3];
    for (let corner = 0; corner < 4; corner++) {
      const into = (at * 4 + corner) * 4;
      for (let axis = 0; axis < 3; axis++) {
        start[into + axis] = packed[p + axis]!;
        end[into + axis] = packed[q + axis]!;
        lookA[into + axis] = Math.round(looks[l + axis]! * 127);
        lookB[into + axis] = Math.round(looks[r + axis]! * 127);
      }
      ends[at * 4 + corner] = corner < 2 ? 0 : 1;
      end[into + 3] = corner % 2 === 0 ? -32767 : 32767;
      // An edge with nothing on its other side is seen from both.
      lookA[into + 3] = Math.round(hard[at]! * 127);
      lookB[into + 3] = right[edge]! < 0 ? 127 : 0;
    }
    order.set([0, 1, 2, 2, 1, 3].map((corner) => at * 4 + corner), at * 6);
  });
  const strips = new BufferGeometry();
  strips.setAttribute("position", new Int16BufferAttribute(start, 4, true));
  strips.setAttribute("kmEnd", new Int16BufferAttribute(end, 4, true));
  strips.setAttribute("kmLookA", new Int8BufferAttribute(lookA, 4, true));
  strips.setAttribute("kmLookB", new Int8BufferAttribute(lookB, 4, true));
  strips.setAttribute("kmCorner", new BufferAttribute(ends, 1));
  strips.setIndex(new Uint32BufferAttribute(order, 1));
  strips.userData = { far, lengths };
  if (!shape.boundingSphere) shape.computeBoundingSphere();
  strips.boundingSphere = shape.boundingSphere;
  return strips;
}
