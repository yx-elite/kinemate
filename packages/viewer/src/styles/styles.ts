import type { Level, VisualStyle } from "@kinemate/schema";
import { stageFactory } from "@kinemate/design/tokens";
import { Matrix4, Mesh, MeshStandardMaterial, type Object3D, PlaneGeometry, type Texture, Vector2 } from "three";
import { bareWith, createGuide, without, withoutShadow } from "./guide.ts";
import { createLines } from "./lines.ts";
import { createOutline } from "./outline.ts";
import type { Ground, StageParts } from "./parts.ts";
import { createRealistic } from "./realistic.ts";
import { scattered } from "./scatter.ts";
import { createScreen } from "./screen.ts";
import { COPY, OVER } from "./shaders.ts";

// The styles besides the shaded one, which three.js draws by itself. Each first draws a guide: what every pixel
// shows and how far away it is. A moving view is one picture a frame. One that rests gets finer: each new picture,
// taken a part of a pixel aside, is added to those before it, until there are enough of them.

/** A style that isn't three.js's own. */
export type OwnStyle = Exclude<VisualStyle, "shaded">;

/** How many pictures a resting view adds up. */
const RESTS: Record<OwnStyle, Record<Level, number>> = {
  outline: { standard: 12, high: 12, ultra: 12 },
  realistic: { standard: 24, high: 40, ultra: 72 },
};
/** How many pictures one picture of a film adds up. */
const FILMED = 4;
/** How many samples each pixel of a moving realistic view takes, so the wires of a fence hold together: fewer for a computer that needs help, or where the pixels are small. */
const SAMPLES = { most: 4, few: 2, small: 2_600_000 };
/** How long the shaders of a style may take beside the page. Then the style shows, and the page waits for the rest. */
const LONGEST_WARM_MS = 15_000;

/** What a picture is drawn for: a view that moves or rests, or a film, whose every picture is whole at once. */
export type Drawing = { style: OwnStyle; level: Level; moving: boolean; filming: boolean; /** How much of its sharpness this computer can draw: of an outline only what finds the hidden lines, never the lines. */ share: number };

