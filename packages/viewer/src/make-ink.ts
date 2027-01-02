import { stageOutline, uiColors } from "@kinemate/design/tokens";
import { Color, LinearFilter, LinearMipmapLinearFilter, type Mesh, type Object3D, type PerspectiveCamera, type Scene, UnsignedByteType, Vector2, type WebGLRenderer } from "three";
import { createGuide, KIND } from "./styles/guide.ts";
import { createLines } from "./styles/lines.ts";
import { FAINTER, inked, wideOf } from "./styles/outline.ts";
import { createScreen } from "./styles/screen.ts";
import { INKED } from "./styles/shaders.ts";

const INKS = {
  light: { drawing: inked(uiColors.light.ink), line: inked(stageOutline.light.line), crease: inked(stageOutline.light.line), bad: inked(uiColors.light.bad) },
  // On a real part the edges are a crease, dark on every stage.
  dark: { drawing: inked(uiColors.dark.ink), line: inked(stageOutline.dark.line), crease: inked(stageOutline.light.line), bad: inked(uiColors.dark.bad) },
};

/** On a plain screen the lines are drawn this much bigger and brought down, as long as a picture has no more pixels than this. */
const FINER = { times: 2, most: 8_000_000 };
/** The rim of a small hole has short pieces: lines this many pixels long are still drawn. */
const SHORTEST = 0.2;

/** Draws the lines of `thing` over the picture that is there, as the outline style draws them: what lies behind a solid is left out. */
export function createInk(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, thing: Object3D) {
  const screen = createScreen(renderer);
  const guide = createGuide(renderer, scene, screen);
  const lines = createLines(renderer, scene, screen);
  const inking = screen.pass(INKED, { tEdges: null, uLine: new Color(), uCrease: new Color(), uBad: new Color(), uCrowd: 1 }, "over");
  const line = new Color();
  const size = new Vector2();
  const guided = [{ thing, kind: KIND.machine, whole: true, takes: ({ userData }: Mesh) => userData.hides === true }];
  const lined = [{ thing, strength: 1, whole: true, takes: ({ userData }: Mesh) => Boolean(userData.line) }];
  return {
    /** Has the shaders made beside the page. Draw one picture after it, while the page still loads. */
    async warm() {
      guide.warm(camera, guided);
      screen.warm([], [inking]);
      await lines.warm(camera, lined);
    },
    /** Draws them. `away` is how far the camera is from what it looks at, and `turned` how far the page's drawing has become the machine, 0 to 1. */
    draw(away: number, dark: boolean, turned: number) {
      renderer.getDrawingBufferSize(size);
      const ratio = renderer.getPixelRatio();
      const finer = ratio < FINER.times && size.x * size.y * FINER.times ** 2 <= FINER.most ? FINER.times : 1;
      screen.resize(size.x * finer, size.y * finer);
      const inks = INKS[dark ? "dark" : "light"];
      const { matrixWorldAutoUpdate } = scene;
      scene.matrixWorldAutoUpdate = false;
      try {
        guide.draw(camera, guided);
        const edges = screen.picture("edges", () => ({ type: UnsignedByteType, depthBuffer: true, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter }));
        lines.draw(camera, camera.projectionMatrix, lined, edges, { wide: wideOf(size.y * finer, ratio * finer), near: away * FAINTER.from, far: away * FAINTER.to, shortest: SHORTEST });
        // As on the page no line is fainter for standing among many.
        screen.cover(inking, null, { tEdges: edges.texture, uLine: line.lerpColors(inks.drawing, inks.line, turned), uCrease: inks.crease, uBad: inks.bad, uCrowd: turned });
      } finally {
        scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate;
        renderer.setRenderTarget(null);
      }
    },
    /** The graphics chip lost everything it held. */
    forget: screen.forget,
    dispose() {
      guide.dispose();
      lines.dispose();
      screen.dispose();
    },
  };
}
