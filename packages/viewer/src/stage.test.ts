import { stageArrow } from "@kinemate/design/tokens";
import { type DrawnBox, FACTORY_DEFAULTS, litBy, mergeProposal, Proposal, type SectionCut } from "@kinemate/schema";
import { Box3, DoubleSide, type Mesh, MeshMatcapMaterial, type MeshStandardMaterial, type Object3D, type Scene, ShadowMaterial, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CameraPose } from "./camera-pose.ts";
import { createStage, type Stage } from "./stage.ts";
import { VIEWS } from "./views.ts";

// The tests run without a browser. A pretend graphics chip stands in for three.js's renderer: it
// notes each picture, and whether three.js would draw the shadow again for it. A pretend loader
// hands over a machine of one grey box, and the test plays the frames itself.
const pretend = vi.hoisted(() => {
  /** A canvas or a box on the page, 800 by 600 pixels. */
  class Element extends EventTarget {
    style = {};
    clientWidth = 800;
    clientHeight = 600;
    width = 800;
    height = 600;
    ownerDocument = new EventTarget();
    setPointerCapture() {}
    releasePointerCapture() {}
    hasPointerCapture() {
      return true;
    }
    getBoundingClientRect() {
      return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight };
    }
    append() {}
    remove() {}
  }
  class Renderer {
    domElement = new Element();
    shadowMap = { enabled: false, type: 0, autoUpdate: true, needsUpdate: false };
    info = { render: { calls: 0, triangles: 0 } };
    localClippingEnabled = false;
    /** Each picture: what it showed, whether the shadow was drawn again for it, and whether a cut showed in it. */
    pictures: { scene: Object3D; shadow: boolean; cuts: boolean }[] = [];
    /** What had its shaders built. */
    compiled: Object3D[] = [];
    constructor() {
      pretend.renderer = this;
    }
    /** Pixels drawn for each pixel of the page. */
    ratio = 1;
    setPixelRatio(ratio: number) {
      this.ratio = ratio;
    }
    getPixelRatio() {
      return this.ratio;
    }
    setSize() {}
    setViewport() {}
    setScissor() {}
    setScissorTest() {}
    render(scene: Object3D, camera: Object3D) {
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
      // three.js's own rule: the shadow is drawn for every picture, unless told to wait until asked.
      const { enabled, autoUpdate, needsUpdate } = this.shadowMap;
      this.pictures.push({ scene, shadow: enabled && (autoUpdate || needsUpdate), cuts: this.localClippingEnabled });
      this.shadowMap.needsUpdate = false;
    }
    compileAsync(made: Object3D) {
      this.compiled.push(made);
      return pretend.building;
    }
    /** The browser has taken the graphics chip away. */
    away = false;
    /** The browser's own way to draw, which says that a picture is ready `pretend.takes` milliseconds after it was sent. */
    getContext() {
      return { isContextLost: () => this.away, UNSIGNALED: 0, fenceSync: () => ({ ready: clock + pretend.takes }), getSyncParameter: ({ ready }: { ready: number }) => (clock < ready ? 0 : 1), deleteSync() {}, flush() {} };
    }
    dispose() {}
    forceContextLoss() {}
  }
  /** The machine's size, in metres: wide, deep and high. */
  const size: [number, number, number] = [1, 1, 1];
  /** Small cubes on the machine besides its box: their paths, sides in metres, and centres. */
  const extras: { path: string; side: number; at: [number, number, number] }[] = [];
  /** Small cubes that are all copies of one part, 0.1 m wide: their paths and centres. */
  const copies: { path: string; at: [number, number, number] }[] = [];
  return { Element, Renderer, renderer: undefined as unknown as Renderer, building: Promise.resolve(), size, extras, copies, takes: 0 };
});

vi.mock("three", async (importOriginal) => {
  const three = await importOriginal<typeof import("three")>();
  return { ...three, WebGLRenderer: pretend.Renderer, PMREMGenerator: class { fromScene = () => ({ texture: new three.Texture() }); fromEquirectangular = (photo: object) => ({ texture: Object.assign(new three.Texture(), { photo }) }); dispose() {} } };
});
vi.mock("three/addons/loaders/GLTFLoader.js", async () => {
  const { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial } = await import("three");
  /** A machine of one grey box, `pretend.size` big, standing on the floor, and the small cubes in `pretend.extras` and `pretend.copies`. */
  const machine = () => {
    const [x, y, z] = pretend.size;
    const box = Object.assign(new Mesh(new BoxGeometry(x, y, z), new MeshStandardMaterial({ color: "#808080" })), { name: "box", userData: { part: "Machine/Box" } });
    box.position.z = z / 2;
    const extras = pretend.extras.map(({ path, side, at }) => Object.assign(new Mesh(new BoxGeometry(side, side, side), new MeshStandardMaterial()), { userData: { part: path } }).translateX(at[0]).translateY(at[1]).translateZ(at[2]));
    const { copies } = pretend;
    const many = Object.assign(new InstancedMesh(new BoxGeometry(0.1, 0.1, 0.1), new MeshStandardMaterial(), copies.length), { userData: { paths: copies.map(({ path }) => path) } });
    for (const [copy, { at }] of copies.entries()) many.setMatrixAt(copy, new Matrix4().makeTranslation(...at));
    return new Group().add(box, ...extras, ...(copies.length > 0 ? [many] : []));
  };
  return {
    GLTFLoader: class {
      setMeshoptDecoder() {
        return this;
      }
      loadAsync = async () => ({ scene: machine() });
    },
  };
});

/** The photos of the rooms on their way, each with what a test says that it came. */
const photos = vi.hoisted(() => new Map<string, { come(photo: object): void; fail(): void }>());
vi.mock("./scenes.ts", () => ({
  scenePhoto: (name: string) => new Promise((resolve, reject) => photos.set(name, { come: (photo) => resolve({ ...photo, dispose() {} }), fail: () => reject(new Error("No photo.")) })),
}));
// The factory's pictures are drawn on a canvas, which the tests don't have.
const concrete = vi.hoisted(() => ({ picture: undefined as unknown }));
vi.mock("./factory/textures.ts", async (importOriginal) => {
  const { Texture } = await import("three");
  concrete.picture = new Texture();
  const plain = new Proxy({ concrete: concrete.picture, dispose() {} }, { get: (made, name) => (made as Record<string | symbol, unknown>)[name] ?? new Texture() });
  return { ...(await importOriginal<object>()), createPatterns: () => plain };
});

const paint = { canvas: { toDataURL: () => "", toBlob: (done: (blob: object) => void) => done({}) }, createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, clearRect() {}, drawImage() {} };
// A canvas for the overlays or a small picture, or the layer of the pins and its pins.
vi.stubGlobal("document", { createElement: () => ({ getContext: (kind: string) => (kind === "2d" ? paint : null), style: {}, setAttribute() {}, append() {}, replaceChildren() {}, remove() {} }) });
vi.stubGlobal("getComputedStyle", () => ({ position: "relative" }));
vi.stubGlobal("matchMedia", () => ({ matches: false }));
vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
vi.stubGlobal("devicePixelRatio", 1);
const waiting = new Map<number, FrameRequestCallback>();
let asked = 0;
vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => (waiting.set(++asked, callback), asked));
vi.stubGlobal("cancelAnimationFrame", (id: number) => waiting.delete(id));
let clock = performance.now();

/** Shows `count` frames, 60 a second. */
function play(count: number) {
  for (let frame = 0; frame < count; frame++) {
    clock += 1000 / 60;
    const due = [...waiting.values()];
    waiting.clear();
    for (const callback of due) callback(clock);
  }
}

/** What the mouse's main button does over the 3D view: `x` and `y` pixels from its middle. */
function mouse(type: "pointerdown" | "pointermove" | "pointerup", x: number, y: number) {
  const canvas = pretend.renderer.domElement;
  for (const target of type === "pointerdown" ? [canvas] : [canvas, canvas.ownerDocument])
    target.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, clientX: 400 + x, clientY: 300 + y }));
}

/** Drags across the 3D view with the mouse's main button, by `x` and `y` pixels. */
function drag(x: number, y: number) {
  mouse("pointerdown", 0, 0);
  mouse("pointermove", x, y);
  mouse("pointerup", x, y);
}

let stages: Stage[] = [];
afterEach(() => {
  for (const stage of stages) stage.dispose();
  stages = [];
  pretend.building = Promise.resolve();
  pretend.size.splice(0, 3, 1, 1, 1);
  pretend.extras.length = 0;
  pretend.copies.length = 0;
  pretend.takes = 0;
});

/** A stage on a page box of its own, until the test ends. */
function newStage(size: { clientWidth?: number; clientHeight?: number } = {}) {
  const stage = createStage(Object.assign(new pretend.Element(), size) as unknown as HTMLElement, false);
  stages.push(stage);
  return stage;
}

/** A stage with the machine on it, its first frames shown. */
async function staged(size?: { clientWidth: number; clientHeight: number }) {
  const stage = newStage(size);
  await stage.load("machine.glb");
  play(10);
  return stage;
}

