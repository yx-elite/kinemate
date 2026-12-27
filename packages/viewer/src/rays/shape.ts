import { BufferAttribute, BufferGeometry, MathUtils, Vector3 } from "three";
import { meetsOf } from "../styles/edges.ts";

// A CAD file draws every edge as sharp as a knife. A real one is broken or rolled by a millimetre or two, and that
// tiny round is what catches the light: without it a picture looks computed, however well its light is worked out.

/** How round an edge is at most, in metres, and as a share of its part and of the face beside it. */
const ROUND = { most: 0.0016, part: 0.12, face: 0.35 };
/** How far the round lies over the face it covers, in metres. Nobody sees it, and no ray can miss it. */
const OVER = 4e-5;
/** Two faces that turn less than this into each other were drawn round already. */
const TURN = Math.cos(MathUtils.degToRad(28));

/** What a ray tracer reads of a solid, corner by corner. */
type Corners = { place: number[]; look: number[]; index: number[] };

/** `into`, with a thin strip along both sides of each outer edge that `shape` has, whose look turns from one face to the other. */
function roundEdges(shape: BufferGeometry, into: Corners) {
  const meets = meetsOf(shape);
  const { places, looks, index, left, right, from, to, otherFrom, otherTo } = meets;
  const normal = shape.getAttribute("normal");
  shape.computeBoundingBox();
  const box = shape.boundingBox!.getSize(new Vector3());
  const most = Math.min(ROUND.most, ROUND.part * Math.min(...box.toArray()));
  if (most < 1e-4) return;
  const at = (corner: number, made: Vector3) => made.fromArray(places, corner * 3);
  const [p, q, third, along, inward, middle] = Array.from({ length: 6 }, () => new Vector3());
  const [ownP, ownQ, face] = [new Vector3(), new Vector3(), new Vector3()];
  const [endP, endQ, other] = [new Vector3(), new Vector3(), new Vector3()];
  /** The corner of a triangle that is on neither end of an edge. */
  const across = (triangle: number, one: number, two: number) => [0, 1, 2].map((side) => index.getX(triangle * 3 + side)).find((corner) => corner !== one && corner !== two)!;
  const add = (place: Vector3, look: Vector3) => {
    into.place.push(place.x + look.x * OVER, place.y + look.y * OVER, place.z + look.z * OVER);
    into.look.push(look.x, look.y, look.z);
  };
  for (let edge = 0; edge < meets.count; edge++) {
    if (right[edge]! < 0 || meets.turn(edge) > TURN || !meets.sharp(edge)) continue;
    at(from[edge]!, p);
    at(to[edge]!, q);
    const long = along.subVectors(q, p).length();
    if (long < 1e-5) continue;
    along.divideScalar(long);
    // An inner corner stays as it is: light never gets caught there.
    at(across(left[edge]!, from[edge]!, to[edge]!), third);
    if (middle.subVectors(third, p).dot(other.fromArray(looks, right[edge]! * 3)) > -1e-7) continue;
    endP.fromBufferAttribute(normal, from[edge]!).add(other.fromBufferAttribute(normal, otherFrom[edge]!)).normalize();
    endQ.fromBufferAttribute(normal, to[edge]!).add(other.fromBufferAttribute(normal, otherTo[edge]!)).normalize();
    for (const side of [left, right]) {
      const triangle = side[edge]!;
      const [one, two] = side === left ? [from[edge]!, to[edge]!] : [otherFrom[edge]!, otherTo[edge]!];
      face.fromArray(looks, triangle * 3);
      inward.crossVectors(face, along);
      at(across(triangle, one, two), third).sub(p);
      const deep = third.dot(inward);
      if (deep < 0) inward.negate();
      const wide = Math.min(most, ROUND.face * Math.abs(deep));
      if (wide < 5e-5) continue;
      ownP.fromBufferAttribute(normal, one).normalize();
      ownQ.fromBufferAttribute(normal, two).normalize();
      const first = into.place.length / 3;
      add(p, endP);
      add(q, endQ);
      add(middle.copy(q).addScaledVector(inward, wide), ownQ);
      add(middle.copy(p).addScaledVector(inward, wide), ownP);
      // The strip looks the way its face does.
      into.index.push(...(deep < 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map((corner) => first + corner));
    }
  }
}

/**
 * `shape` as the ray tracer reads it, in metres: `size` is how many metres one of its own units is. Its edges are round,
 * and its skin is laid on it from the three sides of its box, in metres too, with the grain along its longest side.
 */
export function tracedShape(shape: BufferGeometry, size: Vector3, round = true): BufferGeometry {
  if (!shape.getAttribute("normal")) shape.computeVertexNormals();
  const [position, normal] = [shape.getAttribute("position"), shape.getAttribute("normal")];
  const made: Corners = { place: [], look: [], index: [] };
  const way = new Vector3();
  for (let corner = 0; corner < position.count; corner++) {
    made.place.push(position.getX(corner) * size.x, position.getY(corner) * size.y, position.getZ(corner) * size.z);
    way.fromBufferAttribute(normal, corner).divide(size).normalize();
    made.look.push(way.x, way.y, way.z);
  }
  const count = shape.index?.count ?? position.count;
  for (let at = 0; at < count; at++) made.index.push(shape.index?.getX(at) ?? at);
  if (round) {
    const real = new BufferGeometry();
    real.setAttribute("position", new BufferAttribute(new Float32Array(made.place), 3));
    real.setAttribute("normal", new BufferAttribute(new Float32Array(made.look), 3));
    real.setIndex(new BufferAttribute(new Uint32Array(made.index), 1));
    roundEdges(real, made);
  }

  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = new Vector3(-Infinity, -Infinity, -Infinity);
  const [p, q, r, face] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  for (let at = 0; at < made.place.length; at += 3) {
    p.fromArray(made.place, at);
    low.min(p);
    high.max(p);
  }
  const box = high.sub(low).toArray();
  /** The two sides of the box that a skin seen along `axis` lies on, the longer one first. */
  const laid = [0, 1, 2].map((axis) => [0, 1, 2].filter((one) => one !== axis).sort((a, b) => box[b]! - box[a]!) as [number, number]);

  // A corner between faces that the skin meets from different sides is needed once for each of them.
  const corners = new Map<number, number>();
  const [place, look, uv, tangent]: number[][] = [[], [], [], []];
  const index = new Uint32Array(made.index.length);
  const [grain, turned, side] = [new Vector3(), new Vector3(), new Vector3()];
  for (let at = 0; at < index.length; at += 3) {
    const [a, b, c] = [made.index[at]! * 3, made.index[at + 1]! * 3, made.index[at + 2]! * 3];
    p.fromArray(made.place, a);
    face.crossVectors(q.fromArray(made.place, b).sub(p), r.fromArray(made.place, c).sub(p));
    const sizes = face.toArray().map(Math.abs);
    const axis = sizes.indexOf(Math.max(...sizes));
    const [u, v] = laid[axis]!;
    for (let corner = 0; corner < 3; corner++) {
      const own = made.index[at + corner]!;
      const key = own * 3 + axis;
      let found = corners.get(key);
      if (found === undefined) {
        corners.set(key, (found = place.length / 3));
        const from = own * 3;
        place.push(made.place[from]!, made.place[from + 1]!, made.place[from + 2]!);
        look.push(made.look[from]!, made.look[from + 1]!, made.look[from + 2]!);
        uv.push(made.place[from + u]!, made.place[from + v]!);
        turned.fromArray(made.look, from);
        grain.set(0, 0, 0).setComponent(u, 1).addScaledVector(turned, -turned.getComponent(u));
        if (grain.lengthSq() < 1e-8) grain.set(0, 0, 0).setComponent(v, 1).addScaledVector(turned, -turned.getComponent(v));
        grain.normalize();
        side.crossVectors(turned, grain);
        tangent.push(grain.x, grain.y, grain.z, side.getComponent(v) < 0 ? -1 : 1);
      }
      index[at + corner] = found;
    }
  }
  const ready = new BufferGeometry();
  ready.setAttribute("position", new BufferAttribute(new Float32Array(place), 3));
  ready.setAttribute("normal", new BufferAttribute(new Float32Array(look), 3));
  ready.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  ready.setAttribute("tangent", new BufferAttribute(new Float32Array(tangent), 4));
  ready.setIndex(new BufferAttribute(index, 1));
  return ready;
}
