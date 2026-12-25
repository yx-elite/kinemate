import { viewCube } from "@kinemate/design/tokens";
import { locale, t } from "@kinemate/words";
import {
  BackSide,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  LatheGeometry,
  Light,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  NoToneMapping,
  NotEqualStencilFunc,
  type Object3D,
  PerspectiveCamera,
  Raycaster,
  ReplaceStencilOp,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  type Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { bevelledCube } from "./cube-shape.ts";
import type { ViewSide } from "./views.ts";

// The view cube is a small 3D scene of its own, in its own canvas, so pointing at it never draws
// the machine again. Lengths are in cube edges, in the workspace's frame: Z up, front at -Y.

/** The cut on the cube, in cube edges: the bevel on each edge, the extra cut that makes each corner a hexagon, and the seam between the tiles. */
const CUT = { bevel: 0.06, corner: 0.06, seam: 0.016 };
/** A point this close to an edge of the cube, in cube edges, is on that edge or corner. */
const EDGE_ZONE = 0.16;
/** The compass ring the cube stands on: inner and outer radius, and its top, in cube edges. */
const RING = { inner: 0.92, outer: 1.14, top: -0.5 };
/** The axes start at the cube's front left bottom corner, and are this long. */
const AXES = { x: 1.6, y: 1.6, z: 1.3 } as const;
const ORIGIN = new Vector3(-0.5, -0.5, -0.5);
/** The letter at the end of each axis: how big it is, and how far beyond the axis's dot. */
const LABEL = { size: 0.34, gap: 0.2 };
/** How narrow the camera's view is, in degrees. */
const FIELD = 22;
/**
 * How far from the cube's middle anything reaches: the axis letters, the ring and the cube's
 * corners. The camera turns around the middle, and stands just far enough back that all of it
 * stays in the box from any side.
 */
const REACH = Math.max(
  ...(["x", "y", "z"] as const).map((name, axis) => {
    const end = ORIGIN.clone().setComponent(axis, ORIGIN.getComponent(axis) + AXES[name] + LABEL.gap);
    return end.length() + LABEL.size * 0.35;
  }),
  Math.hypot(RING.outer, -RING.top + 0.07),
  Math.sqrt(0.75),
);
const DISTANCE = (REACH / Math.sin(((FIELD / 2) * Math.PI) / 180)) * 1.04;

/** The faces, and which ways are right and up on each name, so it reads upright: from the front for the top and bottom. */
const FACES = [
  { name: "right", side: [1, 0, 0], right: [0, 1, 0], up: [0, 0, 1] },
  { name: "left", side: [-1, 0, 0], right: [0, -1, 0], up: [0, 0, 1] },
  { name: "back", side: [0, 1, 0], right: [-1, 0, 0], up: [0, 0, 1] },
  { name: "front", side: [0, -1, 0], right: [1, 0, 0], up: [0, 0, 1] },
  { name: "top", side: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0] },
  { name: "bottom", side: [0, 0, -1], right: [1, 0, 0], up: [0, -1, 0] },
] as const satisfies { name: string; side: ViewSide; right: ViewSide; up: ViewSide }[];

type Colours = (typeof viewCube)["light" | "dark"];
/** How big a name on a face is, one of a single letter, such as the Chinese 前, and the most of the face's width it takes: a longer one is written smaller. All in face widths. */
const NAME = { size: 0.2, letter: 0.5, most: 0.88 };
/** How much of its colour a see-through face keeps, near and far. The names on it stay solid. */
const GLASS = { light: { near: 0.5, far: 0.32 }, dark: { near: 0.52, far: 0.4 } };

/** The side a point on the cube's surface looks from: its face, or the edge or corner it is near. */
function sideAt(point: Vector3): ViewSide {
  const zone = (value: number) => (Math.abs(value) > 0.5 - EDGE_ZONE ? Math.sign(value) : 0) as -1 | 0 | 1;
  return [zone(point.x), zone(point.y), zone(point.z)];
}

const same = (a: ViewSide | null, b: ViewSide | null) => a !== null && b !== null && a.every((value, axis) => value === b[axis]);

/** The font the page writes in, for the names on the cube. */
const pageFont = () => getComputedStyle(document.body).fontFamily || "sans-serif";

/** A square canvas to draw a picture on, and the texture that shows it. */
function picture(size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return { context: canvas.getContext("2d")!, texture };
}