/** The first mesh in the last picture that `is` is. */
function drawn(is: (mesh: Mesh) => boolean): Mesh {
  let found: Mesh | undefined;
  pretend.renderer.pictures.at(-1)!.scene.traverse((object) => {
    if (!found && (object as Mesh).isMesh && is(object as Mesh)) found = object as Mesh;
  });
  return found!;
}

/** How high the top of the first mesh in the last picture that `is` is stands. */
function topOf(is: (mesh: Mesh) => boolean): number {
  return new Box3().setFromObject(drawn(is)).max.z;
}

/** The meshes the last picture shows that `is` is, with every parent showing. */
function shown(is: (mesh: Mesh) => boolean): Mesh[] {
  const found: Mesh[] = [];
  pretend.renderer.pictures.at(-1)!.scene.traverseVisible((object) => {
    if ((object as Mesh).isMesh && is(object as Mesh)) found.push(object as Mesh);
  });
  return found;
}
/** The marks, or the glass, the last picture shows on the part at `path`. */
const overlaid = (path: string) => {
  const { geometry } = drawn((mesh) => mesh.userData.part === path);
  return shown((mesh) => mesh.material instanceof MeshMatcapMaterial && mesh.geometry === geometry);
};

/** Presses and lets go of a mouse button in the middle of the 3D view: the main one, or the right one for 2. */
function click(button = 0, keys: { shiftKey?: boolean } = {}) {
  const pointer = (type: string) => Object.assign(new Event(type), { pointerId: 1, pointerType: "mouse", isPrimary: true, button, shiftKey: false, ...keys, clientX: 400, clientY: 300 });
  for (const type of ["pointerdown", "pointerup"]) pretend.renderer.domElement.dispatchEvent(pointer(type));
}

/** The box of the machine in the last picture. */
function boxDrawn(): Mesh {
  let found: Mesh | undefined;
  pretend.renderer.pictures.at(-1)!.scene.traverse((object) => {
    if (object.name === "box") found = object as Mesh;
  });
  return found!;
}

describe("createStage", () => {
  it("blinks the selected part without drawing the shadow again, and tells the view cube nothing while the camera stands still", async () => {
    const stage = await staged();
    const told = vi.fn();
    stage.watchView(told);
    stage.setSelected(["Machine/Box"]);
    play(10);
    const { pictures } = pretend.renderer;
    const before = pictures.length;
    told.mockClear();
    play(60);
    expect(pictures.length - before).toBeGreaterThan(20);
    expect(pictures.slice(before).filter(({ shadow }) => shadow).length).toBe(0);
    expect(told).not.toHaveBeenCalled();

    // Hiding the part changes the shadow, and a view turns the camera.
    stage.setHidden(["Machine/Box"]);
    play(1);
    expect(pictures.at(-1)!.shadow).toBe(true);
    stage.viewFrom(VIEWS.left);
    play(40);
    expect(told).toHaveBeenCalled();
  });

  it("turns the camera without drawing the shadow again, and less sharp at Ultra until the camera rests", async () => {
    const stage = await staged();
    stage.setQuality({ preset: "ultra" });
    play(2);
    const { pictures } = pretend.renderer;
    expect(pretend.renderer.getPixelRatio()).toBe(1.5);
    const before = pictures.length;
    drag(80, 0);
    expect(pretend.renderer.getPixelRatio()).toBe(1);
    play(5);
    expect(pictures.length).toBeGreaterThan(before);
    expect(pictures.slice(before).some(({ shadow }) => shadow)).toBe(false);
    play(300);
    expect(pretend.renderer.getPixelRatio()).toBe(1.5);
  });

  it("keeps a small picture, such as a card's, as sharp while it moves", async () => {
    const stage = await staged({ clientWidth: 400, clientHeight: 300 });
    stage.setQuality({ preset: "ultra" });
    play(2);
    drag(80, 0);
    expect(pretend.renderer.getPixelRatio()).toBe(1.5);
  });

  it("draws the model in the materials chosen while its shaders were built", async () => {
    let built = () => {};
    pretend.building = new Promise((resolve) => (built = resolve));
    const stage = newStage();
    const shown = stage.load("machine.glb");
    await vi.waitFor(() => expect(pretend.renderer.compiled).toHaveLength(1));
    stage.setMaterials({ byColour: { "#808080": { finish: "paint", colour: "#ff0000" } } });
    built();
    await shown;
    play(1);
    expect((boxDrawn().material as MeshStandardMaterial).color.getHexString()).toBe("ff0000");
  });

  it("stops a drag at the floor after a side view, and lets the bottom view stay under it", async () => {
    const stage = await staged();
    stage.viewFrom(VIEWS.front);
    play(40);
    expect(Math.abs(stage.cameraFrom()[2])).toBeLessThan(1e-9);
    // Up the screen turns the camera down.
    drag(0, -300);
    play(200);
    expect(stage.cameraFrom()[2]).toBeGreaterThan(-1e-9);

    stage.viewFrom(VIEWS.bottom);
    play(40);
    drag(100, 0);
    play(200);
    expect(stage.cameraFrom()[2]).toBeLessThan(-0.9);
    // From there a side view glides up from under the floor.
    stage.viewFrom(VIEWS.left);
    play(1);
    expect(stage.cameraFrom()[2]).toBeLessThan(-0.9);
  });

  it("lays the machine's shadow on the factory's floor, also under a tall slim machine", async () => {
    for (const size of [
      [2, 1, 1],
      [0.5, 0.5, 3],
    ] as const) {
      pretend.size.splice(0, 3, ...size);
      const stage = await staged();
      stage.setBackdrop({ scene: false, floor: null, factory: FACTORY_DEFAULTS });
      play(1);
      const shadow = topOf((mesh) => mesh.material instanceof ShadowMaterial);
      const factoryFloor = topOf((mesh) => (mesh.material as MeshStandardMaterial).map === concrete.picture);
      expect(shadow).toBeLessThanOrEqual(0);
      expect(factoryFloor).toBeLessThan(shadow);
    }
  });

  it("tells how big the floor grid's smallest squares are while it shows", async () => {
    const stage = await staged();
    const told = vi.fn();
    stage.watchSquare(told);
    expect(told).toHaveBeenLastCalledWith(null);
    stage.setGrid(true);
    play(1);
    // A machine 1 m big, framed in the view, shows squares of 100 mm.
    expect(told).toHaveBeenLastCalledWith(0.1);
    stage.setGrid(false);
    play(1);
    expect(told).toHaveBeenLastCalledWith(null);
  });

  it("draws the machine again, and the room that metal reflects, once the browser gives a lost graphics chip back", async () => {
    const stage = await staged();
    stage.setLight(litBy());
    play(60);
    const { pictures, domElement } = pretend.renderer;
    const room = () => (pictures.at(-1)!.scene as Scene).environment;
    const [before, lost] = [pictures.length, room()];
    expect(lost).not.toBeNull();
    for (const event of ["webglcontextlost", "webglcontextrestored"]) domElement.dispatchEvent(new Event(event));
    play(2);
    expect(pictures.length).toBeGreaterThan(before);
    expect(pictures.at(-1)!.shadow).toBe(true);
    // The old one was a picture on the graphics chip alone: it went with it.
    expect(room()).not.toBeNull();
    expect(room()).not.toBe(lost);
  });
});

describe("a machine's picture", () => {
  /** What the next small picture is drawn with, and whether it came out. */
  async function pictured(stage: Stage, meanwhile: () => void) {
    const { pictures } = pretend.renderer;
    const made = pictures.length;
    const picture = stage.snapshotBlob({ pose: stage.pose()!, at: 0 }, 100);
    await new Promise((wait) => setTimeout(wait, 20));
    const early = pictures.length > made;
    meanwhile();
    const blob = await picture;
    return { early, blob, room: blob && ((pictures.at(-1)!.scene as Scene).environment as unknown as { photo?: object } | null)?.photo };
  }

  it("waits for the photo of its room, so the metal never shows another one", async () => {
    const stage = await staged();
    stage.setLight({ ...litBy(), scene: "lab" });
    expect(await pictured(stage, () => photos.get("lab")!.come({ of: "lab" }))).toEqual({ early: false, blob: expect.anything(), room: expect.objectContaining({ of: "lab" }) });
  });

  it("is none when the photo of its room can't be read, or while the graphics chip is away", async () => {
    const stage = await staged();
    stage.setLight({ ...litBy(), scene: "warehouse" });
    expect(await pictured(stage, () => photos.get("warehouse")!.fail())).toMatchObject({ early: false, blob: null });

    stage.setLight(litBy());
    pretend.renderer.away = true;
    expect(await pictured(stage, () => undefined)).toMatchObject({ early: false, blob: null });
  });
});

/** How far apart two poses are: the larger of the distances between their positions and between their targets. */
function apart(a: CameraPose, b: CameraPose): number {
  const gap = (p: readonly number[], q: readonly number[]) => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);
  return Math.max(gap(a.position, b.position), gap(a.target, b.target));
}

/** How far the camera of `pose` stands from what it looks at. */
const reachOf = ({ position, target }: CameraPose) => Math.hypot(position[0] - target[0], position[1] - target[1], position[2] - target[2]);

