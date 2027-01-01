"use client";

import { t } from "@kinemate/words";
import { GripVertical } from "lucide-react";
import type { DragControls } from "motion/react";
import type { KeyboardEvent } from "react";
import { cn } from "cn";
import { FLUID } from "@/components/reveal";
import { Tip } from "@/components/tip";

/** How a row or a tab you put in order moves: the others glide out of its way, and let go it glides home as fast as they make room. */
export const GLIDES_HOME = { transition: FLUID, dragTransition: { bounceStiffness: 500, bounceDamping: 45 } } as const;

/**
 * The grip of a row you put in order, such as a saved view or a shot of the tour: drag it, or move
 * the row with the arrow keys while it has focus. `quiet` keeps its tooltip away, such as while you drag. `drag` is the row's own drag controls.
 */
export function ReorderGrip({ name, drag, quiet, className, onMove }: { name: string; drag: DragControls; quiet?: boolean; className?: string; onMove: (by: -1 | 1) => void }) {
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    onMove(event.key === "ArrowUp" ? -1 : 1);
  };
  return (
    <Tip label={t("model.grip.how")} disabled={quiet}>
      <button
        type="button"
        aria-label={t("model.grip.move", { name })}
        onPointerDown={(event) => drag.start(event)}
        onKeyDown={onKey}
        className={cn("focus-ring item grid h-7 w-5 shrink-0 cursor-grab touch-none place-items-center text-muted-foreground active:cursor-grabbing", className)}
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
