/** What to do with a drag. `start` and `done` also hear a tap. */
type Drag = {
  /** Whether a press there counts. */
  at: (event: PointerEvent) => boolean;
  start?: (event: PointerEvent) => void;
  /** How far it went since the last time, in pixels. */
  move: (event: PointerEvent, x: number, y: number) => void;
  done?: () => void;
};
/** How far a finger goes sideways before it drags. */
const SIDEWAYS = 6;

/** A drag in `el`. A mouse drags at once. A finger must go sideways first, because up and down scrolls the page. */
export function onDrag(el: HTMLElement, { at, start, move, done }: Drag) {
  let from: { x: number; y: number; on: boolean } | undefined;
  const begin = (event: PointerEvent) => {
    from!.on = true;
    el.setPointerCapture(event.pointerId);
    el.setAttribute("data-drags", "");
    start?.(event);
  };
  el.addEventListener("pointerdown", (event) => {
    if (event.button || !at(event)) return;
    from = { x: event.clientX, y: event.clientY, on: false };
    if (event.pointerType === "touch") return;
    event.preventDefault();
    begin(event);
  });
  el.addEventListener("pointermove", (event) => {
    if (!from) return;
    const [x, y] = [event.clientX - from.x, event.clientY - from.y];
    if (!from.on) {
      if (Math.abs(x) < SIDEWAYS) return;
      begin(event);
    } else if (x || y) move(event, x, y);
    from.x = event.clientX;
    from.y = event.clientY;
  });
  const end = (event: PointerEvent) => {
    if (!from) return;
    const tap = !from.on && event.type === "pointerup" && at(event);
    if (tap) start?.(event);
    if (tap || from.on) done?.();
    from = undefined;
    el.removeAttribute("data-drags");
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
}
