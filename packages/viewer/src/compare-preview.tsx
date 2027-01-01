"use client";

import type { Materials, PartChanges, Placement } from "@kinemate/schema";
import type { Move } from "@kinemate/schema/moves";
import { type Ref, useEffect, useEffectEvent, useImperativeHandle, useRef } from "react";
import type { CompareMeasure } from "./compare-measure.ts";
import type { CompareKind, ComparePlace, CompareSide } from "./compare-parts.ts";
import { type CompareCover, type CompareFiles, type CompareMode, type ComparePin, type CompareStage, type CompareTag, createCompareStage } from "./compare-stage.ts";
import type { PreviewState } from "./model-preview.tsx";

/** What a page can ask of the two revisions it shows: see the same names on `CompareStage`. */
export type CompareHandle = Pick<CompareStage, "resetView" | "fitView" | "viewFrom" | "watchView" | "setLine" | "watchLine" | "free">;

/** The two revisions to show, what became of each part, where the whole machine went in its newer file, and the materials chosen for the parts of each (`looks`): glass is see-through. */
export type Compared = { files: Record<CompareSide, CompareFiles>; parts: PartChanges; went: Move; placement: Pick<Placement, "up" | "front">; looks: Record<CompareSide, Materials> };

/**
 * Two revisions of one machine in one 3D view. `compared` must be the same value until something else is to
 * show. `chosen` is the change you look at: the camera glides to it, and the other changes step back. `measure` is
 * what a dimension on the machine says of it. `only` leaves its colour to one kind of change, and `hidesSame` hides
 * all that didn't change.
 * The element carries `data-state` and, once ready, `data-detail`: "far" for the light models, then "full".
 */
export function ComparePreview({
  compared,
  mode,
  together,
  dark,
  covered,
  pins,
  tags,
  measure,
  chosen,
  only,
  hidesSame,
  grid,
  label,
  onPick,
  onSquare,
  onState,
  ref,
  className,
}: {
  compared: Compared;
  mode: CompareMode;
  together: boolean;
  dark: boolean;
  covered: CompareCover;
  pins: readonly ComparePin[];
  tags: readonly CompareTag[];
  measure: CompareMeasure | null;
  chosen: ComparePlace | null;
  only: CompareKind | null;
  hidesSame: boolean;
  grid: boolean;
  label: string;
  onPick: (part: { side: CompareSide; path: string } | null) => void;
  onSquare: (metres: number) => void;
  onState: (state: PreviewState) => void;
  ref?: Ref<CompareHandle>;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<CompareStage>(null);
  const darkAtStart = useRef(dark);
  const picked = useEffectEvent(onPick);
  const squared = useEffectEvent(onSquare);
  const told = useEffectEvent((state: PreviewState, detail?: string) => {
    const element = box.current;
    if (element) element.dataset.state = state;
    if (element && detail) element.dataset.detail = detail;
    onState(state);
  });

  useEffect(() => {
    // A browser that can't draw 3D makes no stage. The page around it stays, with its lists.
    let made: CompareStage;
    try {
      made = createCompareStage(box.current!, darkAtStart.current);
    } catch {
      return told("failed");
    }
    stage.current = made;
    made.onPick((part) => picked(part));
    made.watchSquare((metres) => squared(metres));
    return () => {
      made.dispose();
      stage.current = null;
    };
  }, []);

  const { left, right, top, bottom } = covered;
  useEffect(() => stage.current?.setCovered({ left, right, top, bottom }), [left, right, top, bottom]);
  useEffect(() => {
    let now = true;
    const { files, parts, went, placement, looks } = compared;
    stage.current?.show(files, parts, went, placement, looks, (detail) => now && told("ready", detail)).catch(() => now && told("failed"));
    return () => {
      now = false;
    };
  }, [compared]);
  useEffect(() => stage.current?.setDark(dark), [dark]);
  useEffect(() => stage.current?.setMode(mode), [mode]);
  useEffect(() => stage.current?.setTogether(together), [together]);
  useEffect(() => stage.current?.setMarks(pins, tags, measure), [pins, tags, measure]);
  useEffect(() => stage.current?.setOnly(only), [only]);
  useEffect(() => stage.current?.setHidesSame(hidesSame), [hidesSame]);
  useEffect(() => stage.current?.setGrid(grid), [grid]);
  useEffect(() => stage.current?.choose(chosen), [chosen]);

  useImperativeHandle(ref, () => ({
    resetView: () => stage.current?.resetView(),
    fitView: () => stage.current?.fitView(),
    viewFrom: (side) => stage.current?.viewFrom(side),
    watchView: (listener) => stage.current?.watchView(listener),
    setLine: (share) => stage.current?.setLine(share),
    watchLine: (listener) => stage.current?.watchLine(listener),
    free: () => stage.current?.free() ?? { left: 0, right: 0 },
  }));

  return <div ref={box} role="img" aria-label={label} data-state="loading" className={className} />;
}
