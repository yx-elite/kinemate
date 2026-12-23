import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { placedIn } from "./placed.ts";
import { walkCamera, walked, walkWay } from "./walk.ts";
import { walkedInto } from "./walked-into.ts";

const sky = [0, 0, 1];
/** The way a camera faces, flat on the floor and up, of length 1. */
const facing = ({ position, target }: { position: readonly number[]; target: readonly number[] }) => new Vector3(...(target as [number, number, number])).sub(new Vector3(...(position as [number, number, number]))).normalize();

describe("walkWay", () => {
  it("goes through each point, and says how long it is and what share lies before each", () => {
    const way = walkWay([[0, 0, 0], [4, 0, 0], [4, 4, 0]]);
    expect(way.length).toBeGreaterThan(8);
    expect(way.length).toBeLessThan(10);
    expect(way.shares[0]).toBe(0);
    expect(way.shares[1]).toBeCloseTo(0.5, 2);
    expect(way.shares[2]).toBe(1);
    for (const [n, point] of [[0, 0, 0], [4, 0, 0], [4, 4, 0]].entries()) expect(way.at(way.shares[n]!).distanceTo(new Vector3(...(point as [number, number, number])))).toBeLessThan(0.02);
  });

  it("stands still where all its points are one", () => {
    const way = walkWay([[1, 2, 0], [1, 2, 0]]);
    expect(way.length).toBe(0);
    expect(way.at(0.7).toArray()).toEqual([1, 2, 0]);
  });
});

describe("walked", () => {
  it("starts and stops softly, with an even pace between", () => {
    expect([walked(-1), walked(0), walked(0.5), walked(1), walked(2)]).toEqual([0, 0, 0.5, 1, 1]);
    const pace = (at: number) => walked(at + 0.01) - walked(at);
    expect(pace(0.4)).toBeCloseTo(pace(0.6), 6);
    expect(pace(0)).toBeLessThan(pace(0.5) / 5);
    expect(pace(0.99)).toBeLessThan(pace(0.5) / 5);
  });
});

describe("walkCamera", () => {
  const way = walkWay([[0, 0, 0], [4, 0, 0], [4, 4, 0]]);
  const camera = walkCamera(way, 1.6, sky);
  const ahead = () => null;

  it("stands at eye height over the way, and looks straight ahead along it", () => {
    const start = camera(0, ahead);
    expect(start.position).toEqual([0, 0, 1.6]);
    expect(facing(start).z).toBeCloseTo(0, 6);
    expect(facing(start).x).toBeGreaterThan(0.95);
    const end = camera(1, ahead);
    expect(end.position[0]).toBeCloseTo(4, 3);
    expect(facing(end).y).toBeGreaterThan(0.95);
  });

  it("keeps looking at a thing that two points look at", () => {
    const thing = [2, -3, 0.4];
    for (const u of [0, 0.2, 0.4]) {
      const { position, target } = camera(u, (n) => (n < 2 ? thing : null));
      const toThing = facing({ position, target: thing });
      expect(facing({ position, target }).distanceTo(toThing)).toBeLessThan(0.02);
    }
  });

  it("asks only for what the two points it is between look at", () => {
    const asked: number[] = [];
    camera(0.9, (n) => (asked.push(n), null));
    expect(asked).toEqual([1, 2]);
  });

  it("turns the short way from one look to the next, and never over the head", () => {
    const looks = [[-10, 1, 1.6], [-10, -1, 1.6]];
    const nearly = walkCamera(walkWay([[0, 0, 0], [0.1, 0, 0]]), 1.6, sky);
    for (let u = 0; u <= 1; u += 0.05) {
      const look = facing(nearly(u, (n) => looks[n]!));
      expect(look.x).toBeLessThan(-0.9);
      expect(Math.abs(look.z)).toBeLessThan(1e-6);
    }
  });

  it("turns round step by step where its way goes back on itself, a little before it does", () => {
    const back = walkCamera(walkWay([[0, 0, 0], [4, 0, 0], [0, 0, 0]]), 1.6, sky);
    const looks = Array.from({ length: 401 }, (_, n) => facing(back(n / 400, ahead)));
    expect(looks[0]!.x).toBeCloseTo(1, 6);
    expect(looks[400]!.x).toBeCloseTo(-1, 6);
    // Eight metres in 400 steps: two centimetres of the way each, and never more than a few degrees round.
    for (const [n, look] of looks.slice(1).entries()) expect(look.angleTo(looks[n]!)).toBeLessThan(0.08);
  });

  it("walks a machine drawn with Y up too", () => {
    const { position, target } = walkCamera(walkWay([[0, 0, 0], [0, 0, 5]]), 1.5, [0, 1, 0])(0.5, ahead);
    expect(position[1]).toBeCloseTo(1.5, 6);
    expect(facing({ position, target }).z).toBeCloseTo(1, 6);
  });
});

describe("walkedInto", () => {
  const box = (size: [number, number, number], at: [number, number, number]) => {
    const mesh = new Mesh(new BoxGeometry(...size), new MeshStandardMaterial());
    mesh.position.set(...at);
    return mesh;
  };
  const up = new Vector3(0, 0, 1);
  const straight = Array.from({ length: 41 }, (_, n) => new Vector3(n * 0.25, 0, 0));

  it("finds a gate across the way with where it stands, and not what is beside it, overhead or stepped over", () => {
    const [gate, post, beam, duct] = [box([0.05, 2, 2], [6.1, 0, 1]), box([0.1, 0.1, 2], [3, 0.5, 1]), box([0.2, 4, 0.2], [4, 0, 2.4]), box([0.3, 4, 0.1], [5, 0, 0.05])];
    const model = new Group().add(gate, post, beam, duct);
    model.updateWorldMatrix(true, true);
    const met = walkedInto(placedIn(model, () => false), straight, up, 1.7);
    expect(met.map(({ piece, near }) => [piece.mesh === gate, near])).toEqual([[true, 24]]);
  });
});
