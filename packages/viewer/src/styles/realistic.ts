import {
  AgXToneMapping,
  DepthTexture,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  Matrix4,
  Mesh,
  NearestFilter,
  type Object3D,
  PerspectiveCamera,
  RepeatWrapping,
  type Texture,
  UnsignedByteType,
  UnsignedIntType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from "three";
import { createDusk } from "./dusk.ts";
import { type Guide, type Guided, KIND, onlyWith, without } from "./guide.ts";
import type { Ground, StageParts } from "./parts.ts";
import { inDisc } from "./scatter.ts";
import type { Screen } from "./screen.ts";
import { BIGGER, FINISH, NOISE, SHADE, SHADE_BLUR, SMALLER, STEADY } from "./shaders.ts";
import { createSurface, SHADOW_MEETS } from "./surface.ts";

/** How far a gap's shade reaches, and how round an edge is: a share of the machine's radius, and at most, in metres. */
const REACH = { share: 0.3, most: 0.9 };
const ROUND = { share: 0.002, most: 0.0025 };
/** How wide the lamps spread the light that casts shadows, in radians for each step of the light's softness. */
const SPREAD = 0.016;
/** The floor mirrors nothing with a smaller radius, in metres: it would be lost in the floor's blur. */
const SMALLEST_MIRRORED = 0.07;
/** At dusk, how much of the lamps' glow lies over the picture, and how much brighter the lens is than the Look page's Brightness says. */
const GLOW = { share: 0.035, over: 1.6, steps: 6 };
const EXPOSURE = 1.31;
/** How much a picture is sharpened, from 0 to 1. A moving one is made of pictures that moved, so it is softer. */
const SHARP = { resting: 0.6, moving: 0.6 };

/** One picture of the realistic style: its number among those added up, whether the floor mirrors the machine, how many samples each pixel of a moving view takes, and what the camera sees, when it is steadied by the picture before it. */
export type Realistic = { turn: number; mirror: boolean; samples: number; saw?: Matrix4 };

/** The realistic style: worn metal, paint and floors, edges a little round, shade in each gap, and in the factory the light of its lamps at dusk. */
export function createRealistic(parts: StageParts, ground: Ground, screen: Screen, guide: Guide) {
  const { renderer, scene, camera, machine, fading, factory, disc, shadowFloor, key, radius } = parts;
  const surface = createSurface();
  const { uniforms, wear, wearShade } = surface;
  wear(ground.material, "floor");
  wearShade(shadowFloor.material);
  const dusk = createDusk(parts, ground, surface);

  const reads = { tDepth: null, tGuide: null, uToView: new Matrix4(), uPixel: new Vector2() };
  const shade = screen.pass(SHADE, { ...reads, uReach: REACH.most, uScale: 1, uTurn: 0 });
  const shadeBlur = screen.pass(SHADE_BLUR, { tShade: null, uPixel: new Vector2() });
  const steady = screen.pass(STEADY, { ...reads, tFrom: null, tBefore: null, uToWorld: new Matrix4(), uNow: new Matrix4(), uThen: new Matrix4(), uFresh: 1 });
  const smaller = screen.pass(SMALLER, { tFrom: null, uPixel: new Vector2(), uOver: 0 });
  const bigger = screen.pass(BIGGER, { tFrom: null, uPixel: new Vector2() }, "add");
  const finish = screen.pass(FINISH, { tFrom: null, tGlow: null, uGlow: 0, uAspect: 1, uFilm: 0, uPunch: 0, uSoft: false, uSharp: 0, toneMappingExposure: 1 });
  const noisy = screen.pass(NOISE, {});

  let noise: WebGLRenderTarget | undefined;
  /** The picture before this one, in light, and what the camera saw in it. */
  let before: { picture: Texture; saw: Matrix4 } | undefined;
  /** The shadow last drawn: whether it is the one of this style, with its light in its own place. */
  let shadowIsOurs = false;
  const inHall = () => factory.group.visible;
  const pixelOf = ({ width, height }: { width: number; height: number }) => new Vector2(1 / width, 1 / height);

  /** Draws the soft shade in every gap, for the solids to read. */
  function drawShade(turn: number) {
    const sharp = () => ({ minFilter: NearestFilter, magFilter: NearestFilter });
    const rough = screen.picture("shade", sharp, 0.5);
    const even = screen.picture("shade even", sharp, 0.5);
    const uPixel = pixelOf(rough);
    screen.cover(shade, rough, { tDepth: screen.guide.depthTexture, tGuide: screen.guide.texture, uToView: camera.projectionMatrixInverse, uPixel, uReach: Math.min(REACH.most, radius() * REACH.share), uScale: camera.projectionMatrix.elements[5]! * rough.height * 0.5, uTurn: turn });
    screen.cover(shadeBlur, even, { tShade: rough.texture, uPixel });
    uniforms.kmShade.value = even.texture;
    uniforms.kmGuide.value = screen.guide.texture;
    uniforms.kmPixel.value = 2 / (camera.projectionMatrix.elements[5]! * screen.size.height);
    uniforms.kmRound.value = Math.min(ROUND.most, radius() * ROUND.share);
    uniforms.kmTurn.value = turn;
  }

  // The mirror in the floor: what the camera would see from below it.
  const under = new PerspectiveCamera();
  under.matrixAutoUpdate = under.matrixWorldAutoUpdate = false;
  const place = new Matrix4();
  /** What is too small to see in the floor. */
  const tooSmall = (from: Object3D) => {
    const small: Object3D[] = [];
    from.traverseVisible((piece) => {
      if (!(piece instanceof Mesh)) return;
      const { geometry } = piece;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      place.copy(piece.matrixWorld);
      if (piece instanceof InstancedMesh) {
        // Its copies are all one size, but one that hides has none.
        piece.getMatrixAt(0, place);
        place.premultiply(piece.matrixWorld);
      }
      const scale = place.getMaxScaleOnAxis();
      if (scale > 0 && geometry.boundingSphere!.radius * scale < SMALLEST_MIRRORED) small.push(piece);
    });
    return small;
  };
  function drawMirror() {
    const mirror = screen.picture("mirror", () => ({ depthBuffer: true, depthTexture: new DepthTexture(Math.ceil(screen.size.width / 2), Math.ceil(screen.size.height / 2), UnsignedIntType), generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter }), 0.5);
    // Flipped over the floor, and its picture from left to right too, so that every face still turns the right way.
    under.matrixWorld.makeScale(1, 1, -1).setPosition(0, 0, 2 * ground.position.z).multiply(camera.matrixWorld).multiply(place.makeScale(-1, 1, 1));
    under.matrixWorldInverse.copy(under.matrixWorld).invert();
    under.projectionMatrix.copy(camera.projectionMatrix);
    under.projectionMatrix.elements[8] *= -1;
    under.projectionMatrixInverse.copy(under.projectionMatrix).invert();
    const { background } = scene;
    scene.background = null;
    uniforms.kmMirror.value = 1;
    without([ground, ...dusk.strips, ...tooSmall(machine), ...tooSmall(factory.hall)], () => screen.draw(scene, under, mirror));
    uniforms.kmMirror.value = 0;
    scene.background = background;
    uniforms.kmMirrored.value = mirror.texture;
    uniforms.kmMirroredDepth.value = mirror.depthTexture;
    uniforms.kmMirrorSize.value.set(mirror.width, mirror.height);
    uniforms.kmMirrorSpan.value.set(camera.near, camera.far);
    uniforms.kmMirrorPlace.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(under.projectionMatrix).multiply(under.matrixWorldInverse);
  }

  /** Moves the light that casts the shadows a little aside: the sum of many such pictures has wide soft shadows. Gives the way back. */
  function lightAside(turn: number) {
    const at = key.position.clone();
    const from = at.clone().sub(key.target.position);
    const side = new Vector3(1, 0, 0).cross(from).normalize();
    const [a, b] = inDisc(turn, 2, 3);
    const spread = SPREAD * key.shadow.radius * from.length();
    key.position.addScaledVector(side, a * spread).addScaledVector(side.cross(from).normalize(), b * spread);
    key.updateMatrixWorld();
    return () => {
      key.position.copy(at);
      key.updateMatrixWorld();
    };
  }

  /** Has every solid wear this style, those of a model that isn't on the stage yet too. */
  function dress(machines: readonly Object3D[]) {
    if (!noise) {
      noise = new WebGLRenderTarget(1024, 1024, { depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy: 8, type: UnsignedByteType });
      screen.cover(noisy, noise);
      uniforms.kmNoise.value = noise.texture;
    }
    for (const thing of machines)
      thing.traverse((piece) => {
        if (piece instanceof Mesh) for (const material of [piece.material].flat() as Material[]) wear(material);
      });
    ground.receiveShadow = shadowFloor.visible;
    if (inHall()) dusk.dress();
  }

  /** What the guide shows. `made` is a model that isn't on the stage yet, in the machine's place. */
  const guided = (made: Object3D = machine): Guided[] => [{ thing: made, kind: KIND.machine }, ...(inHall() ? [{ thing: factory.group, kind: KIND.hall }] : []), { thing: ground, kind: KIND.floor }];

  return {
    /** Has the graphics chip make every shader of this style beside the page. `made` is a model that isn't on the stage yet. */
    warm(made?: Object3D) {
      dress(made ? [machine, fading, made] : [machine, fading]);
      const undo = inHall() ? dusk.light() : undefined;
      uniforms.kmReal.value = 1;
      renderer.setRenderTarget(screen.guide);
      for (const thing of [machine, fading, ...(made ? [made] : []), ...(inHall() ? [factory.hall, ground, ...dusk.strips] : [disc, shadowFloor])]) renderer.compile(thing, camera, scene);
      renderer.setRenderTarget(null);
      uniforms.kmReal.value = 0;
      undo?.();
      guide.warm(camera, guided(made));
      screen.warm([shade, shadeBlur, steady, smaller, bigger], [finish]);
    },
    /** Gets everything ready for a picture: what the solids wear, and the hall's light. Says whether that changed the picture. */
    prepare(resting: boolean) {
      dress([machine, fading]);
      return inHall() && dusk.prepare(resting);
    },
    /** Draws the light of one picture, before a lens and a film turn it into colours: packed when it was steadied, else bare. */
    draw({ turn, mirror, samples, saw }: Realistic): Texture {
      without(inHall() ? dusk.floors : [], () => guide.draw(camera, guided()));
      drawShade(turn);
      const undo = inHall() ? dusk.light() : undefined;
      uniforms.kmReal.value = 1;
      const back = turn > 0 ? lightAside(turn) : undefined;
      if (back || !shadowIsOurs) renderer.shadowMap.needsUpdate = true;
      shadowIsOurs = !back;
      const lit = samples ? screen.picture(`lit ${samples}`, () => ({ depthBuffer: true, samples })) : screen.picture("lit", () => ({ depthBuffer: true, depthTexture: screen.guide.depthTexture! }));
      const shown = inHall() ? [machine, fading, factory.group, ground, ...dusk.strips] : [machine, fading, disc, shadowFloor];
      // Concrete is too dull to mirror the machine: that drawing is saved.
      const mirrors = mirror && inHall() && uniforms.kmCoated.value === 1;
      uniforms.kmMirrors.value = mirrors ? 1 : 0;
      without([factory.handles], () =>
        onlyWith(scene, shown, () => {
          if (mirrors) drawMirror();
          const own = Object.fromEntries(Object.keys(SHADOW_MEETS).map((name) => [name, shadowFloor.material[name as keyof typeof SHADOW_MEETS]]));
          Object.assign(shadowFloor.material, SHADOW_MEETS);
          uniforms.kmDisc.value = disc.material.alphaMap;
          uniforms.kmDiscAt.value.set(disc.position.x, disc.position.y, disc.scale.x, disc.visible ? disc.material.opacity : 0);
          uniforms.kmBacked.value = scene.background ? 1 : 0;
          screen.draw(scene, camera, lit, !samples);
          Object.assign(shadowFloor.material, own);
        }),
      );
      back?.();
      undo?.();
      uniforms.kmReal.value = 0;
      if (!saw) return lit.texture;
      const into = screen.picture(before?.picture === screen.picture("steady 0").texture ? "steady 1" : "steady 0");
      screen.cover(steady, into, { tDepth: screen.guide.depthTexture, tGuide: screen.guide.texture, uToView: camera.projectionMatrixInverse, uPixel: pixelOf(screen.size), tFrom: lit.texture, tBefore: before?.picture ?? null, uToWorld: camera.matrixWorld, uNow: saw, uThen: before?.saw ?? saw, uFresh: before ? 0 : 1 });
      return into.texture;
    },
    /** Remembers `picture` as the one before the next, which saw things as `saw`. With nothing the next one starts afresh. */
    follow(picture?: Texture, saw?: Matrix4) {
      before = picture && saw ? { picture, saw: saw.clone() } : undefined;
    },
    /** The light of a packed `picture` as colours on `into`, or the canvas. */
    finish(picture: Texture, into: WebGLRenderTarget | null, moving: boolean) {
      const hall = inHall();
      const soft = renderer.toneMapping === AgXToneMapping;
      if (hall) {
        // The lamps' glow: what is very bright, smaller and smaller, then added back up.
        const steps = Array.from({ length: GLOW.steps }, (_, step) => screen.picture(`glow ${step}`, undefined, 0.5 ** (step + 1)));
        steps.forEach((step, at) => {
          const from = at ? steps[at - 1]! : undefined;
          screen.cover(smaller, step, { tFrom: from?.texture ?? picture, uPixel: pixelOf(from ?? screen.size), uOver: from ? 0 : GLOW.over });
        });
        for (let at = steps.length - 1; at > 0; at--) screen.cover(bigger, steps[at - 1]!, { tFrom: steps[at]!.texture, uPixel: pixelOf(steps[at]!) });
      }
      screen.cover(finish, into, {
        tFrom: picture,
        tGlow: hall ? screen.picture("glow 0", undefined, 0.5).texture : null,
        uGlow: hall ? GLOW.share : 0,
        uAspect: screen.size.width / screen.size.height,
        uFilm: hall ? 1 : 0,
        uPunch: hall ? (soft ? 0.35 : 1) : 0,
        // The dark hall has lamps in the picture, which only the soft tone keeps from burning out.
        uSoft: hall || soft,
        uSharp: moving ? SHARP.moving : SHARP.resting,
        toneMappingExposure: renderer.toneMappingExposure * (hall ? EXPOSURE : 1),
      });
    },
    /** Another picture drew the shadow its own way: the next one of this style draws it again. */
    shadowGone() {
      shadowIsOurs = false;
    },
    /** The graphics chip lost everything it held. */
    forget() {
      noise?.dispose();
      noise = before = undefined;
      shadowIsOurs = false;
      dusk.forget();
    },
    dispose() {
      noise?.dispose();
      dusk.dispose();
    },
  };
}
