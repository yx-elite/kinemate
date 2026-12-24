import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";

/** A face of the cube: the way it faces, and which ways are right and up on the picture drawn on it. */
type CubeFace = { side: readonly number[]; right: readonly number[]; up: readonly number[] };

/** The cut on the cube, in cube edges: the bevel on each edge, the extra cut on each corner, and the seam between the tiles. */
type CubeCut = { bevel: number; corner: number; seam: number };

const AXES = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
].map((axis) => new Vector3(...axis));

type Tile = { corners: Vector3[]; outward: Vector3; group: number; face?: { right: Vector3; up: Vector3 } };

/** Moves every side of a flat, convex tile inward by `by`, leaving a seam of twice that between two tiles. */
function shrink(corners: Vector3[], by: number): Vector3[] {
  return corners.map((corner, at) => {
    const back = corners[(at + corners.length - 1) % corners.length].clone().sub(corner).normalize();
    const on = corners[(at + 1) % corners.length].clone().sub(corner).normalize();
    const halfAngle = Math.sqrt((1 - back.dot(on)) / 2);
    return corner.clone().addScaledVector(back.add(on).normalize(), by / halfAngle);
  });
}

/** Builds a mesh from flat tiles, each turned to face outward, with a picture position on the faces. */
function build(tiles: Tile[], inner: number): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const shape = new BufferGeometry();
  for (const { corners, outward, group, face } of tiles) {
    const normal = new Vector3().subVectors(corners[1], corners[0]).cross(new Vector3().subVectors(corners[2], corners[0])).normalize();
    const inward = normal.dot(outward) < 0;
    const turned = inward ? [...corners].reverse() : corners;
    if (inward) normal.negate();
    const start = positions.length / 3;
    for (let fan = 1; fan < turned.length - 1; fan++) {
      for (const corner of [turned[0], turned[fan], turned[fan + 1]]) {
        positions.push(...corner.toArray());
        normals.push(...normal.toArray());
        uvs.push(face ? corner.dot(face.right) / (2 * inner) + 0.5 : 0, face ? corner.dot(face.up) / (2 * inner) + 0.5 : 0);
      }
    }
    const last = shape.groups.at(-1);
    if (last?.materialIndex === group) last.count += positions.length / 3 - start;
    else shape.addGroup(start, positions.length / 3 - start, group);
  }
  shape.setAttribute("position", new Float32BufferAttribute(positions, 3));
  shape.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  shape.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  return shape;
}

/**
 * A unit cube cut into tiles, like a keycap: 6 faces with their corners cut off, a flat bevel strip
 * on each of the 12 edges, and a hexagon on each of the 8 corners. `tiles` has each tile a little
 * smaller, with a seam between them: the faces are groups 0 to 5, in the order of `faces`, each
 * with its picture across the face, and the bevels and corners are group 6. `seams` fills the
 * seams and nothing else, so they show as fine lines on a see-through cube too. `body` is the whole
 * cube in one piece, for its outline and to find the piece under the pointer.
 */
export function bevelledCube(faces: readonly CubeFace[], cut: CubeCut) {
  const inner = 0.5 - cut.bevel;
  const short = inner - cut.corner;
  const tiles: Tile[] = [];

  faces.forEach((face, group) => {
    const [side, right, up] = [face.side, face.right, face.up].map((axis) => new Vector3(...axis));
    const at = ([x, y]: number[]) => side.clone().multiplyScalar(0.5).addScaledVector(right, x).addScaledVector(up, y);
    const octagon = [
      [-short, -inner],
      [short, -inner],
      [inner, -short],
      [inner, short],
      [short, inner],
      [-short, inner],
      [-inner, short],
      [-inner, -short],
    ].map(at);
    tiles.push({ corners: octagon, outward: side, group, face: { right, up } });
  });
  // A strip along each edge, between the two faces that meet there.
  AXES.forEach((one, a) =>
    AXES.forEach((other, b) => {
      if (b <= a || one.dot(other) !== 0) return;
      const along = new Vector3().crossVectors(one, other);
      const point = (onOne: number, onOther: number, end: number) => one.clone().multiplyScalar(onOne).addScaledVector(other, onOther).addScaledVector(along, end * short);
      const corners = [point(0.5, inner, -1), point(0.5, inner, 1), point(inner, 0.5, 1), point(inner, 0.5, -1)];
      tiles.push({ corners, outward: one.clone().add(other), group: faces.length });
    }),
  );
  // A hexagon at each corner: its sides touch the three faces and the three strips in turn.
  const around = [
    [0.5, inner, short],
    [inner, 0.5, short],
    [short, 0.5, inner],
    [short, inner, 0.5],
    [inner, short, 0.5],
    [0.5, short, inner],
  ];
  for (const x of [-1, 1])
    for (const y of [-1, 1])
      for (const z of [-1, 1]) {
        const corners = around.map(([a, b, c]) => new Vector3(x * a, y * b, z * c));
        tiles.push({ corners, outward: new Vector3(x, y, z), group: faces.length });
      }

  // Each tile's half of the seam round it: a strip from its shrunk side to its own.
  const strips = tiles.flatMap((tile) => {
    const inside = shrink(tile.corners, cut.seam / 2);
    return tile.corners.map((corner, at) => {
      const next = (at + 1) % tile.corners.length;
      return { corners: [corner, tile.corners[next], inside[next], inside[at]], outward: tile.outward, group: 0 };
    });
  });
  return {
    seams: build(strips, inner),
    tiles: build(
      tiles.map((tile) => ({ ...tile, corners: shrink(tile.corners, cut.seam / 2) })),
      inner,
    ),
    body: build(tiles, inner),
  };
}
