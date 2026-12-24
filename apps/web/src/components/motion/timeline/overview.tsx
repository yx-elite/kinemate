"use client";

import type { StepTime } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { type KeyboardEvent, memo, type PointerEvent, type Ref, useRef } from "react";
import type { Section } from "./layout";
import type { Hue } from "./rows";

/** How tall the strip is, and where its three lanes run: the belts, what slides or turns, and what is passed on. */
export const WHOLE = 14;
const LANES = { belt: { y: 3, thick: 2 }, slide: { y: 6.5, thick: 3 }, turn: { y: 6.5, thick: 3 }, carried: { y: 11, thick: 2 } } as const;
/** The least width of the window, so its two ends stay apart, in pixels. */
export const LEAST_WINDOW = 14;

type Props = {
  ref?: Ref<HTMLDivElement>;
  sections: readonly Section[];
  hues: ReadonlyMap<string, Hue>;
  times: ReadonlyMap<string, StepTime>;
  /** Seconds the strip spans, and its width in pixels. */
  span: number;
  width: number;
  /** The seconds in sight now, and a way to show others. */
  sight: () => readonly [number, number];
  onSight: (from: number, to: number) => void;
  /** The fewest seconds the window can show, at the closest zoom. */
  least: number;
};

/**
 * The whole cycle in one strip over the ruler: every step a small mark in its row's colour, and a
 * window round the part in sight. Drag the window to go elsewhere, its ends to zoom, or press beside it to jump there. The
 * chart moves the window and the playhead (`data-window`, `data-shade`, `data-whole-head`) without React.
 */
export function Overview({ ref, sections, hues, times, span, width, sight, onSight, least }: Props) {
  const held = useRef<{ kind: string; x: number; from: number; to: number }>(undefined);
  const drag = (event: PointerEvent<HTMLElement>) => {
    const grab = held.current;
    if (!grab || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const by = ((event.clientX - grab.x) / width) * span;
    if (grab.kind === "left") onSight(Math.max(0, Math.min(grab.to - least, grab.from + by)), grab.to);
    else if (grab.kind === "right") onSight(grab.from, Math.min(span, Math.max(grab.from + least, grab.to + by)));
    else onSight(grab.from + by, grab.to + by);
  };
  const press = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !width) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const kind = event.target instanceof HTMLElement ? (event.target.dataset.end ?? (event.target.dataset.window === undefined ? "beside" : "window")) : "beside";
    let [from, to] = sight();
    if (kind === "beside") {
      const at = ((event.clientX - event.currentTarget.getBoundingClientRect().left) / width) * span;
      [from, to] = [at - (to - from) / 2, at + (to - from) / 2];
      onSight(from, to);
    }
    held.current = { kind, x: event.clientX, from, to };
  };
  const step = (event: KeyboardEvent) => {
    const way = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!way || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    // The page's own arrows go from step to step: here they move the window.
    event.preventDefault();
    event.stopPropagation();
    const [from, to] = sight();
    onSight(from + (way * (to - from)) / 8, to + (way * (to - from)) / 8);
  };
  return (
    <div ref={ref} className="tl-whole relative cursor-pointer touch-none overflow-hidden select-none" style={{ height: WHOLE }} onPointerDown={press} onPointerMove={drag} onPointerUp={() => (held.current = undefined)} onPointerCancel={() => (held.current = undefined)}>
      <Marks sections={sections} hues={hues} times={times} span={span} width={width} />
      <span aria-hidden data-shade="left" className="tl-shade pointer-events-none absolute inset-y-0 right-full w-full will-change-transform" />
      <span aria-hidden data-shade="right" className="tl-shade pointer-events-none absolute inset-y-0 left-0 w-full will-change-transform" />
      <div data-window="" role="scrollbar" aria-label={t("timeline.chart.inSight")} aria-orientation="horizontal" aria-controls="cycle-lanes" aria-valuemin={0} aria-valuemax={Math.round(span)} aria-valuenow={0} tabIndex={0} onKeyDown={step} className="tl-window absolute inset-y-0 left-0 will-change-transform">
        <span data-end="left" className="tl-end absolute inset-y-0 left-0 w-[6px]" />
        <span data-end="right" className="tl-end absolute inset-y-0 right-0 w-[6px]" />
      </div>
      <span aria-hidden data-whole-head="" className="pointer-events-none absolute inset-y-0 left-0 w-[1.5px] bg-live will-change-transform" />
    </div>
  );
}

/** Every step as a short line, one path for each colour and lane: hundreds of steps are a handful of elements, drawn once. */
const Marks = memo(function Marks({ sections, hues, times, span, width }: Pick<Props, "sections" | "hues" | "times" | "span" | "width">) {
  const paths = new Map<string, { hue: Hue; thick: number; d: string }>();
  for (const row of sections.flatMap((section) => section.rows)) {
    const { y, thick } = LANES[row.kind];
    const hue = hues.get(row.id) ?? "grey";
    const key = `${hue}|${y}`;
    let d = "";
    for (const step of row.steps) {
      const { start, end } = times.get(step.id)!;
      d += `M${((start / span) * width).toFixed(1)} ${y}h${Math.max(1, ((end - start) / span) * width - 0.5).toFixed(1)}`;
    }
    if (d) paths.set(key, { hue, thick, d: (paths.get(key)?.d ?? "") + d });
  }
  return (
    <svg aria-hidden width={width} height={WHOLE} className="pointer-events-none absolute inset-0">
      {[...paths].map(([key, { hue, thick, d }]) => (
        <path key={key} data-hue={hue} d={d} strokeWidth={thick} />
      ))}
    </svg>
  );
});