/** Draws one face: its colour, as strong as `fill` says, the see-through lime mark while it is under the pointer, and its name. */
function drawFace(context: CanvasRenderingContext2D, face: (typeof FACES)[number], colours: Colours, fill: number, picked: boolean) {
  const size = context.canvas.width;
  context.clearRect(0, 0, size, size);
  context.globalAlpha = fill;
  context.fillStyle = colours.face;
  context.fillRect(0, 0, size, size);
  context.globalAlpha = 1;
  if (picked) {
    const inset = size * 0.045;
    context.beginPath();
    context.roundRect(inset, inset, size - 2 * inset, size - 2 * inset, size * 0.09);
    context.globalAlpha = colours === viewCube.dark ? 0.6 : 0.42;
    context.fillStyle = colours.pick;
    context.fill();
    context.globalAlpha = 1;
    context.lineWidth = size * 0.02;
    context.strokeStyle = colours.pick;
    context.stroke();
  }
  context.save();
  context.translate(size / 2, size / 2);
  context.fillStyle = colours.text;
  const name = t(`cube.face.${face.name}`).toLocaleUpperCase(locale());
  const font = (tall: number) => `700 ${Math.round(size * tall)}px ${pageFont()}`;
  const tall = name.length === 1 ? NAME.letter : NAME.size;
  context.font = font(tall);
  context.font = font(tall * Math.min(1, (size * NAME.most) / context.measureText(name).width));
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(name, 0, size * 0.01);
  context.restore();
}

/** Draws the ring's marks: a tick every 5 degrees, longer every 45, and the four points of the compass, north at the back. */
function drawRing(context: CanvasRenderingContext2D, colours: Colours) {
  const size = context.canvas.width;
  const scale = size / 2 / RING.outer;
  context.clearRect(0, 0, size, size);
  context.save();
  context.translate(size / 2, size / 2);
  context.strokeStyle = colours.ringMark;
  context.fillStyle = colours.ringMark;
  // A fine line along both rims, so a light ring still stands out on a light stage.
  context.globalAlpha = 0.45;
  context.lineWidth = size * 0.003;
  for (const radius of [RING.inner + 0.012, RING.outer - 0.012]) {
    context.beginPath();
    context.arc(0, 0, radius * scale, 0, 2 * Math.PI);
    context.stroke();
  }
  for (let angle = 0; angle < 360; angle += 5) {
    if (angle % 90 === 0) continue;
    context.save();
    context.rotate((angle * Math.PI) / 180);
    context.globalAlpha = angle % 45 === 0 ? 0.9 : 0.55;
    context.lineWidth = angle % 45 === 0 ? size * 0.006 : size * 0.004;
    context.beginPath();
    context.moveTo(0, -(RING.inner + 0.04) * scale);
    context.lineTo(0, -(RING.inner + (angle % 45 === 0 ? 0.14 : 0.09)) * scale);
    context.stroke();
    context.restore();
  }
  context.globalAlpha = 0.85;
  context.font = `600 ${Math.round(size * 0.07)}px ${pageFont()}`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (const [point, angle] of [
    ["north", 0],
    ["east", 90],
    ["south", 180],
    ["west", 270],
  ] as const) {
    context.save();
    context.rotate((angle * Math.PI) / 180);
    context.fillText(t(`cube.compass.${point}`), 0, -((RING.inner + RING.outer) / 2 + 0.02) * scale);
    context.restore();
  }
  context.restore();
}

/** A letter that always faces the camera, for an axis. */
function axisLabel(letter: string, colour: string): Sprite {
  const { context, texture } = picture(128);
  context.fillStyle = colour;
  context.font = `500 88px ${pageFont()}`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(letter, 64, 58);
  const sprite = new Sprite(new SpriteMaterial({ map: texture, transparent: true, toneMapped: false }));
  sprite.scale.setScalar(LABEL.size);
  return sprite;
}

