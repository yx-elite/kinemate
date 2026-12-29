"use client";

import { type MotionStep, type StepTime, waitsFor } from "@kinemate/schema";
import { type CSSProperties, memo } from "react";
import { FOLDED_BAR, barOf, placeOf, type Scale, type Sizes } from "./lane";
import { type LinkShape, linkShape } from "./link-shape";
import { type PointedStore, usePointed } from "./pointed";
import type { Hue } from "./rows";
import type { Phase } from "./use-player";

/** How fast the small light goes along a line, in pixels a second, and the least and most time it takes. */
const LIGHT = { speed: 105, least: 1.5, most: 2.8 };
/** At most this many lines light up for steps that start at the same time. */
const MOST_LIVE = 16;

/** What a line needs to know of its two steps: when they are, and on which line of the chart each stands. */
export type LinkMap = {
  steps: ReadonlyMap<string, MotionStep>;
  times: ReadonlyMap<string, StepTime>;
  /** Each step's line: its middle from the top of the chart, its row's colour, and whether it stands on a folded heading. */
  places: ReadonlyMap<string, { y: number; hue: Hue; folded: boolean }>;
  /** The steps that wait for each step. */
  after: ReadonlyMap<string, readonly string[]>;
  scale: Scale;
  sizes: Sizes;
};

/** Vertical pixel slice currently visible (plus buffer), for culling offscreen links while keeping spanning lines. */
export type ViewY = { top: number; bottom: number };

/** The line that starts step `id`, or null for one on the same row, off the chart, or out of what is drawn. */
export function linkTo(map: LinkMap, id: string, viewY?: ViewY): (LinkShape & { hue: Hue }) | null {
  const step = map.steps.get(id);
  const before = step && waitsFor(step.start);
  const [from, to] = [before === undefined ? undefined : map.places.get(before), map.places.get(id)];
  const [first, second] = [before === undefined ? undefined : map.times.get(before), map.times.get(id)];
  if (!step || !from || !to || !first || !second || Math.abs(from.y - to.y) < 1) return null;
  if (viewY && (Math.max(from.y, to.y) < viewY.top || Math.min(from.y, to.y) > viewY.bottom)) return null;
  const { perSecond, from: left, to: right } = map.scale;
  const xOf = (seconds: number) => placeOf(seconds, perSecond);
  if (xOf(Math.max(first.end, second.end)) < left || xOf(Math.min(first.start, second.start)) > right) return null;
  const half = (from.folded ? FOLDED_BAR : barOf(map.sizes).height) / 2;
  return { ...linkShape({ a0: xOf(first.start), a1: xOf(first.end) - 1, b0: xOf(second.start), ya: from.y, yb: to.y, half, together: "with" in step.start }), hue: to.hue };
}

type Kind = "chosen" | "pointed" | "chain" | "all" | "live";

/** One line, and with `lit` the small light that runs along it to the step it starts, a short bright part and a longer faint tail. */
function Link({ map, id, kind, lit, viewY }: { map: LinkMap; id: string; kind: Kind; lit: boolean; viewY?: ViewY }) {
  const link = linkTo(map, id, viewY);
  if (!link) return null;
  const takes = Math.max(LIGHT.least, Math.min(LIGHT.most, link.long / LIGHT.speed));
  const light = (tail: number, shows: number) => <path d={link.d} className="tl-light" style={{ "--tail": `${tail}px`, "--shows": shows, "--takes": `${takes.toFixed(2)}s` } as CSSProperties} />;
  return (
    <g data-hue={link.hue} data-kind={kind} className="tl-link" style={{ "--long": `${Math.ceil(link.long) + 1}px` } as CSSProperties}>
      <path data-line="" d={link.d} data-waits={link.waits || undefined} />
      <path data-head="" d={link.head} />
      {kind !== "all" && <circle cx={link.x} cy={link.y} r={2.5} />}
      {lit && light(26, 0.35)}
      {lit && light(12, 1)}
    </g>
  );
}

/** The steps whose lines touch step `id`: itself, for the line that starts it, and those that wait for it. */
const around = (map: LinkMap, id: string) => [id, ...(map.after.get(id) ?? [])];

/**
 * The lines from a step to the ones that wait for it: those of the step you chose, all along the
 * critical path when it is on (`chain`), and every line with `all`.
 */
export const Links = memo(function Links({ map, selected, chain, all, viewY }: { map: LinkMap; selected: string | null; chain?: ReadonlySet<string>; all: boolean; viewY?: ViewY }) {
  const chosen = new Set(selected === null ? [] : around(map, selected));
  const onChain = [...(chain ?? [])].filter((id) => !chosen.has(id));
  const others = all ? [...map.places.keys()].filter((id) => !chosen.has(id) && !chain?.has(id)) : [];
  return (
    <>
      {others.map((id) => (
        <Link key={id} map={map} id={id} kind="all" lit={false} viewY={viewY} />
      ))}
      {onChain.map((id) => (
        <Link key={id} map={map} id={id} kind="chain" lit={false} viewY={viewY} />
      ))}
      {/* A step you just chose: the light goes along its lines twice, also while nothing plays. Never culled on scroll so the light doesn't replay. */}
      <g key={selected} data-fresh="">
        {[...chosen].map((id) => (
          <Link key={id} map={map} id={id} kind="chosen" lit />
        ))}
      </g>
    </>
  );
});

/** The lines of the step under the pointer. */
export function PointedLinks({ map, store, selected }: { map: LinkMap; store: PointedStore; selected: string | null }) {
  const step = usePointed(store)?.step;
  if (step === undefined || step === selected) return null;
  const shown = new Set(selected === null ? [] : around(map, selected));
  return around(map, step).map((id) => !shown.has(id) && <Link key={id} map={map} id={id} kind="pointed" lit={false} />);
}

/** While the cycle plays: the line that started each step that runs now, with its light. */
export function LiveLinks({ map, phase, selected }: { map: LinkMap; phase: Phase; selected: string | null }) {
  const shown = new Set(selected === null ? [] : around(map, selected));
  return [...phase.running]
    .filter((id) => !shown.has(id))
    .slice(0, MOST_LIVE)
    .map((id) => <Link key={id} map={map} id={id} kind="live" lit />);
}