describe("camera poses and fitting a part", () => {
  it("goes to a pose and reads the same pose back, and keeps it while a card opens beside it", async () => {
    const stage = await staged();
    const pose: CameraPose = { position: [3, -2, 1.5], target: [0.1, 0, 0.5] };
    stage.goTo(pose);
    // Where it is going, already while it glides.
    expect(apart(stage.pose()!, pose)).toBeLessThan(1e-9);
    play(40);
    expect(apart(stage.pose()!, pose)).toBeLessThan(1e-9);
    stage.setCovered(300);
    play(40);
    expect(apart(stage.pose()!, pose)).toBeLessThan(1e-9);
  });

  it("goes to a pose far beyond the whole machine's zoom, and to one from under the floor, without cutting them short", async () => {
    const stage = await staged();
    for (const pose of [
      { position: [60, -80, 30], target: [0, 0, 0.5] },
      { position: [1, -1, -2], target: [0, 0, 0.5] },
    ] satisfies CameraPose[]) {
      stage.goTo(pose);
      play(40);
      expect(apart(stage.pose()!, pose)).toBeLessThan(1e-6);
    }
    expect(stage.cameraFrom()[2]).toBeLessThan(-0.5);
  });

  it("keeps a pose on the machine when its front changes", async () => {
    const stage = await staged();
    const pose: CameraPose = { position: [3, -2, 1.5], target: [0.1, 0, 0.5] };
    stage.goTo(pose);
    play(40);
    const before = stage.cameraFrom();
    stage.setPlacement("z", "+x");
    stage.goTo(pose);
    play(40);
    expect(apart(stage.pose()!, pose)).toBeLessThan(1e-9);
    // The machine turned a quarter, so the camera stands a quarter round in the room.
    expect(stage.cameraFrom()[0]).toBeCloseTo(before[1], 6);
    expect(stage.cameraFrom()[1]).toBeCloseTo(-before[0], 6);
  });

  it("frames a small part from the same side, much closer than the whole machine and centred on it", async () => {
    // A screw head of 5 mm on a machine of 1 m: closer than the machine's own zoom lets you come.
    const knob = 0.005;
    pretend.extras.push({ path: "Machine/Knob", side: knob, at: [0.3, -0.52, 0.8] });
    const stage = await staged();
    stage.fitView();
    play(40);
    const whole = stage.pose()!;
    const side = stage.cameraFrom();
    stage.fitPart("Machine/Knob");
    play(40);
    const close = stage.pose()!;
    expect(reachOf(close)).toBeLessThan(reachOf(whole) / 50);
    stage.cameraFrom().forEach((value, axis) => expect(value).toBeCloseTo(side[axis]!, 6));
    // The knob's picture is centred: its farthest corners to the left and right, and up and down,
    // look as far out from the middle of the view. It fills a good part of the view, but leaves room
    // around it, so the machine near it shows.
    const [position, target] = [close.position, close.target].map((point) => new Vector3(...point));
    const back = position.clone().sub(target).normalize();
    const right = new Vector3(0, 0, 1).cross(back).normalize();
    const up = back.clone().cross(right);
    const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => new Vector3(0.3 + (x * knob) / 2, -0.52 + (y * knob) / 2, 0.8 + (z * knob) / 2))));
    const reach = [right, up].map((axis) => {
      const seen = corners.map((corner) => {
        const from = corner.clone().sub(position);
        return from.dot(axis) / -from.dot(back);
      });
      expect(Math.max(...seen) + Math.min(...seen)).toBeCloseTo(0, 6);
      return Math.max(...seen);
    });
    expect(Math.max(...reach)).toBeGreaterThan(0.1);
    expect(Math.max(...reach)).toBeLessThan(0.2);
    // It stays there while a card opens: the camera is yours.
    stage.setCovered(300);
    play(40);
    expect(apart(stage.pose()!, close)).toBeLessThan(1e-9);
  });

  it("frames only the parts of a sub-assembly that show, and the whole machine when none show", async () => {
    pretend.extras.push({ path: "Machine/Head/Knob", side: 0.05, at: [0.3, -0.52, 0.8] }, { path: "Machine/Head/Lamp", side: 0.05, at: [-0.3, -0.52, 0.2] });
    const stage = await staged();
    stage.fitPart("Machine/Head/Knob");
    play(40);
    const knob = stage.pose()!;
    stage.fitPart("Machine/Head");
    play(40);
    // With the lamp in, the head is framed farther out.
    expect(apart(stage.pose()!, knob)).toBeGreaterThan(0.1);
    stage.setHidden(["Machine/Head/Lamp"]);
    stage.fitPart("Machine/Head");
    play(40);
    expect(apart(stage.pose()!, knob)).toBeLessThan(1e-6);

    stage.setHidden(["Machine/Head"]);
    stage.fitView();
    play(40);
    const whole = stage.pose()!;
    stage.goTo(knob);
    play(40);
    stage.fitPart("Machine/Head");
    play(40);
    expect(apart(stage.pose()!, whole)).toBeLessThan(1e-6);
  });

  it("frames a view's parts from the side it looks from, wherever they stand now, and goes to the pose when none shows", async () => {
    pretend.extras.push({ path: "Machine/Knob", side: 0.05, at: [0.3, -0.52, 0.8] });
    const stage = await staged();
    const pose: CameraPose = { position: [3, -2, 1.5], target: [0.1, 0, 0.5] };
    stage.goTo(pose);
    play(40);
    const side = stage.cameraFrom();
    stage.fitPart("Machine/Knob");
    play(40);
    const knob = stage.pose()!;
    // A view saved far away still frames the knob, from its own side.
    stage.fitView();
    play(40);
    stage.goTo({ ...pose, parts: ["Machine/Knob"] });
    play(40);
    expect(apart(stage.pose()!, knob)).toBeLessThan(1e-6);
    stage.cameraFrom().forEach((value, axis) => expect(value).toBeCloseTo(side[axis]!, 6));
    // A part it names that is hidden or gone counts for nothing.
    stage.goTo({ ...pose, parts: ["Machine/Knob", "Machine/Gone"] });
    play(40);
    expect(apart(stage.pose()!, knob)).toBeLessThan(1e-6);
    stage.setHidden(["Machine/Knob"]);
    stage.goTo({ ...pose, parts: ["Machine/Knob"] });
    play(40);
    expect(apart(stage.pose()!, pose)).toBeLessThan(1e-9);
  });

  it("works out a view of parts from a side of the machine without moving, and the same view wherever the front is", async () => {
    pretend.extras.push({ path: "Machine/Knob", side: 0.05, at: [0.3, -0.52, 0.8] });
    const stage = await staged();
    const before = stage.pose()!;
    const view = stage.viewOf(["Machine/Knob"], [1, -1, 1])!;
    expect(apart(stage.pose()!, before)).toBe(0);
    // It looks from that side, at the knob.
    const away = view.position.map((value, axis) => value - view.target[axis]!);
    const length = Math.hypot(...away);
    away.forEach((value) => expect(Math.abs(value / length)).toBeCloseTo(1 / Math.sqrt(3), 6));
    expect(Math.hypot(view.target[0] - 0.3, view.target[1] + 0.52, view.target[2] - 0.8)).toBeLessThan(0.05);
    // Going there frames the knob as the view says.
    stage.goTo({ ...view, parts: ["Machine/Knob"] });
    play(40);
    expect(apart(stage.pose()!, view)).toBeLessThan(1e-6);
    // In the machine's own frame, so a new front changes nothing; straight from above works too.
    stage.setPlacement("z", "+x");
    expect(apart(stage.viewOf(["Machine/Knob"], [1, -1, 1])!, view)).toBeLessThan(1e-6);
    expect(stage.viewOf(["Machine/Knob"], [0, 0, 1])!.position.every(Number.isFinite)).toBe(true);
    stage.setHidden(["Machine/Knob"]);
    expect(stage.viewOf(["Machine/Knob"], [1, -1, 1])).toBeNull();
  });

  it("fits the whole machine from several sides again without looking at it again, as one view would", async () => {
    const stage = await staged();
    const sides = [[1, -1, 1], [0, -1, 0]] as const;
    const views = stage.viewsOfAll(sides)!;
    const same = () => views().forEach((view, at) => expect(apart(view, stage.viewOf([], sides[at]!)!)).toBeLessThan(1e-9));
    same();
    // A card that opens takes room from the machine: the same looks, fitted again.
    const wide = views()[0]!;
    stage.setCovered(300);
    play(200);
    same();
    expect(apart(views()[0]!, wide)).toBeGreaterThan(0.01);
  });

  it("goes on gliding to a view when a card opens on the way, and ends framed beside it", async () => {
    const stage = await staged();
    stage.viewFrom([0, 0, 1]);
    play(5);
    const early = stage.cameraFrom()[2];
    expect(early).toBeLessThan(0.9);
    stage.setCovered(300);
    play(1);
    // Still on its way: no jump to the end.
    expect(stage.cameraFrom()[2]).toBeLessThan(0.9);
    expect(stage.cameraFrom()[2]).toBeGreaterThan(early - 1e-9);
    play(60);
    expect(stage.cameraFrom()[2]).toBeGreaterThan(0.99);
    // Framed in the free part, as a view that started with the card open.
    const covered = stage.pose()!;
    stage.viewFrom([0, 0, 1]);
    play(60);
    expect(apart(stage.pose()!, covered)).toBeLessThan(1e-6);
  });

  it("cuts the machine, keeps the cut in a pose, and takes it away going to a pose without one", async () => {
    const stage = await staged();
    const told: (SectionCut | null)[] = [];
    stage.watchCut((cut) => told.push(cut));
    const material = () => boxDrawn().material as MeshStandardMaterial;
    const cut: SectionCut = { normal: [0, -1, 0], at: 0 };
    stage.setCut(cut);
    play(1);
    expect(material().clippingPlanes).toHaveLength(1);
    expect(material().side).toBe(DoubleSide);
    // Set by the page: nothing to tell it.
    expect(told).toEqual([]);
    const pose = stage.pose()!;
    expect(pose.cut).toEqual(cut);
    stage.goTo({ position: pose.position, target: pose.target });
    play(1);
    expect(material().clippingPlanes).toBeNull();
    expect(told).toEqual([null]);
    stage.goTo(pose);
    play(1);
    expect(material().clippingPlanes).toHaveLength(1);
    expect(told).toEqual([null, cut]);
    // The other way back to a whole machine.
    stage.showWhole();
    play(1);
    expect(material().clippingPlanes).toBeNull();
    expect(told).toEqual([null, cut, null]);
  });

  it("builds a cut's shaders beside the page before the cut, without cutting the machine", async () => {
    const stage = await staged();
    const before = pretend.renderer.compiled.length;
    stage.prepareCut();
    const standIns = pretend.renderer.compiled.slice(before) as Object3D[];
    expect(standIns).toHaveLength(1);
    const materials: MeshStandardMaterial[] = [];
    standIns[0]!.traverse((object) => {
      if ((object as Mesh).isMesh) materials.push((object as Mesh).material as MeshStandardMaterial);
    });
    expect(materials.length).toBeGreaterThan(0);
    for (const material of materials) {
      expect(material.clippingPlanes).toHaveLength(1);
      expect(material.side).toBe(DoubleSide);
    }
    play(1);
    expect((boxDrawn().material as MeshStandardMaterial).clippingPlanes).toBeNull();
  });

  it("lets go of the cut's handle when the browser takes the pointer away, such as for a pen", async () => {
    const stage = await staged();
    const told: (SectionCut | null)[] = [];
    stage.watchCut((cut) => told.push(cut));
    stage.setCut({ normal: [0, 0, 1], at: 0.5 });
    stage.setCutHandle(true);
    play(1);
    const canvas = pretend.renderer.domElement;
    const pointer = (type: string, clientY: number) => Object.assign(new Event(type), { pointerId: 7, pointerType: "pen", isPrimary: true, button: 0, clientX: 410, clientY });
    // Held where the handle stands in this view, just above the middle, and pulled up: the cut follows.
    canvas.dispatchEvent(pointer("pointerdown", 210));
    canvas.dispatchEvent(pointer("pointermove", 190));
    expect(told).toHaveLength(1);
    canvas.dispatchEvent(pointer("pointercancel", 190));
    canvas.dispatchEvent(pointer("pointermove", 120));
    expect(told).toHaveLength(1);
  });

  it("cuts a model that shows after the cut was made: before it loads, or while its shaders are built", async () => {
    const cut: SectionCut = { normal: [0, -1, 0], at: 0 };
    const early = newStage();
    early.setCut(cut);
    await early.load("machine.glb");
    play(1);
    expect((boxDrawn().material as MeshStandardMaterial).clippingPlanes).toHaveLength(1);

    const meanwhile = await staged();
    let built = () => {};
    pretend.building = new Promise((resolve) => (built = resolve));
    const next = meanwhile.load("machine.glb", true);
    await vi.waitFor(() => expect(pretend.renderer.compiled).toHaveLength(2));
    meanwhile.setCut(cut);
    built();
    await next;
    play(1);
    expect((boxDrawn().material as MeshStandardMaterial).clippingPlanes).toHaveLength(1);
  });

  it("keeps the cut's shaders of the model that shows, when those of the model before are built last", async () => {
    const stage = await staged();
    let builtFirst = () => {};
    pretend.building = new Promise((resolve) => (builtFirst = resolve));
    stage.prepareCut();
    pretend.building = Promise.resolve();
    await stage.load("machine.glb", true);
    stage.prepareCut();
    const kept = pretend.renderer.compiled.at(-1)!;
    const gone = vi.fn();
    kept.traverse((object) => ((object as Mesh).material as MeshStandardMaterial | undefined)?.addEventListener?.("dispose", gone));
    await Promise.resolve();
    builtFirst();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(gone).not.toHaveBeenCalled();
  });

  it("works out a view's cut through the middle of its parts, square to the side it looks from", async () => {
    pretend.extras.push({ path: "Machine/Knob", side: 0.05, at: [0.3, -0.52, 0.8] });
    const stage = await staged();
    expect(stage.viewOf(["Machine/Knob"], [0, -1, 0])).not.toHaveProperty("cut");
    const { cut } = stage.viewOf(["Machine/Knob"], [0, -1, 0], true)!;
    expect(cut!.normal).toEqual([0, -1, 0]);
    expect(cut!.at).toBeCloseTo(0.52, 3);
  });

  it("says whether a click adds to what is selected: only with Shift held", async () => {
    const stage = await staged();
    stage.viewFrom(VIEWS.front);
    play(60);
    const picked = vi.fn();
    stage.watchPick(picked);
    click();
    click(0, { shiftKey: true });
    expect(picked.mock.calls).toEqual([
      ["Machine/Box", false],
      ["Machine/Box", true],
    ]);
  });

  it("picks what shows in a cut, by a click, the menu or a face, and never what the cut took away", async () => {
    // A cover in front of the machine's box, seen from the front.
    pretend.extras.push({ path: "Machine/Cover", side: 0.4, at: [0, -1.1, 0.5] });
    const stage = await staged();
    stage.viewFrom(VIEWS.front);
    play(60);
    const [picked, menu, face] = [vi.fn(), vi.fn(), vi.fn()];
    stage.watchPick(picked);
    stage.watchMenu(menu);
    const clicks = () => {
      stage.watchFacePick();
      click();
      click(2);
      stage.watchFacePick({ pick: face, fits: () => true });
      click();
      return [picked.mock.lastCall![0], menu.mock.lastCall![0], face.mock.lastCall![0].at.y];
    };
    expect(clicks()).toEqual(["Machine/Cover", "Machine/Cover", expect.closeTo(-1.3)]);
    // Only what stands behind y = -0.7 stays: the whole cover is cut away.
    stage.setCut({ normal: [0, -1, 0], at: 0.7 });
    play(1);
    expect(clicks()).toEqual(["Machine/Box", "Machine/Box", expect.closeTo(-0.5)]);
    // Through the cover: what the cut opened is the cover's own, and its face there is the cut.
    stage.setCut({ normal: [0, -1, 0], at: 1.1 });
    play(1);
    expect(clicks()).toEqual(["Machine/Cover", "Machine/Cover", expect.closeTo(-1.1)]);
    expect(stage.cutAlong(face.mock.lastCall![0])).toEqual({ normal: [0, -1, 0], at: 1.1 });
    // Glass is hollow where it is cut: you see its far wall there, so you pick that.
    stage.setMaterials({ byColour: { "#ffffff": { finish: "glass" } } });
    play(1);
    expect(clicks()).toEqual(["Machine/Cover", "Machine/Cover", expect.closeTo(-0.9)]);
    stage.setCut(null);
    play(1);
    expect(clicks()).toEqual(["Machine/Cover", "Machine/Cover", expect.closeTo(-1.3)]);
  });

  it("draws no glass for a cover the cut took away until the cut is gone, but does for one that stands in the way of a tour, which shows no cut", async () => {
    pretend.extras.push({ path: "Machine/Wall", side: 0.4, at: [0.8, -1.1, 0.56] });
    const stage = await staged();
    const told = vi.fn();
    stage.watchSeeThrough(told);
    stage.setCut({ normal: [0, -1, 0], at: 0.6 });
    stage.seeThrough({ paths: ["Machine/Box"] });
    play(40);
    expect(told).toHaveBeenLastCalledWith([]);
    expect(stage.inTheWayOf([{ pose: stage.pose()!, at: 0, paths: ["Machine/Box"] }])).toEqual(["Machine/Wall"]);
    stage.setCut(null);
    play(40);
    expect(told).toHaveBeenLastCalledWith(["Machine/Wall"]);
  });

  it("has no pose before a model shows", () => {
    expect(newStage().pose()).toBeNull();
  });
});

