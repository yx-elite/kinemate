"use client";

import { t } from "@kinemate/words";
import { cn } from "cn";
import { memo } from "react";
import { placeOf, type Scale } from "./lane";
import { rulerMarks } from "./layout";
import { textWidth } from "./text-width";
import { PAD } from "./use-window";
import { round } from "./words";

/** The room between a mark of the ruler and its number, in pixels. */
export const LABEL_PAD = 5;
/** How near a number may come to the cycle's end, and to the target's words, in pixels: a nearer one gives way. */
const ROOM = { end: 62, target: 12 };

/** A mark of the ruler, at so many seconds: a longer one with a number (`major`), or a short one between. */
type Mark = { at: number; major: boolean };

/** The ruler's marks near the view. Each is counted in small steps, so 0.1 s marks never drift. None until the ruler has a width. */
export function marksOf({ perSecond, from: left, to: right }: Scale, span: number): Mark[] {
  if (!perSecond) return [];
  const { major, minor } = rulerMarks(perSecond);
  const every = Math.round(major / minor);
  const nth = (pixels: number) => (pixels - PAD) / perSecond / minor;
  const [from, to] = [Math.max(0, Math.floor(nth(left))), Math.min(Math.floor(span / minor + 1e-9), Math.ceil(nth(right)))];
  return Array.from({ length: Math.max(0, to - from + 1) }, (_, at) => ({ at: (from + at) * minor, major: (from + at) % every === 0 }));
}

type Props = { marks: readonly Mark[]; perSecond: number };

/** The marks and numbers of a ruler `span` seconds long, with the cycle's end and the cycle time you aim for. Drawn again only as the scale or the cycle changes, never while it plays. */
export const RulerMarks = memo(function RulerMarks({ marks, perSecond, letters, span, cycle, target }: Props & { letters: number; span: number; cycle: number; target?: number }) {
  const px = (at: number) => placeOf(at, perSecond);
  const said = (at: number) => t("when.seconds", { seconds: round(at) });
  const end = cycle > 0 ? cycle : undefined;
  const wide = (words: string) => textWidth(words, letters) + LABEL_PAD + 1;
  const edge = px(span) + PAD;
  // The target's words stand after its line, or before it where the ruler ends.
  const aim = t("timeline.chart.target", { time: said(target ?? 0) });
  const line = px(target ?? 0);
  const before = line + wide(aim) > edge;
  const [aimFrom, aimTo] = before ? [line - wide(aim), line] : [line, line + wide(aim)];
  const underTarget = (from: number, to: number) => target !== undefined && from < aimTo && to > aimFrom;
  const crowds = (at: number) => {
    const [from, to] = [px(at), px(at) + wide(said(at))];
    return (end !== undefined && at <= end && px(end) - from < ROOM.end) || to > edge || underTarget(from - ROOM.target, to + ROOM.target);
  };
  return (
    <>
      {marks.map((mark) => (
        <span key={mark.at} aria-hidden data-major={mark.major || undefined} className={cn("tl-tick absolute bottom-0 w-px", mark.major ? "h-1.5" : "h-[3px]")} style={{ left: px(mark.at) }} />
      ))}
      {marks.map(
        (mark) =>
          mark.major &&
          !crowds(mark.at) && (
            <span key={`label:${mark.at}`} data-label={`${px(mark.at)}|${wide(said(mark.at))}`} className="absolute top-0" style={{ left: px(mark.at), paddingLeft: LABEL_PAD }}>
              {said(mark.at)}
            </span>
          ),
      )}
      {end !== undefined && (
        <>
          <span aria-hidden data-major="" className="tl-tick absolute bottom-0 h-1.5 w-px" style={{ left: px(end) }} />
          {end * perSecond > 60 && !underTarget(px(end) - wide(said(end)), px(end)) && (
            <span className="absolute top-0 -translate-x-full text-foreground" style={{ left: px(end), paddingRight: LABEL_PAD }}>
              {said(end)}
            </span>
          )}
        </>
      )}
      {target !== undefined && (
        <span className={cn("absolute inset-y-0 border-foreground/50 text-foreground", before ? "border-r pr-1" : "border-l pl-1")} style={before ? { right: edge - line - 1 } : { left: line }}>
          {aim}
        </span>
      )}
    </>
  );
});

/** A faint line down the lanes at each of the ruler's numbers. */
export const GridLines = memo(function GridLines({ marks, perSecond }: Props) {
  return marks.map((mark) => mark.major && mark.at > 0 && <span key={mark.at} aria-hidden className="tl-grid pointer-events-none absolute inset-y-0 w-px" style={{ left: placeOf(mark.at, perSecond) }} />);
});
