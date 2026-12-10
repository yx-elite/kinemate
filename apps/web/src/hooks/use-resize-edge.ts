import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";

/**
 * An edge you drag to change a width, for a `role="separator"` element: spread `edge` on it. The
 * arrow keys change the width in steps, and a double-click or Home sets it back. The owner keeps
 * the width inside `least` and `most`. `side` is the side of its card the edge is on: the right
 * one unless said. Moving the edge away from the card makes the card wider.
 */
export function useResizeEdge({ label, width, least, most, onWidth, onReset, side = "right" }: { label: string; width: number; least: number; most: number; onWidth: (width: number) => void; onReset: () => void; side?: "left" | "right" }) {
  const outward = side === "left" ? -1 : 1;
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; width: number } | null>(null);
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
      "aria-orientation": "vertical",
      "aria-label": label,
      "aria-valuemin": least,
      "aria-valuemax": most,
      "aria-valuenow": width,
      title: "Drag to resize · Double-click to reset",
      onPointerDown(event: PointerEvent<HTMLElement>) {
        // No text gets selected while the edge moves.
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { x: event.clientX, width };
        setDragging(true);
      },
      onPointerMove(event: PointerEvent<HTMLElement>) {
        if (start.current) onWidth(start.current.width + outward * (event.clientX - start.current.x));
      },
      onPointerUp: end,
      onPointerCancel: end,
      onDoubleClick: onReset,
      onKeyDown(event: KeyboardEvent<HTMLElement>) {
        const step = { ArrowLeft: -16, ArrowRight: 16 }[event.key];
        if (!step && event.key !== "Home") return;
        event.preventDefault();
        if (step) onWidth(width + outward * step);
        else onReset();
      },
    } as const,
  };
}