describe("the tour's camera", () => {
  const home: CameraPose = { position: [3, -2, 1.5], target: [0.1, 0, 0.5] };
  const film: CameraPose = { position: [-2, -4, 1], target: [0, 0, 0.5] };
  /** Half as high as the box, which is 800 by 600. */
  const frame = { left: 133, top: 100, width: 533, height: 300 };

  /** A stage with the camera at `home`. */
  async function atHome() {
    const stage = await staged();
    stage.goTo(home);
    play(40);
    return stage;
  }

  /** Holds the camera at `pose` for `frames` frames, as the tour does. */
  function hold(stage: Stage, frames: number, pose = film, within?: typeof frame) {
    for (let shown = 0; shown < frames; shown++) {
      stage.steer(pose, within);
      play(1);
    }
  }

  it("goes back to the view before it, also when the tour played on the whole stage in between", async () => {
    const stage = await atHome();
    hold(stage, 40, film, frame);
    expect(apart(stage.pose()!, film)).toBeLessThan(1e-9);
    // The tour takes the camera out of the frame, ends, and Camera view holds it again.
    hold(stage, 5, { ...film, position: [0, -6, 2] });
    stage.steer(null);
    play(1);
    hold(stage, 40, film, frame);
    expect(apart(stage.pose()!, film)).toBeLessThan(1e-9);
    stage.steer(null);
    play(80);
    expect(apart(stage.pose()!, home)).toBeLessThan(1e-9);
  });

  it("stays where your hand takes it, on its way or there, and tells it", async () => {
    for (const frames of [3, 40]) {
      const stage = await atHome();
      const taken = vi.fn();
      stage.watchTaken(taken);
      hold(stage, frames, film, frame);
      drag(40, 0);
      expect(taken).toHaveBeenCalledTimes(1);
      // The drag runs out, and then nothing moves it on or back.
      play(120);
      const rest = stage.pose()!;
      play(60);
      expect(apart(stage.pose()!, rest)).toBeLessThan(1e-3);
      expect(taken).toHaveBeenCalledTimes(1);
    }
  });

  it("keeps a view of it that shows the machine as big once the picture has the whole stage", async () => {
    const stage = await atHome();
    const away = ({ position, target }: CameraPose) => Math.hypot(...position.map((at, axis) => at - target[axis]!));
    expect(stage.viewNow()).toEqual(stage.pose());
    hold(stage, 40, film, frame);
    // The picture is half as high as the box: twice as far off shows as much in all of it.
    expect(away(stage.viewNow()!)).toBeCloseTo(away(film) * 2, 6);
    expect(away(stage.pose()!)).toBeCloseTo(away(film), 6);
  });

  it("frames a shot for a picture of the shape asked for, whatever shape the stage has", async () => {
    const stage = await staged();
    const away = (picture?: number) => stage.shotOf([], [0, -1, 0], undefined, picture)!.position[1];
    expect(away(800 / 600)).toBeCloseTo(away(), 9);
    // A machine as wide as it is high fits a narrow picture only from farther off.
    expect(away(0.5)).toBeLessThan(away() - 1);
  });

  it("sees the whole machine while a cut shows on the stage, which then draws its own shadow again", async () => {
    const stage = await staged();
    stage.setCut({ normal: [0, -1, 0], at: 0 });
    play(5);
    const canvas = { clientWidth: 160, clientHeight: 90, width: 0, height: 0 };
    const small = { ...canvas, getContext: () => ({ canvas, clearRect() {}, drawImage() {} }) };
    const { pictures } = pretend.renderer;
    const before = pictures.length;
    stage.monitor(small as unknown as HTMLCanvasElement, film);
    play(60);
    const [second, view] = pictures.slice(before).filter(({ cuts }, at, all) => !cuts || all[at - 1]?.cuts === false);
    expect(second).toMatchObject({ cuts: false, shadow: true });
    expect(view).toMatchObject({ cuts: true, shadow: true });
  });

  it("tells the page that a view has no cut, also while the cut is put away", async () => {
    const stage = await staged();
    const told = vi.fn();
    stage.watchCut(told);
    stage.setCut({ normal: [0, -1, 0], at: 0 });
    // Camera view shows none, though the page still has one.
    stage.setCut(null);
    stage.goTo(home);
    expect(told).toHaveBeenLastCalledWith(null);
  });
});

