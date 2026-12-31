"use client";

import type { Counters } from "@kinemate/schema";
import { type Cost, lengthText } from "@kinemate/viewer";
import { numberText, t } from "@kinemate/words";
import { Fragment, type ReactElement } from "react";
import { drawn } from "@/lib/drawn";
import { Tip } from "@/components/tip";

/** A chip of the readouts: small, see-through, one line, its digits all one width. */
const CHIP = "veil flex h-6 items-center gap-1.5 px-2 text-[11px] whitespace-nowrap text-foreground/75 tabular-nums";

/** Stands for a length while the line round it is written. No text holds it. */
const PLACE = "\u0000";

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
      <output key="fps" aria-label={t("model.counters.fps")}>
        {cost.fps === null ? t("model.readouts.still") : drawn("model.readouts.fps", { rate: <Num>{numberText(cost.fps)}</Num> })}
      </output>
    ),
    cost && counters.draws && (
      <output key="draws" aria-label={t("model.counters.draws")}>
        {drawn("model.readouts.draws", { count: cost.drawings, draws: <Num>{numberText(cost.drawings)}</Num> })}
      </output>
    ),
    cost && counters.triangles && (
      <output key="triangles" aria-label={t("model.counters.triangles")}>
        {drawn("model.readouts.triangles", { count: cost.triangles, triangles: <Num>{compact(cost.triangles)}</Num> })}
      </output>
    ),
    // A counter that is off, or has no count yet, gives nothing, and takes no dot.
  ].filter((line): line is ReactElement => Boolean(line));
  if (square === null && counts.length === 0) return null;
  /** The words round the length of a floor square: the length alone shows, and a screen reader hears the whole line. */
  const [before, after] = t("model.readouts.square", { length: PLACE }).split(PLACE);
  return (
    <div role="group" aria-label={t("model.readouts.name")} className="on-stage flex items-center gap-1.5">
      {square !== null && (
        <Tip label={t("model.readouts.squareHint")}>
          <output aria-label={t("model.display.grid")} className={CHIP}>
            {/* A map's scale bar: open at the top, as long as the words are short. */}
            <span aria-hidden className="h-[5px] w-7 shrink-0 border border-t-0 border-current" />
            <span className="sr-only">{before}</span>
            {lengthText(square)}
            {after && <span className="sr-only">{after}</span>}
          </output>
        </Tip>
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
const compact = (count: number) => numberText(count, 1, { notation: "compact" }).replace(/([KMB])$/, " $1");