/** Draws the outline and the realistic style on the stage's own canvas. Made when the first of them shows. */
export function createStyles(parts: StageParts) {
  const { renderer, scene, camera, over, factory, disc, radius } = parts;
  const screen = createScreen(renderer);
  const guide = createGuide(renderer, scene, screen);
  const ground: Ground = new Mesh(new PlaneGeometry(260, 260), new MeshStandardMaterial({ color: stageFactory.floor, roughness: 0.4 }));
  ground.visible = false;
  scene.add(ground);
  const lines = createLines(renderer, scene, screen);
  const outline = createOutline(parts, ground, screen, guide, lines);
  const realistic = createRealistic(parts, ground, screen, guide);
  const copy = screen.pass(COPY, { tFrom: null, uPack: false });
  const mix = screen.pass(COPY, { tFrom: null, uPack: false }, "mix");
  const laid = screen.pass(OVER, { tFrom: null }, "over");

  /** How many pictures are added up now, beside the first, and how many it takes. */
  let rested = 0;
  let most = 0;
  /** What the last picture was drawn from, to know when nothing moved. */
  let last = "";
  /** Counts the pictures of a moving view: each is taken a part of a pixel aside. */
  let went = 0;
  const canvas = new Vector2();

  const samplesOf = (level: Level) => (level === "standard" || canvas.x * canvas.y > SAMPLES.small ? SAMPLES.few : SAMPLES.most);

  /** Points the camera at another part of each pixel. */
  function aside(at: number) {
    const { elements } = camera.projectionMatrix;
    elements[8]! += ((scattered(at, 2) - 0.5) * 2) / canvas.x;
    elements[9]! += ((scattered(at, 3) - 0.5) * 2) / canvas.y;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  /** Draws one picture and adds it to the sum of the `added` ones before it. */
  function add({ style, level, moving, filming }: Drawing, added: number) {
    const projection = camera.projectionMatrix.clone();
    const back = camera.projectionMatrixInverse.clone();
    const saw = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const follows = style === "realistic" && added === 0 && !filming;
    if (follows) aside((went = (went % 8) + 1));
    else if (filming || added > 0) aside(filming ? added + 1 : added);
    const picture = style === "outline" ? outline.draw(filming, projection) : realistic.draw({ turn: added, mirror: level !== "standard", samples: follows ? samplesOf(level) : 0, saw: follows ? saw : undefined });
    camera.projectionMatrix.copy(projection);
    camera.projectionMatrixInverse.copy(back);
    const sum = moving && !filming ? undefined : screen.picture("sum");
    mix.blendAlpha = 1 / (added + 1);
    if (sum) screen.cover(added === 0 ? copy : mix, sum, { tFrom: picture, uPack: style === "realistic" && !follows });
    const whole = sum?.texture ?? picture;
    if (style === "realistic") realistic.follow(whole, saw);
    else realistic.follow();
    return whole;
  }

  /** Lays what belongs to no solid over the picture, such as marks and handles: hidden where a solid stands before it. */
  function layOver() {
    const shown = [...over, ...(factory.handles.visible ? [factory.group] : [])].filter((thing) => thing.visible && (thing instanceof Mesh || thing.children.some((child) => child.visible)));
    if (shown.length === 0) return;
    const picture = screen.picture(screen.coarse < 1 ? "over coarse" : "over", () => ({ depthBuffer: true, depthTexture: screen.guide.depthTexture! }), screen.coarse);
    without([factory.hall], () => bareWith(scene, shown.map((thing) => ({ thing })), () => withoutShadow(renderer, () => screen.draw(scene, camera, picture, true))));
    screen.cover(laid, null, { tFrom: picture.texture });
  }

  const finish = ({ style, moving, filming }: Drawing, picture: Texture) => (style === "outline" ? screen.cover(copy, null, { tFrom: picture, uPack: false }) : realistic.finish(picture, null, moving && !filming));

  return {
    /** Gets the shaders of `style` made beside the page, so its first picture doesn't hold the page up. `made` is a model that isn't on the stage yet. */
    async warm(style: OwnStyle, made?: Object3D) {
      screen.warm([copy, mix], [copy, laid]);
      if (style === "realistic") realistic.warm(made);
      else await outline.warm(made);
      const programs = (renderer.info.programs ?? []) as unknown as { isReady(): boolean }[];
      const until = performance.now() + LONGEST_WARM_MS;
      while (performance.now() < until && !programs.every((program) => program.isReady())) await new Promise((resolve) => setTimeout(resolve, 15));
    },
    /** Draws the scene as it stands on the canvas. The camera's place must be up to date. */
    draw(drawing: Drawing) {
      const { style, level, moving, filming, share } = drawing;
      renderer.getDrawingBufferSize(canvas);
      const info = renderer.info;
      info.autoReset = false;
      info.reset();
      const fresh = screen.resize(canvas.x, canvas.y);
      screen.coarse = style === "outline" && !filming ? share : 1;
      if (fresh) realistic.follow();
      const state = `${style} ${level} ${screen.coarse} ${camera.matrixWorld.elements.join()} ${camera.projectionMatrix.elements.join()}`;
      const changed = fresh || state !== last || renderer.shadowMap.needsUpdate;
      last = state;
      most = filming ? FILMED - 1 : RESTS[style][level];
      if (style === "outline") {
        // It has no shadow: the next picture that has one draws it.
        if (renderer.shadowMap.needsUpdate) realistic.shadowGone();
        renderer.shadowMap.needsUpdate = false;
      }
      // Under every layer of the stage's floor, so none of them hides in it.
      const { x, y, z } = factory.group.visible ? factory.group.position : disc.position;
      ground.position.set(x, y, z - (factory.group.visible ? 0.001 : radius() * 0.004));
      scene.updateMatrixWorld();
      // While the view moves the light of the hall may be a step behind: the first resting picture has it right.
      const dressed = style === "realistic" && (changed || (!moving && rested === 0)) && realistic.prepare(!moving);
      scene.matrixWorldAutoUpdate = camera.matrixWorldAutoUpdate = false;
      try {
        if (changed || dressed || moving || filming) rested = 0;
        else if (rested < most) rested++;
        else {
          finish(drawing, screen.picture("sum").texture);
          layOver();
          return;
        }
        let sum = add(drawing, rested);
        while (filming && rested < most) sum = add(drawing, ++rested);
        finish(drawing, sum);
        layOver();
      } finally {
        scene.matrixWorldAutoUpdate = camera.matrixWorldAutoUpdate = true;
        renderer.setRenderTarget(null);
        info.autoReset = true;
      }
    },
    /** Whether a view that rests would get finer with one more picture. */
    get unfinished() {
      return rested < most;
    },
    /** The next picture starts afresh, with a shadow of its own: something else drew on the canvas, or the style changed. */
    restart() {
      last = "";
      realistic.shadowGone();
    },
    /** The graphics chip lost everything it held. */
    forget() {
      last = "";
      screen.forget();
      realistic.forget();
    },
    dispose() {
      realistic.dispose();
      scene.remove(ground);
      ground.geometry.dispose();
      ground.material.dispose();
      guide.dispose();
      lines.dispose();
      screen.dispose();
    },
  };
}
export type Styles = ReturnType<typeof createStyles>;