describe("a walk on the floor", () => {
  const apartFrom = (one: readonly number[], other: readonly number[]) => Math.hypot(...one.map((at, axis) => at - other[axis]!));

  it("finds the floor under a place on the page, where it draws that place, and none over the horizon", async () => {
    const stage = await staged();
    stage.goTo({ position: [0, -6, 2], target: [0, 0, 0.5] });
    play(40);
    const place = [1.5, -2, 0] as const;
    const [at] = stage.onScreen([place]);
    expect(apartFrom(stage.floorAt(at!)!, place)).toBeLessThan(1e-6);
    // The middle of the top edge looks up into the sky.
    stage.goTo({ position: [0, -6, 1], target: [0, 0, 1] });
    play(40);
    expect(stage.floorAt({ x: 400, y: 10 })).toBeNull();
  });

  it("finds the floor right under or over a point, also of a machine drawn with Y up", async () => {
    const stage = await staged();
    expect(apartFrom(stage.floorUnder([1, 2, 3])!, [1, 2, 0])).toBeLessThan(1e-9);
    stage.setPlacement("y", "+z");
    play(5);
    // The box is drawn from 0 to 1 along Z, and stands half a metre to each side of 0 along Y.
    expect(apartFrom(stage.floorUnder([1, 2, 3])!, [1, -0.5, 3])).toBeLessThan(1e-9);
  });

  it("glides back until a far walk shows between the cards, from the side you look from, and stays where it shows already", async () => {
    const stage = await staged();
    const home: CameraPose = { position: [0, -4, 3], target: [0, 0, 0.5] };
    stage.goTo(home);
    play(60);
    const beside = { left: 200, right: 250, top: 60, bottom: 200 };
    const walk = [[0, -9, 0], [3, -5, 0], [0, -1, 0]];
    stage.showPoints(walk, beside);
    play(120);
    for (const at of stage.onScreen(walk)) {
      expect(at!.x).toBeGreaterThanOrEqual(beside.left - 1);
      expect(at!.x).toBeLessThanOrEqual(800 - beside.right + 1);
      expect(at!.y).toBeGreaterThanOrEqual(beside.top - 1);
      expect(at!.y).toBeLessThanOrEqual(600 - beside.bottom + 1);
    }
    const side = ({ position, target }: CameraPose) => new Vector3(...position).sub(new Vector3(...target)).normalize();
    expect(side(stage.pose()!).distanceTo(side(home))).toBeLessThan(1e-3);
    const rest = stage.pose()!;
    stage.showPoints(walk, beside);
    play(60);
    expect(apart(stage.pose()!, rest)).toBeLessThan(1e-6);
  });

  it("shows points in a free part that lies far to a side", async () => {
    const stage = await staged();
    stage.goTo({ position: [0, -4, 0.5], target: [0, 0, 0.5] });
    play(60);
    const beside = { left: 500, right: 100, top: 60, bottom: 200 };
    const across = [[-10, 0, 0], [10, 0, 0]];
    stage.showPoints(across, beside);
    play(120);
    for (const at of stage.onScreen(across)) {
      expect(at!.x).toBeGreaterThanOrEqual(beside.left - 1);
      expect(at!.x).toBeLessThanOrEqual(800 - beside.right + 1);
    }
  });

  it("walks into a small sub-assembly as one thing, and into a part of a big one as the part, but not into what is hidden", async () => {
    pretend.size.splice(0, 3, 0.2, 0.2, 1.8);
    // A gate of two leaves in a fence 8 metres long, and a post of the fence itself. The box stands at the end of the walk.
    pretend.extras.push(
      { path: "Machine/Gate/Leaf:1", side: 0.5, at: [-0.2, -3, 1] },
      { path: "Machine/Gate/Leaf:2", side: 0.5, at: [0.2, -3, 1] },
      { path: "Machine/Fence/Post:1", side: 0.4, at: [0, -5, 1] },
      { path: "Machine/Fence/Post:2", side: 0.4, at: [8, -5, 1] },
      { path: "Machine/Duct", side: 0.2, at: [0, -4, 0.1] },
    );
    const stage = await staged();
    const walk = Array.from({ length: 29 }, (_, n) => [0, -7 + n * 0.25, 0]);
    const met = stage.walksInto(walk, 1.7, 0);
    expect(met.map(({ path }) => path)).toEqual(["Machine/Fence/Post:1", "Machine/Gate", "Machine/Box"]);
    // The first stands 2 metres on, the gate 4 and the box 7: each starts a little before its middle.
    expect(met.map(({ near }) => near)).toEqual([7, 14, 27]);
    // The gate that holds what someone looks at is no thing of its own: only the leaf counts.
    expect(stage.walksInto(walk, 1.7, 0, ["Machine/Gate/Leaf:2"]).map(({ path }) => path)).toEqual(["Machine/Fence/Post:1", "Machine/Gate/Leaf:1", "Machine/Gate/Leaf:2", "Machine/Box"]);
    stage.setHidden(["Machine/Gate"]);
    play(5);
    expect(stage.walksInto(walk, 1.7, 0).map(({ path }) => path)).toEqual(["Machine/Fence/Post:1", "Machine/Box"]);
  });
});

