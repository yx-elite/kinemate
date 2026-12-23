import { BoxGeometry, type BufferGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { clearestWay, inTheWayOf, type Lens } from "./cover.ts";
import { type Placed, placedIn } from "./placed.ts";

const grey = new MeshStandardMaterial();

/** The pieces of a machine: a mover of 1 m at the origin, and the boxes `round` it, by name. */
function machine(round: Record<string, { shape: BufferGeometry; at: [number, number, number] }>) {
  const model = new Group();
  const add = (name: string, shape: BufferGeometry, at: [number, number, number]) => {
    const mesh = new Mesh(shape, grey);
    mesh.name = name;
    mesh.position.set(...at);
    model.add(mesh);
  };
  add("mover", new BoxGeometry(1, 1, 1), [0, 0, 0]);
  for (const [name, { shape, at }] of Object.entries(round)) add(name, shape, at);
  model.updateWorldMatrix(true, true);
  return placedIn(model, () => false);
}

/** A camera at `at` that looks at the mover. */
function from(...at: [number, number, number]): Lens {
  const camera = new PerspectiveCamera(35, 16 / 9, 0.1, 100);
  const target = new Vector3();
  camera.up.set(0, 0, 1);
  camera.position.set(...at);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return { camera, target };
}
const [front, back] = [[from(0, -10, 0)], [from(0, 10, 0)]];

const names = (pieces: readonly Placed[]) => pieces.map(({ mesh }) => mesh.name);
function look(pieces: readonly Placed[], ways: readonly (readonly Lens[])[], { open = false, moving = [] as string[] } = {}) {
  const isMover = (piece: Placed) => piece.mesh.name === "mover";
  const seen = { looked: pieces.filter(isMover), others: pieces.filter((piece) => !isMover(piece)), moves: ({ mesh }: Placed) => moving.includes(mesh.name), open };
  const way = clearestWay(ways, seen);
  return { way, glass: names(inTheWayOf(ways[way]!, seen)) };
}

const wall = new BoxGeometry(4, 0.1, 4);

describe("the side with a clear view", () => {
  it("is the first one when nothing is in the way there", () => {
    expect(look(machine({ wall: { shape: wall, at: [0, 5, 0] } }), [front, back])).toEqual({ way: 0, glass: [] });
  });

  it("is another one when a wall stands in front of the mover", () => {
    expect(look(machine({ wall: { shape: wall, at: [0, -5, 0] } }), [front, back])).toEqual({ way: 1, glass: [] });
  });

  it("counts what stands in front in any place of the camera's move", () => {
    const pieces = machine({ wall: { shape: wall, at: [0, -5, 0] } });
    expect(look(pieces, [[...back, ...front, ...front], back]).way).toBe(1);
  });

  it("is never one where half of the mover hides in one place of the move, however clear the others are", () => {
    const low = machine({ wall: { shape: wall, at: [0, -5, -2] } });
    const near = from(0.5, -10, 0);
    expect(look(low, [[near, from(0, -10, 6), from(0, -10, 7), from(0, -10, 8)], back]).way).toBe(1);
  });

  it("is never one where a part sweeps past right before the camera, however little it covers", () => {
    const post = new BoxGeometry(0.02, 0.02, 4);
    expect(look(machine({ post: { shape: post, at: [0, -8.5, 0] } }), [front, back]).way).toBe(1);
  });
});

describe("what a shot looks through", () => {
  const fences = { front: { shape: wall, at: [0, -5, 0] as [number, number, number] }, back: { shape: new BoxGeometry(0.3, 0.1, 0.3), at: [0, 5, 0] as [number, number, number] } };

  it("is what still stands in front from the best side", () => {
    expect(look(machine(fences), [front, back])).toEqual({ way: 1, glass: ["back"] });
  });

  it("is never a part that moves", () => {
    expect(look(machine(fences), [front, back], { moving: ["back"] }).glass).toEqual([]);
  });

  it("is a panel or a thin post close before the mover, as it stands apart from it", () => {
    const post = new BoxGeometry(0.03, 0.03, 4);
    const pieces = machine({ panel: { shape: wall, at: [0, -0.7, 0] }, post: { shape: post, at: [0.3, -0.8, 0] } });
    expect(look(pieces, [front], { open: true }).glass).toEqual(["panel", "post"]);
  });

  it("is a housing that touches the mover only when it closes it in, and never a belt's own frame", () => {
    const housing = (size: number) => machine({ housing: { shape: new BoxGeometry(size, 0.1, 1), at: [0, -0.55, 0] } });
    expect(look(housing(1.1), [front]).glass).toEqual(["housing"]);
    expect(look(housing(1.1), [front], { open: true }).glass).toEqual([]);
    expect(look(housing(0.4), [front]).glass).toEqual([]);
  });
});
