"use client";

import { t } from "@kinemate/words";
import { GripVertical } from "lucide-react";
import type { DragControls } from "motion/react";
import type { KeyboardEvent } from "react";
import { Tip } from "@/components/tip";

/**
 * The grip of a row you put in order, such as a saved view or a shot of the tour: drag it, or move
 * the row with the arrow keys while it has focus. `drag` is the row's own drag controls.
 */
export function ReorderGrip({ name, drag, onMove }: { name: string; drag: DragControls; onMove: (by: -1 | 1) => void }) {
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    onMove(event.key === "ArrowUp" ? -1 : 1);
  };
  return (
    <Tip label={t("model.grip.how")}>
      <button
        type="button"
        aria-label={t("model.grip.move", { name })}
        onPointerDown={(event) => drag.start(event)}
        onKeyDown={onKey}
        className="focus-ring item grid h-7 w-5 shrink-0 cursor-grab touch-none place-items-center text-muted-foreground active:cursor-grabbing"
      >
        <GripVertical size={14} />
      </button>
    </Tip>
  );
}

/** `list` with the item at `at` moved `by` one place, or null at either end. */
export function movedIn<T>(list: readonly T[], at: number, by: -1 | 1): T[] | null {
  const to = at + by;
  if (at < 0 || to < 0 || to >= list.length) return null;
  const next = [...list];
  [next[at], next[to]] = [next[to]!, next[at]!];
  return next;
}