describe("a carried thing that leaves the machine", () => {
  const finding = { evidence: "Seen in the drawing", sure: "high" as const };
  /** The pallet leaves in the first second of the cycle. */
  const leaving = mergeProposal(
    null,
    "p001",
    Proposal.parse({
      belts: [],
      groups: [{ ...finding, id: "pallet", name: "Pallet", kind: "carried", parts: ["Machine/Pallet"] }],
      stations: [],
      cycle: [{ id: "out", do: "pass", thing: "pallet", to: "away", start: { first: true }, time: 1, why: "It leaves" }],
    }),
  );
  /** Every mesh the last picture draws in colour, with every parent showing. */
  const drawnMeshes = () => {
    const found: Mesh[] = [];
    pretend.renderer.pictures.at(-1)!.scene.traverseVisible((object) => {
      if ((object as Mesh).isMesh && ((object as Mesh).material as MeshStandardMaterial).colorWrite) found.push(object as Mesh);
    });
    return found;
  };
  const named = (path: string) => drawnMeshes().find((mesh) => mesh.userData.part === path);

  it("is as sharp as at rest while a tour waits: the camera is held still and the same moment is asked for", async () => {
    pretend.extras.push({ path: "Machine/Pallet", side: 0.2, at: [0.3, 0, 1.1] });
    const stage = await staged();
    stage.setQuality({ preset: "ultra" });
    stage.setMotion(leaving);
    play(2);
    const { pictures } = pretend.renderer;
    const wait = (count: number) => {
      for (let frame = 0; frame < count; frame++) {
        stage.setPlayhead(0.5);
        stage.steer({ position: [4, -4, 3], target: [0, 0, 0] });
        play(1);
      }
    };
    wait(3);
    expect(pretend.renderer.getPixelRatio()).toBe(1);
    wait(30);
    expect(pretend.renderer.getPixelRatio()).toBe(1.5);
    // Nothing changes any more, so nothing is drawn.
    const before = pictures.length;
    wait(10);
    expect(pictures.length).toBe(before);
  });

  it("fades at full size where it stands, alone, and is gone at the end: not drawn, no shadow", async () => {
    pretend.extras.push({ path: "Machine/Pallet", side: 0.2, at: [0.3, 0, 1.1] }, { path: "Machine/Crate", side: 0.2, at: [-0.3, 0, 1.1] });
    const stage = await staged();
    const pallet = named("Machine/Pallet")!;
    const own = pallet.material as MeshStandardMaterial;
    const whole = new Box3().setFromObject(pallet);
    const heard = vi.fn();
    stage.watchPlayhead(heard);
    stage.setMotion(leaving);
    stage.setPlayhead(0.5);
    play(1);
    expect(heard).toHaveBeenLastCalledWith(0.5, false, 1, 1);

    // Half way, the pallet's own mesh is out of the picture, and a see-through copy stands where it was, as big, with its shadow.
    expect(named("Machine/Pallet")).toBeUndefined();
    const ghosts = drawnMeshes().filter((mesh) => mesh.geometry === pallet.geometry);
    expect(ghosts).toHaveLength(1);
    expect(new Box3().setFromObject(ghosts[0]).equals(whole)).toBe(true);
    expect((ghosts[0].material as MeshStandardMaterial).transparent).toBe(true);
    expect(ghosts[0].castShadow).toBe(true);
    // The crate beside it stays solid, and the pallet's own material is left as it was.
    expect((named("Machine/Crate")!.material as MeshStandardMaterial).transparent).toBe(false);
    expect(own.transparent).toBe(false);

    // Once gone, nothing of it is drawn, so nothing of it casts a shadow either.
    stage.setPlayhead(1);
    play(1);
    expect(heard).toHaveBeenLastCalledWith(1, false, 1, 0);
    expect(drawnMeshes().filter((mesh) => mesh.geometry === pallet.geometry)).toHaveLength(0);

    // Back at the start it is whole again: its own mesh, in its own material, and no copy.
    stage.setPlayhead(0);
    play(1);
    expect(heard).toHaveBeenLastCalledWith(0, false, 0, 0);
    expect(drawnMeshes().filter((mesh) => mesh.geometry === pallet.geometry)).toEqual([pallet]);
    expect(pallet.material).toBe(own);
  });

  const withPallet = async () => {
    pretend.extras.push({ path: "Machine/Pallet", side: 0.2, at: [0.3, 0, 1.1] });
    const stage = await staged();
    stage.setMotion(leaving);
    return stage;
  };

  it("is cut where the machine is, also while the cut is dragged, and whole again once the cut is gone", async () => {
    const stage = await withPallet();
    stage.setPlayhead(0.5);
    play(1);
    const { geometry } = drawn((mesh) => mesh.userData.part === "Machine/Pallet");
    /** How far the middle of the machine stands from what cuts each mesh that draws the pallet, and the sides each shows. */
    const cuts = () =>
      shown((mesh) => mesh.geometry === geometry).map(({ material }) => {
        const { clippingPlanes, side } = material as MeshStandardMaterial;
        return [(clippingPlanes ?? []).map((plane) => plane.distanceToPoint(new Vector3())), side];
      });
    const whole = cuts();
    expect(whole.length).toBeGreaterThan(0);
    for (const at of [0, 0.05]) {
      stage.setCut({ normal: [0, -1, 0], at });
      play(1);
      for (const cut of cuts()) expect(cut).toEqual([[expect.closeTo(at, 3)], DoubleSide]);
    }
    stage.setCut(null);
    play(1);
    expect(cuts()).toEqual(whole);
  });

  it("is marked again once it is back, when it is the selected part", async () => {
    const stage = await withPallet();
    stage.setSelected(["Machine/Pallet"]);
    play(1);
    expect(overlaid("Machine/Pallet")).toHaveLength(1);
    stage.setPlayhead(0.5);
    play(1);
    expect(overlaid("Machine/Pallet")).toHaveLength(0);
    stage.setPlayhead(0);
    play(1);
    expect(overlaid("Machine/Pallet")).toHaveLength(1);

    // The same when it is back because it leaves no more.
    stage.setPlayhead(0.5);
    play(1);
    stage.setMotion({ ...leaving, groups: [], steps: [] });
    play(1);
    expect(overlaid("Machine/Pallet")).toHaveLength(1);
  });
});