/** Colours only the part of the cube that is near one edge or corner: the one under the pointer. */
function edgeTint(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { side: { value: new Vector3() }, colour: { value: new Color() }, zone: { value: 0.5 - EDGE_ZONE } },
    vertexShader: "varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      uniform vec3 side; uniform vec3 colour; uniform float zone; varying vec3 vAt;
      void main() {
        vec3 near = sign(vAt) * step(zone, abs(vAt));
        if (any(notEqual(near, side))) discard;
        gl_FragColor = vec4(colour, 0.45);
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * Fades toward the back of the cube: `colour` at the front, blending into `behind` and to
 * `farAlpha` at the back, so the seams and the outline nearest the camera stand out most.
 */
function fadeToBack(farAlpha: number): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { colour: { value: new Color() }, behind: { value: new Color() }, middle: { value: DISTANCE }, farAlpha: { value: farAlpha } },
    vertexShader: "varying float vDepth; void main() { vec4 seen = modelViewMatrix * vec4(position, 1.0); vDepth = -seen.z; gl_Position = projectionMatrix * seen; }",
    fragmentShader: `
      uniform vec3 colour; uniform vec3 behind; uniform float middle; uniform float farAlpha; varying float vDepth;
      void main() {
        float near = clamp((middle + 0.6 - vDepth) / 1.2, 0.0, 1.0);
        gl_FragColor = vec4(mix(behind, colour, mix(0.2, 1.0, near)), mix(farAlpha, 1.0, near));
        #include <colorspace_fragment>
      }`,
  });
}

export type CubeWidget = {
  /** Turns the cube as the main camera faces: its right, up and back directions in the scene. */
  turn(axes: number[]): void;
  /** Draws the cube for a dark or a light stage, and see-through or solid. */
  setLook(dark: boolean, glass: boolean): void;
  dispose(): void;
};

/**
 * A view cube in `box`, as in a CAD program: a bevelled cube on a compass ring, with the X, Y and
 * Z axes beside it. As `glass` you see its far edges, the ring and the axes through it, and the
 * machine behind it. The face, edge or corner under the pointer is tinted, and a click on it tells
 * `onPick` the side to look from. It draws on a canvas of its own, made fresh each time: a canvas
 * whose drawing was shut down once can't draw again.
 */
