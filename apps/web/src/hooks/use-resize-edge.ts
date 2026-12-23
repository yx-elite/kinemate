import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";

/**
 * An edge you drag to change a width, for a `role="separator"` element: spread `edge` on it. The
 * arrow keys change the width in steps, and a double-click or Home sets it back. The owner keeps
 * the width inside `least` and `most`. `side` is the side of its card the edge is on: the right
 * one unless said. Moving the edge away from the card makes the card wider. On the `top` side the
 * edge changes a height the same way, such as the timeline's under the 3D view.
 *
 * While you drag any edge, `data-resizing` is on <html>: what glides when a panel opens (`flow`)
 * then follows the pointer at once.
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
      title: "Drag to resize · Double-click to reset",
      onPointerDown(event: PointerEvent<HTMLElement>) {
        // No text gets selected while the edge moves.
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { at: at(event), width };
        setDragging(true);
      },
      onPointerMove(event: PointerEvent<HTMLElement>) {
        if (start.current) onWidth(start.current.width + outward * (at(event) - start.current.at));
      },
      onPointerUp: end,
      onPointerCancel: end,
      onDoubleClick: onReset,
      onKeyDown(event: KeyboardEvent<HTMLElement>) {
        const steps: Record<string, number> = across ? { ArrowUp: -16, ArrowDown: 16 } : { ArrowLeft: -16, ArrowRight: 16 };
        const step = steps[event.key];
        if (!step && event.key !== "Home") return;
        event.preventDefault();
        if (step) onWidth(width + outward * step);
        else onReset();
      },
    } as const,
  };
}
