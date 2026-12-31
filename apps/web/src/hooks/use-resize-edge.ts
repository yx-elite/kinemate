import { t } from "@kinemate/words";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";

/** A little longer than `flow` takes, so its glide is never cut short. */
const SETTLE_MS = 500;
let settled: ReturnType<typeof setTimeout> | undefined;
/** For as long as a panel glides to a size you did not drag, `data-settling` is on <html>. */
function settle() {
  const { dataset } = document.documentElement;
  dataset.settling = "";
  clearTimeout(settled);
  settled = setTimeout(() => delete dataset.settling, SETTLE_MS);
}

/** Tells the edge's light where the pointer is, with no drawing by React: it moves with every move of the pointer. */
const light = ({ currentTarget, nativeEvent }: PointerEvent<HTMLElement>, across: boolean) => currentTarget.style.setProperty("--at", `${across ? nativeEvent.offsetX : nativeEvent.offsetY}px`);

/**
 * An edge you drag to change a width, for a `role="separator"` element: spread `edge` on it. The
 * arrow keys change the width in steps, and a double-click or Home sets it back. The owner keeps
 * the width inside `least` and `most`. `side` is the side of its card the edge is on: the right
 * one unless said. Moving the edge away from the card makes the card wider. On the `top` side the
 * edge changes a height the same way, such as the timeline's under the 3D view.
 *
 * It wears `pull-edge`: a soft light on its line that follows the pointer (`--at`), the same on
 * every edge of the app.
 *
 * While you drag any edge, `data-resizing` is on <html>: no glide plays then (`motion.css`), so everything
 * follows the pointer at once. A reset or an arrow key puts `data-settling` there instead, so
 * the panel glides to its new size, and everything that keeps to it glides along.
 */
export function useResizeEdge({ label, width, least, most, onWidth, onReset, side = "right" }: { label: string; width: number; least: number; most: number; onWidth: (width: number) => void; onReset: () => void; side?: "left" | "right" | "top" }) {
  const outward = side === "right" ? 1 : -1;
  const across = side === "top";
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ at: number; width: number } | null>(null);
  useEffect(() => {
    if (!dragging) return;
    document.documentElement.dataset.resizing = "";
    return () => void delete document.documentElement.dataset.resizing;
  }, [dragging]);
  const at = (event: PointerEvent<HTMLElement>) => (across ? event.clientY : event.clientX);
  const end = (event: PointerEvent<HTMLElement>) => {
    if (!start.current) return;
    start.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return {
    dragging,
    edge: {
      role: "separator",
      tabIndex: 0,
      "aria-orientation": across ? "horizontal" : "vertical",
      "aria-label": label,
      "aria-valuemin": least,
      "aria-valuemax": most,
      "aria-valuenow": width,
      "data-active": dragging || undefined,
      "data-says": t("common.resizeEdge"),
      onPointerDown(event: PointerEvent<HTMLElement>) {
        // No text gets selected while the edge moves.
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        light(event, across);
        start.current = { at: at(event), width };
        setDragging(true);
      },
      onPointerMove(event: PointerEvent<HTMLElement>) {
        light(event, across);
        if (start.current) onWidth(start.current.width + outward * (at(event) - start.current.at));
      },
      onPointerUp: end,
      onPointerCancel: end,
      onDoubleClick() {
        settle();
        onReset();
      },
      onKeyDown(event: KeyboardEvent<HTMLElement>) {
        const steps: Record<string, number> = across ? { ArrowUp: -16, ArrowDown: 16 } : { ArrowLeft: -16, ArrowRight: 16 };
        const step = steps[event.key];
        if (!step && event.key !== "Home") return;
        event.preventDefault();
        settle();
        if (step) onWidth(width + outward * step);
        else onReset();
      },
    } as const,
  };
}
