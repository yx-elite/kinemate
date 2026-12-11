import { FACTORY_DEFAULTS } from "@kinemate/schema";
import { Box3, type Mesh, type MeshStandardMaterial, type Object3D, ShadowMaterial } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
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
    ownerDocument = new EventTarget();
    setPointerCapture() {}
    releasePointerCapture() {}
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
    /** Each picture: what it showed, and whether the shadow was drawn again for it. */
    pictures: { scene: Object3D; shadow: boolean }[] = [];
    /** What had its shaders built. */
    compiled: Object3D[] = [];
    constructor() {
      pretend.renderer = this;
    }
    setPixelRatio() {}
    getPixelRatio() {
      return 1;
    }
    setSize() {}
    render(scene: Object3D, camera: Object3D) {
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
      // three.js's own rule: the shadow is drawn for every picture, unless told to wait until asked.
      const { enabled, autoUpdate, needsUpdate } = this.shadowMap;
      this.pictures.push({ scene, shadow: enabled && (autoUpdate || needsUpdate) });
      this.shadowMap.needsUpdate = false;
    }
    compileAsync(made: Object3D) {
      this.compiled.push(made);
      return pretend.building;
    }
    dispose() {}
    forceContextLoss() {}
  }
  /** The machine's size, in metres: wide, deep and high. */
  const size: [number, number, number] = [1, 1, 1];
  return { Element, Renderer, renderer: undefined as unknown as Renderer, building: Promise.resolve(), size };
});

vi.mock("three", async (importOriginal) => ({ ...(await importOriginal<object>()), WebGLRenderer: pretend.Renderer, PMREMGenerator: class { dispose() {} } }));
vi.mock("three/addons/loaders/GLTFLoader.js", async () => {
  const { BoxGeometry, Group, Mesh, MeshStandardMaterial } = await import("three");
  /** A machine of one grey box, `pretend.size` big, standing on the floor. */
  const machine = () => {
    const [x, y, z] = pretend.size;
    const box = Object.assign(new Mesh(new BoxGeometry(x, y, z), new MeshStandardMaterial({ color: "#808080" })), { name: "box", userData: { part: "Machine/Box" } });
    box.position.z = z / 2;
    return new Group().add(box);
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

// The factory's pictures are drawn on a canvas, which the tests don't have.
const concrete = vi.hoisted(() => ({ picture: undefined as unknown }));
vi.mock("./factory/textures.ts", async (importOriginal) => {
  const { Texture } = await import("three");
  concrete.picture = new Texture();
  const plain = new Proxy({ concrete: concrete.picture, dispose() {} }, { get: (made, name) => (made as Record<string | symbol, unknown>)[name] ?? new Texture() });
  return { ...(await importOriginal<object>()), createPatterns: () => plain };
});

const paint = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
vi.stubGlobal("document", { createElement: () => ({ getContext: (kind: string) => (kind === "2d" ? paint : null) }) });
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

/** Drags across the 3D view with the mouse's main button, by `x` and `y` pixels. */
function drag(x: number, y: number) {
  const canvas = pretend.renderer.domElement;
  const pointer = (type: string, clientX: number, clientY: number) => Object.assign(new Event(type), { pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, clientX, clientY });
  canvas.dispatchEvent(pointer("pointerdown", 400, 300));
  for (const type of ["pointermove", "pointerup"]) for (const target of [canvas, canvas.ownerDocument]) target.dispatchEvent(pointer(type, 400 + x, 300 + y));
}

let stages: Stage[] = [];
afterEach(() => {
  for (const stage of stages) stage.dispose();
  stages = [];
  pretend.building = Promise.resolve();
  pretend.size.splice(0, 3, 1, 1, 1);
});

/** A stage on a page box of its own, until the test ends. */
function newStage() {
  const stage = createStage(new pretend.Element() as unknown as HTMLElement, false);
  stages.push(stage);
  return stage;
}

/** A stage with the machine on it, its first frames shown. */
async function staged() {
  const stage = newStage();
  await stage.load("machine.glb");
  play(10);
  return stage;
}

/** How high the top of the first mesh in the last picture that `is` is stands. */
function topOf(is: (mesh: Mesh) => boolean): number {
  let found: Mesh | undefined;
  pretend.renderer.pictures.at(-1)!.scene.traverse((object) => {
    if (!found && (object as Mesh).isMesh && is(object as Mesh)) found = object as Mesh;
  });
  return new Box3().setFromObject(found!).max.z;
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
    stage.setSelected("Machine/Box");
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
});
