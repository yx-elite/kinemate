"use client";

import type { Counters } from "@kinemate/schema";
import { type Cost, lengthText } from "@kinemate/viewer";
import { Fragment, type ReactElement } from "react";

/** A chip of the readouts: small, see-through, one line, its digits all one width. */
const CHIP = "veil flex h-6 items-center gap-1.5 px-2 text-[11px] whitespace-nowrap text-foreground/75 tabular-nums";

/** A number in the full text colour, so it stands out from its softer word. */
const Num = ({ children }: { children: string }) => <span className="text-foreground">{children}</span>;

/**
 * What the stage measures, under the view cube at the stage's bottom left, in small see-through
 * chips. The floor scale has its own chip while the grid shows, as a map shows it: a scale bar,
 * then how long one floor square is. The counters you turned on stand beside it in a chip of their own, their numbers
 * in the full text colour and their words a little softer, so you read the numbers at a glance. The `veil` keeps
 * them readable on a bright or a dark background. Nothing while none shows.
 */
export function Readouts({ square, cost, counters }: { square: number | null; cost: Cost | null | undefined; counters: Counters }) {
  const counts = [
    cost && counters.fps && (
      <output key="fps" aria-label="Frame rate">
        {cost.fps === null ? "still" : <><Num>{String(cost.fps)}</Num> fps</>}
      </output>
    ),
    cost && counters.draws && (
      <output key="draws" aria-label="Draws">
        <Num>{cost.drawings.toLocaleString("en")}</Num> draws
      </output>
    ),
    cost && counters.triangles && (
      <output key="triangles" aria-label="Triangles">
        <Num>{compact(cost.triangles)}</Num> triangles
      </output>
    ),
    // A counter that is off, or has no count yet, gives nothing, and takes no dot.
  ].filter((line): line is ReactElement => Boolean(line));
  if (square === null && counts.length === 0) return null;
  return (
    <div role="group" aria-label="Measures" className="on-stage flex items-center gap-1.5">
      {square !== null && (
        <output aria-label="Floor grid" title="One floor square" className={CHIP}>
          {/* A map's scale bar: open at the top, as long as the words are short. */}
          <span aria-hidden className="h-[5px] w-7 shrink-0 border border-t-0 border-current" />
          <span className="sr-only">1 square = </span>
          {lengthText(square)}
        </output>
      )}
      {counts.length > 0 && (
        <div className={CHIP}>
          {counts.map((line, at) => (
            <Fragment key={at}>
              {at > 0 && <span aria-hidden className="opacity-60">·</span>}
              {line}
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

/** A big count kept short, such as 2.8 M or 940 K, so the note stays one short line. */
const compact = (count: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(count).replace(/([KMB])$/, " $1");
