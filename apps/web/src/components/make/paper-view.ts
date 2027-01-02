// How you move and zoom the plan's drawing: where its own corner stands on the stage, and how many times its size it is. Sums only.

export type PaperView = { x: number; y: number; zoom: number };
export const AT_HOME: PaperView = { x: 0, y: 0, zoom: 1 };
/** The smallest and the biggest it gets. */
const [LEAST, MOST] = [0.5, 12];
/** How much of the free part of the stage always shows some of the drawing, in pixels. */
const KEEPS = 80;

/** `view` zoomed `times`, where the point at `x`, `y` stays under the pointer. */
export function zoomed(view: PaperView, times: number, x: number, y: number): PaperView {
  const zoom = Math.min(MOST, Math.max(LEAST, view.zoom * times));
  const by = zoom / view.zoom;
  return { x: x - (x - view.x) * by, y: y - (y - view.y) * by, zoom };
}
/** `view` on its way to `to`. */
export const between = (from: PaperView, to: PaperView, share: number): PaperView => ({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share, zoom: from.zoom * (to.zoom / from.zoom) ** share });
export const isHome = ({ x, y, zoom }: PaperView) => Math.abs(x) < 0.5 && Math.abs(y) < 0.5 && Math.abs(zoom - 1) < 0.001;
/** Keeps some of a drawing that stands in `box` on the page in sight: it can't be lost. */
export function kept(view: PaperView, box: { left: number; top: number; width: number; height: number }): PaperView {
  const inside = (at: number, from: number, long: number) => Math.min(from + long - KEEPS - from * view.zoom, Math.max(from + KEEPS - (from + long) * view.zoom, at));
  return { ...view, x: inside(view.x, box.left, box.width), y: inside(view.y, box.top, box.height) };
}
