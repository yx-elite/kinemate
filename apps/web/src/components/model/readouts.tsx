"use client";

import { type Cost, lengthText } from "@kinemate/viewer";
import { Square } from "lucide-react";
import { Fragment, type ReactElement } from "react";

/** The counters you can show over the stage, each on its own, from the Display card. */
export type Counters = { fps: boolean; draws: boolean; triangles: boolean };
export const NO_COUNTERS: Counters = { fps: false, draws: false, triangles: false };

/**
 * What the stage measures, in a small see-through note under the view cube, at the stage's bottom
 * left: how big a floor square is while the grid shows, as a map's scale shows it (a square, then
 * its size), then each counter you turned on, all on one line. The `veil` keeps the words readable
 * on a bright or a dark background. Nothing while none shows, so the tools bar at the bottom
 * right stays short and clear of the chat's bar.
 */
export function Readouts({ square, cost, counters }: { square: number | null; cost: Cost | null | undefined; counters: Counters }) {
  const lines = [
    square !== null && (
      <output key="square" aria-label="Floor grid" title="One floor square" className="flex items-center gap-1.5">
        <Square aria-hidden size={11} className="shrink-0" />
        <span className="sr-only">1 square = </span>
        {lengthText(square)}
      </output>
    ),
    cost && counters.fps && (
      <output key="fps" aria-label="Frame rate">
        {cost.fps === null ? "still" : `${cost.fps} fps`}
      </output>
    ),
    cost && counters.draws && (
      <output key="draws" aria-label="Draws">
        {cost.drawings.toLocaleString("en")} draws
      </output>
    ),
    cost && counters.triangles && (
      <output key="triangles" aria-label="Triangles">
        {compact(cost.triangles)} triangles
      </output>
    ),
    // A counter that is off, or has no count yet, gives nothing, and takes no dot.
  ].filter((line): line is ReactElement => Boolean(line));
  if (lines.length === 0) return null;
  return (
    <div role="group" aria-label="Measures" className="veil flex items-center gap-2 px-2 py-1 font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">
      {lines.map((line, at) => (
        <Fragment key={at}>
          {at > 0 && <span aria-hidden>·</span>}
          {line}
        </Fragment>
      ))}
    </div>
  );
}

/** A big count kept short, such as 2.8 M or 940 K, so the note stays one short line. */
const compact = (count: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(count).replace(/([KMB])$/, " $1");