export function createCubeWidget(box: HTMLElement, onPick: (side: ViewSide) => void, dark: boolean, glass: boolean): CubeWidget {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, { width: "100%", height: "100%", display: "block", opacity: "0" });
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: true });
  box.append(canvas);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  const scene = new Scene();
  // Two plain lights, no reflections: preparing reflections holds the page still, for over a
  // second on a computer without a graphics chip, and the cube looks the same without them.
  scene.add(new HemisphereLight(0xffffff, viewCube.light.ringMark, 1.3));
  const sun = new DirectionalLight(0xffffff, 0.4);
  sun.position.set(-2, -3, 3);
  scene.add(sun);

  const camera = new PerspectiveCamera(FIELD, 1, 0.1, 50);
  camera.up.set(0, 0, 1);

  let colours: Colours = dark ? viewCube.dark : viewCube.light;
  let clear = glass;
  let picked: ViewSide | null = null;

  // The cube: tiles with a face picture each, fine seams between them, a thin outline round it, and
  // the tint of an edge or corner. A see-through cube also shows the inside of its far tiles and
  // seams. All of these stand on one spot, so they are drawn in the order they are made: the far
  // ones first.
  const { tiles: shape, seams: seamShape, body: bodyShape } = bevelledCube(FACES, CUT);
  // The body itself is never seen: it marks its own place, so the outline shows only round it.
  const bodyLook = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, stencilWrite: true, stencilRef: 1, stencilZPass: ReplaceStencilOp });
  const body = new Mesh(bodyShape, bodyLook);
  const outlineLook = fadeToBack(0.45);
  outlineLook.side = BackSide;
  Object.assign(outlineLook, { stencilWrite: true, stencilRef: 1, stencilFunc: NotEqualStencilFunc });
  const outline = new Mesh(bodyShape, outlineLook);
  outline.scale.setScalar(1.035);
  const farLook = new MeshBasicMaterial({ transparent: true, depthWrite: false, side: BackSide, toneMapped: false });
  const farTiles = new Mesh(shape, farLook);
  const farSeamLook = fadeToBack(0.9);
  farSeamLook.side = BackSide;
  const farSeams = new Mesh(seamShape, farSeamLook);
  const faces = FACES.map((face) => ({ face, ...picture(256) }));
  // Mostly lit by itself, so a face stays near its own colour, with soft shading from the light.
  const faceLook = faces.map(({ texture }) => new MeshStandardMaterial({ map: texture, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.6, roughness: 0.55, transparent: true, depthWrite: false }));
  const bevelLook = new MeshStandardMaterial({ emissiveIntensity: 0.6, roughness: 0.55, transparent: true, depthWrite: false });
  const cube = new Mesh(shape, [...faceLook, bevelLook]);
  const seamLook = fadeToBack(1);
  const seams = new Mesh(seamShape, seamLook);
  const tint = edgeTint();
  const edge = new Mesh(bodyShape, tint);
  edge.scale.setScalar(1.004);
  edge.visible = false;

  // The ring: a flat band with soft rounded rims, and its marks on top.
  const profile = [
    [RING.inner + 0.02, -0.07],
    [RING.outer - 0.02, -0.07],
    [RING.outer, -0.05],
    [RING.outer, -0.02],
    [RING.outer - 0.02, 0],
    [RING.inner + 0.02, 0],
    [RING.inner, -0.02],
    [RING.inner, -0.05],
    [RING.inner + 0.02, -0.07],
  ].map(([radius, height]) => new Vector2(radius, height));
  const band = new LatheGeometry(profile, 128).applyMatrix4(new Matrix4().makeRotationX(Math.PI / 2));
  const ringLook = new MeshStandardMaterial({ roughness: 0.65, emissiveIntensity: 0.4 });
  const ring = new Mesh(band, ringLook);
  ring.position.z = RING.top;
  const marks = picture(1024);
  const markShape = new RingGeometry(RING.inner, RING.outer, 128);
  const markLook = new MeshBasicMaterial({ map: marks.texture, transparent: true, toneMapped: false, depthWrite: false });
  const ringMarks = new Mesh(markShape, markLook);
  ringMarks.position.z = RING.top + 0.002;

  // The axes: a thin line each, a dot at its end and its letter beyond.
  const axes = new Group();
  const owned: { dispose(): void }[] = [];
  for (const [name, length] of Object.entries(AXES) as [keyof typeof AXES, number][]) {
    const colour = viewCube.axes[name];
    const along = new Vector3(name === "x" ? 1 : 0, name === "y" ? 1 : 0, name === "z" ? 1 : 0);
    const look = new MeshBasicMaterial({ color: colour, toneMapped: false });
    const stick = new CylinderGeometry(0.011, 0.011, length, 10);
    const line = new Mesh(stick, look);
    line.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), along);
    line.position.copy(ORIGIN).addScaledVector(along, length / 2);
    const ball = new SphereGeometry(0.04, 16, 12);
    const dot = new Mesh(ball, look);
    dot.position.copy(ORIGIN).addScaledVector(along, length);
    const label = axisLabel(name, colour);
    label.position.copy(ORIGIN).addScaledVector(along, length + LABEL.gap);
    axes.add(line, dot, label);
    owned.push(look, stick, ball, label.material.map!, label.material);
  }

  scene.add(ring, ringMarks, body, outline, farTiles, farSeams, cube, seams, edge, axes);

  /** How much of its colour a face keeps now, near and far: all of it in front while the cube is solid. */
  const strengths = () => {
    const { near, far } = GLASS[colours === viewCube.dark ? "dark" : "light"];
    return { near: clear ? near : 1, far };
  };

  /** Puts the colours of the light or dark stage on everything. */
  function paint() {
    // Tone mapping keeps the light cube's lit faces from turning flat white, but it takes a fixed
    // amount off very dark colours: the dark cube came out darker than the stage, and blue. Dark
    // colours never run over, so the dark cube shows its colours as they are.
    renderer.toneMapping = colours === viewCube.dark ? NoToneMapping : NeutralToneMapping;
    const strength = strengths();
    for (const { context, face, texture } of faces) {
      drawFace(context, face, colours, strength.near, same(picked, face.side));
      texture.needsUpdate = true;
    }
    farTiles.visible = farSeams.visible = clear;
    farLook.color.set(colours.bevel);
    farLook.opacity = strength.far;
    bevelLook.opacity = strength.near;
    farSeamLook.uniforms.colour.value.set(colours.outline);
    farSeamLook.uniforms.behind.value.set(colours.outline);
    outlineLook.uniforms.colour.value.set(colours.outline);
    outlineLook.uniforms.behind.value.set(colours.outline);
    ringLook.color.set(colours.ring);
    ringLook.emissive.set(colours.ring);
    drawRing(marks.context, colours);
    marks.texture.needsUpdate = true;
    tint.uniforms.colour.value.set(colours.pick);
    bevelLook.color.set(colours.bevel);
    bevelLook.emissive.set(colours.bevel);
    seamLook.uniforms.colour.value.set(colours.seam);
    seamLook.uniforms.behind.value.set(colours.bevel);
    ask();
  }

  /**
   * The pieces not drawn yet. The first picture of a piece builds its shaders, about 0.1 s each
   * without a graphics chip, and all of them in one frame held the page still. So each is drawn
   * once by itself before the cube shows.
   */
  const unseen: Object3D[] = [ring, ringMarks, body, outline, farTiles, farSeams, cube, seams, axes];
  const gl = renderer.getContext() as WebGL2RenderingContext;
  /** Tells when the last of them is drawn. */
  let drawn: WebGLSync | null = null;
  /**
   * Whether the last piece is still being drawn. It only asks, once a frame. Waiting for it would
   * hold the page still, and for longer beside a big 3D view that draws at the same time.
   */
  function stillDrawing(): boolean {
    if (drawn && gl.getSyncParameter(drawn, gl.SYNC_STATUS) === gl.UNSIGNALED) return true;
    gl.deleteSync(drawn);
    drawn = null;
    return false;
  }
  /** Draws only `piece`. */
  function drawFirst(piece: Object3D) {
    const others = scene.children.filter((child) => child.visible && child !== piece && !(child instanceof Light));
    for (const other of others) other.visible = false;
    renderer.render(scene, camera);
    for (const other of others) other.visible = true;
    drawn = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }

  let frame = 0;
  /** The cube's size on the page, told when it changes. Asking for it in every picture would make the page lay itself out while it is busy. */
  let size = { width: 0, height: 0 };
  const watch = new ResizeObserver(([{ contentRect }]) => {
    size = contentRect;
    ask();
  });
  watch.observe(canvas);
  /** Draws on the next frame, once. */
  function ask() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const { width, height } = size;
      if (!width || !height) return;
      if (canvas.width !== Math.round(width * renderer.getPixelRatio())) renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (stillDrawing()) return ask();
      const piece = unseen.shift();
      if (piece) {
        drawFirst(piece);
        ask();
        return;
      }
      renderer.render(scene, camera);
      canvas.style.opacity = "";
    });
  }

  // After the browser took the graphics chip away and gave it back, the canvas is empty.
  canvas.addEventListener("webglcontextrestored", ask);

  /** Tints the piece under the pointer, and only redraws what changed. */
  function pick(side: ViewSide | null) {
    if (same(side, picked) || (side === null && picked === null)) return;
    const before = picked;
    picked = side;
    for (const { context, face, texture } of faces) {
      if (!same(before, face.side) && !same(side, face.side)) continue;
      drawFace(context, face, colours, strengths().near, same(side, face.side));
      texture.needsUpdate = true;
    }
    const onEdge = side !== null && side.filter((value) => value !== 0).length > 1;
    edge.visible = onEdge;
    if (onEdge) tint.uniforms.side.value.set(...side);
    canvas.style.cursor = side ? "pointer" : "";
    ask();
  }

  const raycaster = new Raycaster();
  const under = (event: PointerEvent): ViewSide | null => {
    const box = canvas.getBoundingClientRect();
    raycaster.setFromCamera(new Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2), camera);
    const hit = raycaster.intersectObject(body)[0];
    return hit ? sideAt(hit.point) : null;
  };
  const move = (event: PointerEvent) => pick(under(event));
  const leave = () => pick(null);
  const click = (event: MouseEvent) => {
    const side = under(event as PointerEvent);
    if (side) onPick(side);
  };
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerleave", leave);
  canvas.addEventListener("click", click);
  let disposed = false;
  // The page's font may still be on its way: the names are drawn again once it is here.
  void document.fonts.ready.then(() => {
    if (!disposed) paint();
  });
  paint();

  return {
    turn(axes) {
      // Right follows from up and back.
      const [up, back] = [axes.slice(3, 6), axes.slice(6, 9)] as [number, number, number][];
      camera.position.set(...back).multiplyScalar(DISTANCE);
      camera.up.set(...up);
      camera.lookAt(0, 0, 0);
      ask();
    },
    setLook(dark, glass) {
      const next = dark ? viewCube.dark : viewCube.light;
      if (next === colours && glass === clear) return;
      colours = next;
      clear = glass;
      paint();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      watch.disconnect();
      canvas.remove();
      const textures: Texture[] = [...faces.map(({ texture }) => texture), marks.texture];
      for (const made of [shape, seamShape, bodyShape, band, markShape, ...faceLook, bevelLook, seamLook, bodyLook, farLook, farSeamLook, outlineLook, tint, ringLook, markLook, ...textures, ...owned]) made.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
