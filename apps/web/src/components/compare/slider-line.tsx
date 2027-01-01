"use client";

import type { CompareHandle } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { ChevronsLeftRight } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, type RefObject, useEffect, useRef, useState } from "react";

/** How far an arrow key moves the line, as a share of the free part. */
const STEP = 0.02;

/**
 * The line of the slider: the older file shows at its left and the newer one at its right. You drag it anywhere along its height, and it stays
 * under the pointer. It is moved without React, with the picture under it, so the two never come apart.
 */
export function SliderLine({ view, from, to }: { view: RefObject<CompareHandle | null>; from: string; to: string }) {
  const line = useRef<HTMLDivElement>(null);
  const held = useRef<number | null>(null);
  /** Where the line stands between the panels, in hundredths, for a screen reader. */
  const [at, setAt] = useState(50);
  useEffect(() => {
    const stage = view.current;
    stage?.watchLine((left) => {
      if (line.current) line.current.style.transform = `translateX(${left}px)`;
      // It keeps its place while the page shows the files another way.
      const free = stage.free();
      if (free.right > free.left) setAt(Math.round(((left - free.left) / (free.right - free.left)) * 100));
    });
    return () => stage?.watchLine();
  }, [view]);

  const put = (share: number) => view.current?.setLine(share);
  const move = (event: PointerEvent<HTMLElement>) => {
    const stage = view.current;
    const parent = line.current?.offsetParent;
    if (held.current === null || !stage || !parent) return;
    const { left, right } = stage.free();
    put((event.clientX - parent.getBoundingClientRect().left - held.current - left) / (right - left));
  };
  const drop = () => {
    held.current = null;
  };
  const press = (event: KeyboardEvent) => {
    const steps: Record<string, number> = { ArrowLeft: at / 100 - STEP, ArrowRight: at / 100 + STEP, Home: 0, End: 1 };
    const next = steps[event.key];
    if (next === undefined) return;
    event.preventDefault();
    put(next);
  };
  return (
    <div ref={line} className="pointer-events-none absolute inset-y-0 left-0 z-[2] w-0 will-change-transform">
      <div aria-hidden className="absolute inset-y-0 -left-px w-0.5 bg-(--km-ink)" />
      <span className="veil absolute top-15 right-3 px-2.5 py-1 text-xs font-medium whitespace-nowrap tabular-nums">{from}</span>
      <span className="veil absolute top-15 left-3 px-2.5 py-1 text-xs font-medium whitespace-nowrap tabular-nums">{to}</span>
      <div
        role="slider"
        tabIndex={0}
        aria-label={t("compare.line", { from, to })}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={at}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          event.currentTarget.focus({ preventScroll: true });
          // The line stays under the pointer where you took it.
          held.current = event.clientX - line.current!.getBoundingClientRect().left;
        }}
        onPointerMove={move}
        onPointerUp={drop}
        onPointerCancel={drop}
        onKeyDown={press}
        className="group pointer-events-auto absolute inset-y-0 -left-4 w-8 cursor-ew-resize touch-none outline-none"
      >
        <span className="knob absolute inset-0 m-auto grid size-8 place-items-center rounded-full text-foreground group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-(--ring) dark:text-background">
          <ChevronsLeftRight size={16} />
        </span>
      </div>
    </div>
  );
}
