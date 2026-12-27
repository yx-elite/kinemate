import { stageDusk, stageFactory } from "@kinemate/design/tokens";
import { Box3, BoxGeometry, Color, Fog, InstancedMesh, type Material, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PMREMGenerator, Scene, Vector2, Vector3, type WebGLRenderTarget } from "three";
import type { HallKit } from "../factory/hall.ts";
import { without } from "./guide.ts";
import type { Ground, StageParts } from "./parts.ts";
import { surfaceUniforms, wear } from "./surface.ts";

// The factory at dusk: the same hall, lit only by the lamps under its roof, so the machine stands out.
// The hall itself is drawn once, from its middle, as the light that falls on the machine and shows in its metal.

/** How strong each light is at dusk: a share of what the Look page chose for the light and the reflections, or its own strength. */
const DUSK = { key: 0.5625, soft: 0.625, fill: 0.3, reflections: 1.07, lamp: 24, air: { near: 0.55, far: 0.9 } };
/** How far apart the strips of light hang, along and across them, their size, and how high, in metres. */
const STRIP = { alongX: 5.2, alongY: 4.6, long: 2.6, wide: 0.26, high: 8 };
/** The room map: from how high it is taken, in metres, how many pixels wide it is, and the light the first bounce starts from and the second keeps. */
const MAP = { high: 1.9, size: 512, first: 1.1, second: 0.12 };