describe("playing a cycle", () => {
  const finding = { evidence: "Seen in the drawing", sure: "high" as const };
  const slide = { ...finding, kind: "slide" as const, axis: [0, 0, 1] as [number, number, number], travel: 100, modelledAt: 0 };
  /** The lift goes `travel` mm along `axis` in the first second of the cycle. */
  const lift = (travel = 100, axis: [number, number, number] = [0, 0, 1]) =>
    mergeProposal(
      null,
      "p001",
      Proposal.parse({
        belts: [],
        groups: [{ ...slide, axis, travel, id: "lift", name: "Lift", parts: ["Machine/Lift"] }],
        stations: [],
        cycle: [{ id: "up", do: "move", group: "lift", to: travel, profile: "smooth", start: { first: true }, time: 1, why: "It lifts" }],
      }),
    );
  const lifting = lift();
  const slower = { ...lifting, steps: lifting.steps.map((step) => ({ ...step, time: 2 })) };
  /** The blue meshes of the last picture: the motion arrows. */
  const blue = () => {
    const found: Mesh[] = [];
    pretend.renderer.pictures.at(-1)!.scene.traverseVisible((object) => {
      const material = (object as Mesh).material as MeshStandardMaterial | undefined;
      if ((object as Mesh).isMesh && material?.color?.getHexString() === stageArrow.blue.slice(1).toLowerCase()) found.push(object as Mesh);
    });
    return found;
  };
  const lifted = () => pretend.extras.push({ path: "Machine/Lift", side: 0.2, at: [0.3, 0, 1.1] }, { path: "Machine/Crate", side: 0.2, at: [-0.3, 0, 1.1] });

  it("takes a thing as big as it was drawn, also while copies of a part on it are hidden", async () => {
    lifted();
    pretend.copies.push({ path: "Machine/Bolt:1", at: [0.6, 0, 1.1] }, { path: "Machine/Bolt:2", at: [0, 0, 1.4] });
    const bolted = lift();
    const motion = { ...bolted, groups: bolted.groups.map((group) => ({ ...group, parts: [...group.parts, "Machine/Bolt:1", "Machine/Bolt:2"] })) };
    const boxWhile = async (hidden: string[]) => {
      const stage = await staged();
      let lift: DrawnBox | undefined;
      stage.watchMiddles((_, boxes) => (lift = boxes.get("lift")));
      stage.setHidden(hidden);
      stage.setMotion(motion);
      return lift!.flat().map((mm) => Math.round(mm));
    };
    // Where a thing it carries stops hangs on this box.
    expect(await boxWhile([])).toEqual([-50, -100, 1000, 650, 100, 1450]);
    expect(await boxWhile(["Machine/Bolt:1", "Machine/Bolt:2"])).toEqual([-50, -100, 1000, 650, 100, 1450]);
  });

  it("draws blue chevrons flowing along a belt and an arrow on a long move while it goes, only while the arrows are on", async () => {
    lifted();
    const stage = await staged();
    const running = mergeProposal(
      null,
      "p002",
      Proposal.parse({
        belts: [{ ...finding, id: "top", name: "Top belt", parts: ["Machine/Crate"], direction: [1, 0, 0], surface: 1200, speed: 100 }],
        groups: [{ ...slide, travel: 300, id: "lift", name: "Lift", parts: ["Machine/Lift"] }],
        stations: [],
        cycle: [
          { id: "run", do: "run", belt: "top", start: { first: true }, time: 1, why: "It carries" },
          { id: "up", do: "move", group: "lift", to: 300, profile: "smooth", start: { after: "run" }, time: 1, why: "It lifts" },
        ],
      }),
    );
    const solid = (over: boolean) => blue().filter((mesh) => (mesh.material as MeshStandardMaterial).opacity === stageArrow.core && (mesh.material as MeshStandardMaterial).depthTest !== over);
    const chevronsAt = () => solid(false).map((mesh) => new Vector3().setFromMatrixPosition(mesh.matrixWorld));
    const moved = (before: Vector3[]) => chevronsAt().map((at, index) => at.x - before[index]!.x);
    stage.setMotion(running);
    stage.setPlayhead(1.5);
    play(1);
    expect(blue()).toHaveLength(0);

    stage.setArrows("medium");
    play(1);
    const shown = chevronsAt();
    expect(shown.length).toBeGreaterThan(0);
    // On the belt's top: the crate's top, 1.2 m up, where the drawing says the belt's top is.
    for (const at of shown) expect(at.z).toBeCloseTo(1.2, 1);
    // The lift goes 300 mm up now, a long move for a machine 1.2 m high: its arrow is drawn over the machine.
    expect(solid(true).length).toBeGreaterThan(0);

    // While the cycle stands, the chevrons flow on at the belt's speed, the way it carries: 10 mm in a tenth of a second.
    let before = chevronsAt();
    play(6);
    for (const x of moved(before).filter((x) => x > 0)) expect(x).toBeCloseTo(0.01, 3);
    expect(moved(before).filter((x) => x > 0).length).toBeGreaterThan(0);

    // While it plays they flow on, also where the belt has no run, as a belt runs on: at half speed, 12.5 mm in a quarter second.
    stage.setPlayhead(0.2);
    stage.play(0.5, true);
    play(1);
    before = chevronsAt();
    play(15);
    expect(moved(before).filter((x) => x > 0).length).toBeGreaterThan(0);
    for (const x of moved(before).filter((x) => x > 0)) expect(x).toBeCloseTo(0.0125, 3);
    // The lift stands then, so it has no arrow.
    expect(solid(true)).toHaveLength(0);
    stage.pause();

    // The builder's choices: a belt or group set to never shows none.
    stage.setPlayhead(1.5);
    stage.setArrowChoices({ top: "never", lift: "never" });
    play(1);
    expect(blue()).toHaveLength(0);
    stage.setArrowChoices({});
    play(1);

    // A belt that stops between runs flows only while the playhead is in one of its runs: not at 1.5 s, but at 0.5 s.
    stage.setArrowChoices({ top: "stops" });
    play(1);
    before = chevronsAt();
    play(6);
    for (const x of moved(before)) expect(x).toBe(0);
    stage.setPlayhead(0.5);
    play(1);
    before = chevronsAt();
    play(6);
    expect(moved(before).filter((x) => x > 0).length).toBeGreaterThan(0);
    stage.setArrowChoices({});
    play(1);

    // Small draws the chevrons smaller, on the same belt.
    const wide = () => Math.max(...solid(false).map((mesh) => new Vector3().setFromMatrixScale(mesh.matrixWorld).y));
    const medium = wide();
    stage.setArrows("small");
    play(1);
    expect(wide()).toBeLessThan(medium);

    stage.setArrows(null);
    play(1);
    expect(blue()).toHaveLength(0);
  });

  it("draws no arrow on a short move, such as a stopper's, unless the builder chose always", async () => {
    lifted();
    const stage = await staged();
    const nudge = { ...lifting, steps: lifting.steps.map((step) => (step.do === "move" ? { ...step, to: 20 } : step)) };
    stage.setMotion(nudge);
    stage.setArrows("large");
    stage.setPlayhead(0.5);
    play(1);
    expect(blue()).toHaveLength(0);

    stage.setArrowChoices({ lift: "always" });
    play(1);
    expect(blue().length).toBeGreaterThan(0);
  });

  it("draws a move's arrow afresh when its group goes another way, for the same step", async () => {
    lifted();
    const stage = await staged();
    stage.setArrows("large");
    stage.setArrowChoices({ lift: "always" });
    const along = () => {
      const box = new Box3();
      for (const mesh of blue()) box.expandByObject(mesh);
      return box.getSize(new Vector3());
    };
    // A long lift, so the arrow is much longer than it is thick.
    stage.setMotion(lift(800));
    stage.setPlayhead(0.5);
    play(1);
    // Up: taller than wide.
    expect(along().z).toBeGreaterThan(2 * along().x);
    // The same step, its group now sliding along X.
    stage.setMotion(lift(800, [1, 0, 0]));
    stage.setPlayhead(0.5);
    play(1);
    expect(along().x).toBeGreaterThan(2 * along().z);
  });

  it("goes on playing after an edit, and starts again, stopped, for another module's cycle", async () => {
    lifted();
    const stage = await staged();
    const heard = vi.fn();
    stage.watchPlayhead(heard);
    const { fromProposal: _, ...ownSteps } = slower;
    stage.setMotion(ownSteps, "m1/r1");
    stage.play(1, true);
    play(12);
    const at = heard.mock.lastCall![0] as number;
    expect(at).toBeGreaterThan(0);

    // An edit of the same module's cycle keeps playing from where it was, and says so.
    stage.setMotion({ ...ownSteps, steps: ownSteps.steps.map((step) => ({ ...step, time: 3 })) }, "m1/r1");
    expect(heard).toHaveBeenLastCalledWith(at, true, 1, 0);

    // Another module's cycle with no proposal either is not the same one.
    stage.setMotion(ownSteps, "m2/r1");
    expect(heard).toHaveBeenLastCalledWith(0, false, 0, 0);
  });

  it("measures a part as it is drawn, wherever the cycle has it now and hidden or not", async () => {
    lifted();
    const stage = await staged();
    const drawn = stage.measure(["Machine/Lift"])!;
    expect(drawn[0][2]).toBeCloseTo(1000);
    stage.setMotion(lifting);
    stage.setPlayhead(1);
    play(2);
    expect(stage.middleOf(["Machine/Lift"])![2]).toBeCloseTo(1.2);
    expect(stage.measure(["Machine/Lift"])![0][2]).toBeCloseTo(1000);
    stage.setHidden(["Machine/Lift"]);
    play(2);
    expect(stage.middleOf(["Machine/Lift"])).toBeNull();
    expect(stage.measure(["Machine/Lift"])![0][2]).toBeCloseTo(1000);
    expect(stage.measure(["Machine/Gone"])).toBeNull();
  });

  it("measures the groups again only when their parts change, not on each edit of the steps", async () => {
    lifted();
    const stage = await staged();
    const measured = vi.fn();
    stage.watchMiddles(measured);
    stage.setMotion(lifting);
    stage.setMotion(slower);
    expect(measured).toHaveBeenCalledTimes(1);
    stage.setMotion({ ...slower, groups: slower.groups.map((group) => ({ ...group, parts: ["Machine/Lift", "Machine/Crate"] })) });
    expect(measured).toHaveBeenCalledTimes(2);
  });

  it("keeps the mark on a part that moves without drawing it again", async () => {
    lifted();
    const stage = await staged();
    const lift = () => drawn((mesh) => mesh.userData.part === "Machine/Lift");
    const mark = () => drawn((mesh) => mesh.material instanceof MeshMatcapMaterial && mesh.geometry === lift().geometry);
    stage.setMotion(lifting);
    stage.setSelected(["Machine/Lift"]);
    play(1);
    const first = mark();
    stage.setPlayhead(1);
    play(1);
    expect(mark()).toBe(first);
    expect(new Box3().setFromObject(first).max.z).toBeCloseTo(new Box3().setFromObject(lift()).max.z);
    expect(new Box3().setFromObject(lift()).max.z).toBeGreaterThan(1.29);
  });

  it("draws a step's glass in place of what is looked at, which shows again after", async () => {
    // A wall stands between the camera and the machine's box.
    pretend.extras.push({ path: "Machine/Wall", side: 0.4, at: [0.8, -1.1, 0.56] }, { path: "Machine/Crate", side: 0.2, at: [-0.3, 0, 1.1] });
    const stage = await staged();
    const seen = vi.fn();
    stage.watchSeeThrough(seen);
    stage.seeThrough({ paths: ["Machine/Box"] });
    play(30);
    expect(seen).toHaveBeenLastCalledWith(["Machine/Wall"]);
    stage.setGlass(["Machine/Crate"]);
    play(30);
    expect(seen).toHaveBeenLastCalledWith(["Machine/Crate"]);
    stage.setGlass(null);
    play(30);
    expect(seen).toHaveBeenLastCalledWith(["Machine/Wall"]);
  });

  it.each([{ motion: "ease", fades: true }, { motion: "less motion", fades: false }])("marks the selected part once a step's glass is solid again, with $motion", async ({ fades }) => {
    lifted();
    vi.stubGlobal("matchMedia", () => ({ matches: !fades }));
    const stage = await staged();
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    stage.setGlass(["Machine/Lift"]);
    play(40);
    // Picked in the parts list while the step sees through it.
    stage.setSelected(["Machine/Lift"]);
    play(2);
    stage.setGlass(null);
    play(40);
    expect(shown((mesh) => mesh.userData.part === "Machine/Lift")).toHaveLength(1);
    expect(overlaid("Machine/Lift")).toHaveLength(1);
  });

  it("cuts a part on its way to see-through where the machine is cut", async () => {
    lifted();
    const stage = await staged();
    stage.setGlass(["Machine/Crate"]);
    play(3);
    stage.setCut({ normal: [0, -1, 0], at: 0 });
    play(1);
    const { geometry } = drawn((mesh) => mesh.userData.part === "Machine/Crate");
    const [own, ...more] = shown((mesh) => mesh.geometry === geometry && !(mesh.material instanceof MeshMatcapMaterial));
    expect(more).toHaveLength(0);
    expect((own!.material as MeshStandardMaterial).clippingPlanes).toHaveLength(1);
  });

  it("draws no glass for a hidden part that a step sees through", async () => {
    lifted();
    const stage = await staged();
    stage.setHidden(["Machine/Lift"]);
    stage.setGlass(["Machine/Lift", "Machine/Crate"]);
    play(40);
    expect(overlaid("Machine/Crate")).toHaveLength(1);
    expect(overlaid("Machine/Lift")).toHaveLength(0);
  });

  it("draws no glass for a hidden part in the picture of a shot that sees through it", async () => {
    lifted();
    const stage = await staged();
    stage.setHidden(["Machine/Lift"]);
    play(2);
    const glass: number[][] = [];
    const render = pretend.renderer.render.bind(pretend.renderer);
    vi.spyOn(pretend.renderer, "render").mockImplementation((scene, camera) => {
      render(scene, camera);
      glass.push(["Machine/Crate", "Machine/Lift"].map((path) => overlaid(path).length));
    });
    stage.shotPicture({ pose: stage.pose()!, at: 0, glass: ["Machine/Lift", "Machine/Crate"] }, 160);
    expect(glass).toEqual([[1, 0]]);
  });

  it("draws no glass in the small picture for a part its film hides, while the view shows it as glass", async () => {
    lifted();
    const stage = await staged();
    stage.setGlass(["Machine/Lift", "Machine/Crate"], "tour");
    play(60);
    const small = Object.assign(new pretend.Element(), { clientWidth: 80, clientHeight: 60, getContext: () => ({ ...paint, canvas: small }) }) as unknown as HTMLCanvasElement;
    const render = pretend.renderer.render.bind(pretend.renderer);
    /** The glass on the two parts in each picture. */
    const glass: string[] = [];
    vi.spyOn(pretend.renderer, "render").mockImplementation((scene, camera) => {
      render(scene, camera);
      glass.push(["Machine/Crate", "Machine/Lift"].map((path) => overlaid(path).length).join());
    });
    stage.monitor(small, { ...stage.pose()!, target: [0, 0, 1] }, { hides: ["Machine/Lift"], shows: [] });
    clock += 1000;
    play(1);
    // The small picture is drawn first, and then the view over it.
    expect(glass).toEqual(["1,0", "1,1"]);
  });

  it("stays where you put the playhead while it plays one step, and plays on to the step's end from before it", async () => {
    lifted();
    const stage = await staged();
    const heard = vi.fn();
    stage.watchPlayhead(heard);
    stage.setMotion(slower);
    stage.play(1, true, 1);
    play(10);
    stage.setPlayhead(1.5);
    play(10);
    expect(heard).toHaveBeenLastCalledWith(1.5, false, 1, 0);

    stage.setPlayhead(0);
    stage.play(1, true, 1);
    play(10);
    stage.setPlayhead(0.5);
    play(10);
    expect(heard.mock.lastCall!.slice(0, 2)).toEqual([expect.closeTo(0.5 + 10 / 60), true]);
    play(60);
    expect(heard).toHaveBeenLastCalledWith(1, false, 1, 0);
  });

  it.each([
    { what: "the full model comes", again: (stage: Stage) => stage.load("machine.glb", true) },
    { what: "its front changes", again: (stage: Stage) => stage.setPlacement("z", "+y") },
  ])("lays the floor for the machine as drawn, wherever the cycle has it as $what", async ({ again }) => {
    lifted();
    const stage = newStage();
    const footprint = vi.fn();
    stage.watchFootprint(footprint);
    await stage.load("machine.glb");
    const asDrawn = footprint.mock.lastCall![0];
    // The lift slides 5 m out to the side.
    stage.setMotion(lift(5000, [1, 0, 0]));
    stage.setPlayhead(1);
    play(1);
    await again(stage);
    stage.resetView();
    play(60);
    expect(footprint.mock.lastCall![0]).toEqual(asDrawn.map((side: number) => expect.closeTo(side)));
  });

  it("films only the pictures asked for, each at its own moment, and is the same stage again after", async () => {
    lifted();
    const stage = await staged();
    stage.setMotion(lifting);
    play(10);
    const before = { pose: stage.pose()!, sharpness: pretend.renderer.ratio };
    const film = stage.film(1920, 1080)!;
    expect(stage.film(1920, 1080)).toBeNull();
    const pictures = pretend.renderer.pictures;
    const made = pictures.length;
    play(30);
    expect(pictures).toHaveLength(made);
    const lift = () => new Box3().setFromObject(drawn((mesh) => mesh.userData.part === "Machine/Lift")).max.z;
    const pose = { position: [3, -3, 2], target: [0, 0, 0.5] } as CameraPose;
    film.draw({ after: 1, playhead: 0, pose });
    const low = lift();
    film.draw({ after: 1 / 60, playhead: 1, pose });
    expect(pictures).toHaveLength(made + 2);
    expect(lift() - low).toBeCloseTo(0.1);
    expect(stage.pose()!.position[0]).toBeCloseTo(3);
    film.end();
    // The camera is yours again, and the page draws by itself.
    stage.goTo(before.pose);
    play(120);
    expect(pictures.length).toBeGreaterThan(made + 2);
    expect(stage.pose()!.position[0]).toBeCloseTo(before.pose.position[0]);
    expect(pretend.renderer.ratio).toBe(before.sharpness);
  });

  it("shows what is see-through in a film's first picture as it stays, with no fade", async () => {
    pretend.extras.push({ path: "Machine/Crate", side: 0.2, at: [-0.3, 0, 1.1] });
    const stage = await staged();
    const film = stage.film(1920, 1080)!;
    stage.setGlass(["Machine/Crate"]);
    const picture = { playhead: 0, pose: stage.pose()! };
    const clearness = () => (drawn((mesh) => mesh.material instanceof MeshMatcapMaterial).material as MeshMatcapMaterial).opacity;
    film.draw({ after: 1, ...picture });
    const first = clearness();
    expect(first).toBeGreaterThan(0);
    film.draw({ after: 1, ...picture });
    expect(clearness()).toBe(first);
    film.end();
  });
});

