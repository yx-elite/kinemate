import { BoxGeometry, type BufferGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, ShaderMaterial, type WebGLRenderer, type WebGLRenderTarget } from "three";
import { expect, it, vi } from "vitest";
import { createLines } from "./lines.ts";
import type { Screen } from "./screen.ts";

it("lets go of the lines of a shape together with the shape", async () => {
  const box = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  const machine = new Group().add(box);
  const scene = new Scene().add(machine);
  const camera = new PerspectiveCamera();
  camera.position.z = 5;
  scene.updateMatrixWorld();
  camera.updateMatrixWorld();
  const drawn: BufferGeometry[] = [];
  const picture = { width: 100, height: 100 } as WebGLRenderTarget;
  const screen = { pass: () => new ShaderMaterial(), warm() {}, cover() {}, draw: () => drawn.push(box.geometry), size: picture, guide: picture };
  const compiled: unknown[] = [];
  const renderer = { shadowMap: {}, setRenderTarget() {}, compile: (things: Group) => compiled.push((things.children[0] as Mesh).material) };
  const lines = createLines(renderer as unknown as WebGLRenderer, scene, screen as unknown as Screen);
  const things = [{ thing: machine, strength: 1 }];
  const shape = box.geometry;
  const own = box.material;

  await lines.warm(camera, things);
  expect(compiled[0]).toBeInstanceOf(ShaderMaterial);
  const draw = () => lines.draw(camera, new Matrix4(), things, picture, { wide: 1, near: 1, far: 2 });
  draw();
  draw();
  // The shape itself, and its material, are back after each picture.
  expect([box.geometry, box.material]).toEqual([shape, own]);
  expect(drawn[0]).not.toBe(shape);
  expect(drawn[1]).toBe(drawn[0]);

  const gone = vi.fn();
  drawn[0]!.addEventListener("dispose", gone);
  shape.dispose();
  expect(gone).toHaveBeenCalledOnce();
  lines.dispose();
  expect(gone).toHaveBeenCalledOnce();
});
