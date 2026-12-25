import { useMemo } from "react";
import { type FilmedFrom, type TourHides, type TourSet, tourSet } from "./tour-set";

/**
 * What a tour of the machine in `view` is filmed from, worked out once for each cycle and never on each
 * render: a page renders on every frame while the cycle plays, and a long line takes a while. `settle` stays the
 * same as the tour hides another part, so a tour made from the motion isn't looked along again for it.
 */
export function useTourSet(view: FilmedFrom["view"], motion: FilmedFrom["motion"], { up, front }: FilmedFrom["placement"], timing: FilmedFrom["timing"], { hides, fasteners }: TourHides, boxes: FilmedFrom["boxes"]): TourSet {
  const { settle } = useMemo(() => tourSet({ view, motion, placement: { up, front }, timing, boxes, hidden: { fasteners } }), [view, motion, up, front, timing, boxes, fasteners]);
  return useMemo(() => ({ ...tourSet({ view, motion, placement: { up, front }, timing, boxes, hidden: { hides, fasteners } }), settle }), [view, motion, up, front, timing, boxes, hides, fasteners, settle]);
}
