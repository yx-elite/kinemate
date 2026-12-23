import type { DrawnBox, PlayedMotion, Side, Timing, Up } from "@kinemate/schema";
import type { PreviewHandle } from "@kinemate/viewer";
import { type RefObject, useMemo } from "react";
import { type TourSet, tourSet } from "./tour-set";

/**
 * What a tour of the machine in `view` is filmed from, worked out once for each cycle and never on each
 * render: a page renders on every frame while the cycle plays, and a long line takes a while.
 */
export function useTourSet(view: RefObject<PreviewHandle | null>, motion: PlayedMotion | null, { up, front }: { up: Up; front: Side }, timing: Timing, boxes?: ReadonlyMap<string, DrawnBox>): TourSet {
  return useMemo(() => tourSet({ view, motion, placement: { up, front }, timing, boxes }), [view, motion, up, front, timing, boxes]);
}
