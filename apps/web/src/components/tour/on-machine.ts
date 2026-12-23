/** A place on the stage, in CSS pixels from its top left. */
export type ScreenPoint = { x: number; y: number };

/** Comes and goes with a short fade. */
export const FADES = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.2 } };
/** A short label on the machine: dark words on light, whatever the theme, so they read on floor, steel and cartons alike. */
export const LABEL = "tag bg-paper/85 px-2 text-xs text-carbon";

/** A line goes no farther past the box than this, in pixels: a point right beside your eye falls miles away. */
const FAR = 8000;

export const written = ({ x, y }: ScreenPoint) => `${x.toFixed(1)} ${y.toFixed(1)}`;

/** Sets what differs, so a view that stands still costs the page nothing. */
export function put(element: Element, name: string, value: string) {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}

/** Puts `element` with its top left at `at`, on whole pixels, so its words stay sharp. Away while that is null. */
export const putAt = (element: Element, at: ScreenPoint | null | undefined) => put(element, "style", at ? `transform: translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)` : "visibility: hidden");

/** The line through `points`, broken where one can't be drawn. */
export function lineThrough(points: readonly (ScreenPoint | null)[]): string {
  let on = false;
  return points
    .flatMap((point) => {
      if (!point || Math.abs(point.x) > FAR || Math.abs(point.y) > FAR) {
        on = false;
        return [];
      }
      const pen = on ? "L" : "M";
      on = true;
      return [`${pen}${written(point)}`];
    })
    .join("");
}
