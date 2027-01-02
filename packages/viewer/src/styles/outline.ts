import { stageOutline } from "@kinemate/design/tokens";
import { Color, LinearFilter, LinearMipmapLinearFilter, type Matrix4, type Object3D, RedFormat, UnsignedByteType } from "three";
import { type Guide, type Guided, KIND } from "./guide.ts";
import type { Ground, StageParts } from "./parts.ts";
import type { Lined, Lines } from "./lines.ts";
import type { Screen } from "./screen.ts";
import { DRAWING } from "./shaders.ts";

/** From where to where a line gets fainter, in how far the camera stands from what it looks at. */
export const FAINTER = { from: 0.75, to: 2.6 };
/** How strong the lines of the hall are, beside the machine's. */
const HALL = 0.42;

/** A view lower than this, in CSS pixels, has thinner lines: else those of a fence fill it. */
const SMALL = 600;
/** How wide a line is, in CSS pixels. */
export const LINE = 1.15;

/** How wide its lines are in a view this many pixels high, when one pixel of the page is `ratio` of them. */
export const wideOf = (height: number, ratio: number) => Math.max(1.15, LINE * ratio * Math.min(1, height / ratio / SMALL));

/** A colour as the screen shows it: the drawing is mixed in the screen's own colours, not in light. */
export const inked = (hex: string) => new Color(hex).convertLinearToSRGB();
const INKS = {
  light: { uLine: inked(stageOutline.light.line), uFace: inked(stageOutline.light.face), uGround: inked(stageOutline.light.ground) },
  dark: { uLine: inked(stageOutline.dark.line), uFace: inked(stageOutline.dark.face), uGround: inked(stageOutline.dark.ground) },
};

/** The outline: a drawing of the machine in thin lines, dark on a light ground or light on a dark one. It has no light and no shadow. */
export function createOutline({ renderer, camera, target, machine, fading, factory, dark }: StageParts, ground: Ground, screen: Screen, guide: Guide, lines: Lines) {
  const drawing = screen.pass(DRAWING, { tGuide: null, tEdges: null, ...INKS.light });
  /** What the guide shows, and what has lines. `made` is a model that isn't on the stage yet, in the machine's place. */
  const guided = (made: Object3D = machine): Guided[] => [
    { thing: made, kind: KIND.machine },
    { thing: fading, kind: KIND.machine, whole: true },
    // The hall has a floor of its own, with lines on it.
    factory.group.visible ? { thing: factory.group, kind: KIND.hall } : { thing: ground, kind: KIND.floor },
  ];
  const lined = (made: Object3D = machine): Lined[] => [{ thing: made, strength: 1 }, { thing: fading, strength: 1, whole: true }, ...(factory.group.visible ? [{ thing: factory.group, strength: HALL, flat: true }] : [])];
  return {
    /** Gets the lines and the shaders ready beside the page. */
    async warm(made?: Object3D) {
      guide.warm(camera, guided(made));
      screen.warm([drawing], []);
      await lines.warm(camera, lined(made));
    },
    /** Draws the picture. `straight` is what the camera sees when no pixel is taken aside: the lines stay on it. A `filmed` one has lines as wide as on a fine screen: it is shown smaller than it is drawn. */
    draw(filmed: boolean, straight: Matrix4) {
      guide.draw(camera, guided());
      const edges = screen.picture("edges", () => ({ type: UnsignedByteType, format: RedFormat, depthBuffer: true, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter }));
      const drawn = screen.picture("outline");
      const away = camera.position.distanceTo(target);
      lines.draw(camera, straight, lined(), edges, {
        wide: filmed ? Math.max(1.2, screen.size.height / 850) : wideOf(screen.size.height, renderer.getPixelRatio()),
        near: away * FAINTER.from,
        far: away * FAINTER.to,
      });
      screen.cover(drawing, drawn, { tGuide: screen.guide.texture, tEdges: edges.texture, ...INKS[dark() ? "dark" : "light"] });
      return drawn.texture;
    },
  };
}
