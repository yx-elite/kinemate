import { BoxGeometry, type BufferGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, ShaderMaterial, Vector3, type WebGLRenderer, type WebGLRenderTarget } from "three";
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

it("draws a piece as its own look says, with a material that goes with its shape", () => {
  const machine = new Group();
  const scene = new Scene().add(machine);
  const camera = new PerspectiveCamera();
  camera.position.z = 5;
  const solid = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  const look = { strength: { value: 0.5 }, there: { value: 1 }, into: new Vector3(0, 1, 0), wide: 2, through: { value: 0 }, bare: false };
  solid.userData.line = look;
  const quiet = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  machine.add(solid, quiet);
  scene.updateMatrixWorld();
  camera.updateMatrixWorld();
  const picture = { width: 100, height: 100 } as WebGLRenderTarget;
  const seen: { material: ShaderMaterial; quiet: boolean }[] = [];
  const screen = { pass: () => new ShaderMaterial(), warm() {}, cover() {}, draw: () => seen.push({ material: solid.material as unknown as ShaderMaterial, quiet: quiet.visible }), size: picture, guide: picture };
  const lines = createLines({ shadowMap: {} } as unknown as WebGLRenderer, scene, screen as unknown as Screen);
  const draw = () => lines.draw(camera, new Matrix4(), [{ thing: machine, strength: 1, takes: ({ userData }) => Boolean(userData.line) }], picture, { wide: 1, near: 1, far: 2 });
  draw();
  look.through.value = 0.3;
  draw();
  const [{ material }] = seen as [(typeof seen)[number]];
  expect(material.uniforms.uStrength).toBe(look.strength);
  // What shows through a solid is drawn past the depth that is there.
  expect([seen[1]!.material, material.depthTest, seen[0]!.quiet, quiet.visible]).toEqual([material, false, false, true]);
  const gone = vi.fn();
  material.addEventListener("dispose", gone);
  solid.geometry.dispose();
  expect(gone).toHaveBeenCalledOnce();
});