describe("without a graphics chip", () => {
  /** A stage in a browser that draws on the processor, where a picture takes `takes` milliseconds. */
  async function plainStage(takes: number) {
    const chip = { RENDERER: 1, getParameter: () => "SwiftShader", getExtension: () => null };
    const make = document.createElement.bind(document);
    const pages = vi.spyOn(document, "createElement").mockImplementation(((name: string) => Object.assign(make(name), { getContext: (kind: string) => (kind === "2d" ? paint : chip) })) as typeof document.createElement);
    vi.resetModules();
    const { createStage: createPlain } = await import("./stage.ts");
    const stage = createPlain(new pretend.Element() as unknown as HTMLElement, false);
    pages.mockRestore();
    stages.push(stage);
    pretend.takes = takes;
    await stage.load("machine.glb");
    play(60);
    expect(stage.plain).toBe(true);
    return stage;
  }
  const from = (x: number): CameraPose => ({ position: [x, -4, 1], target: [0, 0, 0.5] });
  /** Moves the camera on by itself in each of `count` frames, as a film does, and counts the pictures. */
  function film(stage: Stage, count: number) {
    const { pictures } = pretend.renderer;
    const made = pictures.length;
    for (let frame = 0; frame < count; frame++) {
      stage.steer(from(frame / 100));
      play(1);
    }
    return pictures.length - made;
  }

  it("rests between the pictures of a machine that moves by itself, and leaves the computer half of the time", async () => {
    const stage = await plainStage(100);
    const pictures = film(stage, 120);
    expect(pictures).toBeGreaterThanOrEqual(8);
    expect(pictures).toBeLessThanOrEqual(10);
  });

  it("draws the view again at once after a small picture went over it, also while it rests", async () => {
    const stage = await plainStage(100);
    film(stage, 5);
    const { pictures } = pretend.renderer;
    play(1);
    const made = pictures.length;
    await stage.snapshotBlob({ pose: from(1), at: 0 }, 100);
    expect(pictures).toHaveLength(made + 1);
    play(1);
    expect(pictures).toHaveLength(made + 2);
  });

  it("never rests under your hand", async () => {
    const stage = await plainStage(100);
    const { pictures } = pretend.renderer;
    const made = pictures.length;
    mouse("pointerdown", 0, 0);
    for (let pull = 1; pull <= 5; pull++) {
      mouse("pointermove", pull * 20, 0);
      play(1);
    }
    expect(pictures).toHaveLength(made + 5);
  });
});
