"use client";

import { type Ref, useEffect, useEffectEvent, useImperativeHandle, useRef } from "react";
import type { CompareCover } from "./compare-stage.ts";
import type { MakeMoves, MakeShownPart } from "./make-parts.ts";
import type { MakeBuild, MakeSheet } from "./make-build.ts";
import { createMakeStage, type MakeNumber, type MakeReach, type MakeStage } from "./make-stage.ts";
import type { PreviewState } from "./model-preview.tsx";
import type { ViewSide } from "./views.ts";

/** What a page can ask of the view: see the same names on `MakeStage`. */
export type MakeHandle = {
  /** Stands each copy where `moves` has it: its move after its own place. One that isn't in it is at rest. For each picture while a cycle plays. */
  pose(moves: MakeMoves): void;
  /** Folds the `sheet` as far as `fold`, from 0 to `FOLDS.done`, and shows the moment `seconds` of the `build`. For each picture while it plays. */
  filmAt(fold: number, seconds: number): void;
  /** Has the `sheet` stand there on the page now, its 0 at `x` and `y`, and a mm as big as `scale`, in pixels. For each picture while it moves. */
  paperAt(x: number, y: number, scale: number): void;
  fitView(): void;
  resetView(): void;
  viewFrom(side: ViewSide): void;
  watchView(listener?: (axes: number[]) => void): void;
  /** Tells where the middle of a part is in the picture, in pixels, each time it is drawn. */
  watchSpot(part: string | null, tell?: (x: number, y: number) => void): void;
};

/**
 * A machine that is being made, in 3D: each part is a simple block until its real shape is there. Hand it new
 * `parts` as often as you like, with the same object for a part that didn't change: only what changed is made again,
 * and the camera stays. `chosen` is a part's id, `marked` the ids of copies with a fault, and `reach` the box, in mm,
 * the parts may go in while they move, so the picture has room for it.
 * `sheet` is the machine's drawing as the page shows it over this view, on the same floor grid seen from straight above, and `filmAt` folds
 * it into the machine. `build` is how the parts come in. With none, all of them stand at their places.
 * The element carries `data-state`.
 */
export function MakePreview(props: {
  parts: readonly MakeShownPart[];
  dark: boolean;
  covered: CompareCover;
  chosen: string | null;
  marked: readonly string[];
  numbers: readonly MakeNumber[] | null;
  reach?: MakeReach;
  sheet?: MakeSheet | null;
  build?: MakeBuild | null;
  grid: boolean;
  label: string;
  onPick: (part: string | null) => void;
  onState: (state: PreviewState) => void;
  ref?: Ref<MakeHandle>;
  className?: string;
}) {
  const { parts, dark, covered, chosen, numbers, sheet = null, build = null, grid, label, ref, className } = props;
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<MakeStage>(null);
  const atStart = useRef(dark);
  /** The last parts couldn't be drawn. */
  const broken = useRef(false);
  const picked = useEffectEvent((part: string | null) => props.onPick(part));
  const told = useEffectEvent((state: PreviewState) => {
    if (box.current) box.current.dataset.state = state;
    props.onState(state);
  });

  useEffect(() => {
    let now = true;
    const tell = (state: PreviewState) => now && told(state);
    try {
      const made = (stage.current = createMakeStage(box.current!, atStart.current));
      made.onPick(picked);
      made.warm().then(
        () => tell("ready"),
        () => tell("failed"),
      );
    } catch {
      // A browser that can't draw 3D makes no stage. The page around it stays, with its lists.
      tell("failed");
    }
    return () => {
      now = false;
      stage.current?.dispose();
      stage.current = null;
    };
  }, []);

  useEffect(() => stage.current?.setDark(dark), [dark]);
  useEffect(() => stage.current?.setGrid(grid), [grid]);
  const { left, right, top, bottom } = covered;
  useEffect(() => stage.current?.setCovered({ left, right, top, bottom }), [left, right, top, bottom]);
  // These lists may be new ones with the same in them each time the page draws itself.
  const marked = props.marked.join("\n");
  useEffect(() => stage.current?.setMarked(marked.split("\n")), [marked]);
  const reach = props.reach ? [...props.reach.from, ...props.reach.to].join() : "";
  useEffect(() => {
    const [x, y, z, a, b, c] = reach.split(",").map(Number) as [number, number, number, number, number, number];
    try {
      stage.current?.setParts(parts, reach ? { from: [x, y, z], to: [a, b, c] } : null);
      if (broken.current) told("ready");
      broken.current = false;
    } catch {
      // A part that can't be drawn, such as one with a broken shape. The next parts may be fine.
      broken.current = true;
      told("failed");
    }
  }, [parts, reach]);
  useEffect(() => stage.current?.setSheet(sheet), [sheet]);
  useEffect(() => stage.current?.setBuild(build), [build]);
  useEffect(() => stage.current?.choose(chosen), [chosen]);
  useEffect(() => stage.current?.setNumbers(numbers ?? []), [numbers]);

  useImperativeHandle(ref, () => ({
    pose: (moves) => stage.current?.pose(moves),
    filmAt: (fold, seconds) => stage.current?.filmAt(fold, seconds),
    paperAt: (x, y, scale) => stage.current?.paperAt(x, y, scale),
    fitView: () => stage.current?.fitView(),
    resetView: () => stage.current?.resetView(),
    viewFrom: (side) => stage.current?.viewFrom(side),
    watchView: (listener) => stage.current?.watchView(listener),
    watchSpot: (part, tell) => stage.current?.watchSpot(part, tell),
  }));

  return <div ref={box} role="img" aria-label={label} data-state="loading" className={className} />;
}