export function createDusk({ renderer, scene, camera, machine, fading, over, factory, disc, shadowFloor, key, sky, fill }: StageParts, ground: Ground) {
  const box = new BoxGeometry(1, 1, 1);
  const glow = new MeshBasicMaterial({ color: new Color(stageDusk.lamp).multiplyScalar(DUSK.lamp) });
  const casing = new MeshStandardMaterial({ color: stageFactory.lampHousing, roughness: 0.5, metalness: 0.4 });
  const air = new Color(stageDusk.air);
  let strips: InstancedMesh[] = [];
  /** The hall's own floors, in whose place the worn one shows, and its lamps with their own colour. */
  let floors: Mesh[] = [];
  let lamps: { material: MeshBasicMaterial; own: Color }[] = [];
  let map: WebGLRenderTarget | undefined;
  /** The light of a room with no light, as big as the map: a solid's shader is made for one size. */
  let blank: WebGLRenderTarget | undefined;
  /** The hall that is dressed, and the one the map shows. */
  let dressed: string | undefined;
  let mapped: string | undefined;

  /** Finds the pieces of the hall that shows now, and hangs the strips of light in it, once for each hall. */
  function dress() {
    const { hall, group, standing } = factory;
    if (dressed === standing) return;
    dressed = standing;
    floors = [];
    const found = new Map<Material, MeshBasicMaterial>();
    const walls = new Box3();
    const laid = new Box3();
    hall.updateWorldMatrix(true, true);
    const named = (material: Material, ...names: (keyof HallKit)[]) => (names as string[]).includes(material.name);
    hall.traverse((piece) => {
      if (!(piece instanceof Mesh)) return;
      const material = piece.material as Material;
      if (named(material, "floor", "yard")) floors.push(piece);
      if (named(material, "floor") && material instanceof MeshStandardMaterial) {
        laid.expandByObject(piece);
        surfaceUniforms.kmCoated.value = material.roughness < 0.5 ? 1 : 0;
        surfaceUniforms.kmPaint.value.copy(material.color);
      }
      if (named(material, "wall")) walls.expandByObject(piece);
      if (material instanceof MeshBasicMaterial && named(material, "lampLight", "skylight")) found.set(material, material);
      wear(material, named(material, "paint") ? "worn" : "solid");
    });
    surfaceUniforms.kmLaid.value.set(laid.min.x, laid.min.y, laid.max.x, laid.max.y);
    lamps = [...found.values()].map((material) => ({ material, own: material.color.clone() }));
    const { x, y, z } = group.position;
    const reach = new Vector2(walls.max.x - walls.min.x, walls.max.y - walls.min.y).divideScalar(2);
    const across = Math.max(1, Math.floor((2 * reach.x) / STRIP.alongX));
    const along = Math.max(1, Math.floor((2 * reach.y) / STRIP.alongY));
    const first = new Vector3(x - ((across - 1) / 2) * STRIP.alongX, y - ((along - 1) / 2) * STRIP.alongY, z + STRIP.high);
    const many = (material: Material, up: number, long: number, wide: number, high: number) => {
      const mesh = new InstancedMesh(box, material, across * along);
      for (let at = 0; at < across * along; at++)
        mesh.setMatrixAt(at, new Matrix4().makeScale(long, wide, high).setPosition(first.x + (at % across) * STRIP.alongX, first.y + Math.floor(at / across) * STRIP.alongY, first.z + up));
      mesh.visible = false;
      return mesh;
    };
    clear();
    strips = [many(glow, 0, STRIP.long, STRIP.wide, 0.03), many(casing, 0.06, STRIP.long + 0.08, STRIP.wide + 0.07, 0.09)];
    scene.add(...strips);
    // The pools of light on the floor lie under the strips.
    surfaceUniforms.kmHall.value.set(first.x, first.y, z);
    surfaceUniforms.kmLamps.value = STRIP.high;
    surfaceUniforms.kmPitch.value.set(STRIP.alongX, STRIP.alongY);
    surfaceUniforms.kmWalls.value.copy(reach);
  }
  const clear = () => {
    scene.remove(...strips);
    for (const strip of strips) strip.dispose();
    strips = [];
  };

  function darkness() {
    const maker = new PMREMGenerator(renderer);
    const made = maker.fromScene(new Scene(), 0, 0.1, 1, { size: MAP.size });
    maker.dispose();
    return made;
  }
  /** Draws the hall from its middle, twice, so that light which bounced once lights the next picture. */
  function drawMap() {
    const maker = new PMREMGenerator(renderer);
    const position = factory.group.position.clone();
    position.z += MAP.high;
    surfaceUniforms.kmMapAt.value.copy(position);
    factory.facing(position);
    const undo = light();
    // Too far away to see: with no air at all, every solid would need another shader.
    if (scene.fog instanceof Fog) scene.fog = new Fog(air, 1e5, 1e6);
    key.intensity = fill.intensity = 0;
    for (const strip of strips) strip.visible = true;
    surfaceUniforms.kmMirror.value = 1;
    let made: WebGLRenderTarget | undefined;
    without([machine, fading, ...over, factory.handles], () => {
      for (const strength of [MAP.first, MAP.second]) {
        sky.intensity = strength;
        scene.environment = (made ?? blank)!.texture;
        scene.environmentIntensity = 0.8;
        const next = maker.fromScene(scene, 0, 0.1, 200, { size: MAP.size, position });
        made?.dispose();
        made = next;
      }
    });
    surfaceUniforms.kmMirror.value = 0;
    undo();
    factory.facing(camera.position);
    maker.dispose();
    map?.dispose();
    map = made;
  }

  /** Turns the stage's lights down and the lamps on. Gives the way back. */
  function light(): () => void {
    const was = { environment: scene.environment, environmentIntensity: scene.environmentIntensity, background: scene.background, fog: scene.fog };
    const turned = scene.environmentRotation.clone();
    const lit = { key: key.intensity, soft: key.shadow.radius, sky: sky.intensity, fill: fill.intensity };
    const hidden = [...floors, disc, shadowFloor].filter((thing) => thing.visible);
    Object.assign(scene, { environment: (map ?? (blank ??= darkness())).texture, environmentIntensity: was.environmentIntensity * DUSK.reflections, background: air });
    if (was.fog instanceof Fog) scene.fog = new Fog(air, was.fog.near * DUSK.air.near, was.fog.far * DUSK.air.far);
    scene.environmentRotation.set(0, 0, 0);
    key.intensity *= DUSK.key;
    key.shadow.radius *= DUSK.soft;
    fill.intensity *= DUSK.fill;
    sky.intensity = 0;
    for (const thing of hidden) thing.visible = false;
    // Seen from over them, they would stand before the machine.
    for (const strip of strips) strip.visible = camera.position.z < surfaceUniforms.kmHall.value.z + STRIP.high;
    for (const { material, own } of lamps) material.color.copy(own).multiplyScalar(DUSK.lamp);
    ground.visible = true;
    surfaceUniforms.kmReal.value = surfaceUniforms.kmHallOn.value = 1;
    return () => {
      surfaceUniforms.kmReal.value = surfaceUniforms.kmHallOn.value = 0;
      Object.assign(scene, was);
      scene.environmentRotation.copy(turned);
      key.intensity = lit.key;
      key.shadow.radius = lit.soft;
      fill.intensity = lit.fill;
      sky.intensity = lit.sky;
      for (const thing of hidden) thing.visible = true;
      for (const strip of strips) strip.visible = false;
      for (const { material, own } of lamps) material.color.copy(own);
      ground.visible = false;
    };
  }

  return {
    /** Gets ready for the hall that stands now. While you drag its aisle line, `resting` is false and the light of the hall before stays. */
    prepare(resting: boolean) {
      const { standing } = factory;
      dress();
      if (standing === mapped || (map && !resting)) return false;
      drawMap();
      mapped = standing;
      return true;
    },
    dress,
    light,
    /** The hall's own floors, in whose place the worn one shows. */
    get floors(): readonly Mesh[] {
      return floors;
    },
    /** The strips of light: they show in the floor's mirror by the room map already. */
    get strips(): readonly InstancedMesh[] {
      return strips;
    },
    /** The graphics chip lost everything: the map is drawn again. */
    forget() {
      map?.dispose();
      blank?.dispose();
      map = blank = mapped = undefined;
    },
    dispose() {
      clear();
      map?.dispose();
      blank?.dispose();
      for (const thing of [box, glow, casing]) thing.dispose();
    },
  };
}
