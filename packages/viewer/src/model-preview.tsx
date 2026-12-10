"use client";

import { type Light, litBy, type Quality } from "@kinemate/schema";
import { type Ref, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { type Cost, createStage, type Drawn, MOST_WITHOUT_CHIP, type Stage, type Up } from "./stage.ts";

/** How far the preview is: opening the file, showing it, or the file couldn't be opened. */
export type PreviewState = "loading" | "ready" | "failed";

/** What a page can ask of the preview it shows. */
export type PreviewHandle = { resetView: () => void };

/**
 * A plain 3D preview of a packed model.glb: it fills its box, frames the whole model, and you can
 * turn it, move it and zoom. No selection and no settings. The box behind it shows through, so put
 * it on the page's stage. `dark` follows the page's theme. The element carries `data-state` and,
 * once ready, `data-drawings`: how many draw calls the model takes. `covered` is how many pixels of
 * the box's left side lie under a floating card: the model is framed in the free part beside it.
 * Other things that open over the box cover the model and never move it. While `turning`, the
 * model turns slowly by itself, for a preview nobody is handling, and `data-turning` says so. It
 * stays still for a person who asked for less motion, and on a computer without a graphics chip.
 * In a browser that can't draw 3D at all, the state is "failed".
 *
 * With `far`, the simpler copy of the same machine, the preview is ready as soon as that one shows.
 * The full model then takes its place with the camera where it is, and `data-detail` goes from
 * "far" to "full". On a computer without a graphics chip a model of more than `triangles` stays on
 * the far copy: drawing the full one there would freeze the page.
 *
 * `light` is the light someone chose for the machine; what it leaves out is Kinemate's own.
 * `quality` is how fine it is drawn, chosen the same way. `onDrawn` hears the level the picture is
 * drawn at, whether the view lowered it by itself because the picture was slow, and whether it is
 * the plain picture.
 *
 * `selected` is the path of the part, or sub-assembly, that carries the selection mark, also in
 * `data-selected`. With
 * `onPick`, a click on the model says which part is under the pointer, or null beside the machine.
 *
 * With `backdrop`, the scene that lights the machine shows behind it too, out of focus, in place of
 * the box behind the canvas. Not in the plain picture, which has no scene.
 *
 * With `grid`, the model stands on a floor grid at real distances from the workspace's origin, and
 * `onSquare` hears how wide its smallest squares are, in metres, as you zoom.
 */
export function ModelPreview({
  src,
  far,
  triangles = 0,
  label,
  dark,
  up,
  light,
  quality,
  onDrawn,
  turning = false,
  covered = 0,
  coveredRight = 0,
  grid = false,
  backdrop = false,
  selected = null,
  onPick,
  onSquare,
  onState,
  onCost,
  className,
  ref,
}: {
  src: string;
  /** A simpler copy of the same machine, shown first. */
  far?: string;
  /** How many triangles the model at `src` has. */
  triangles?: number;
  label: string;
  dark: boolean;
  /** Which axis of the model's own drawing is up. The view stands it upright: Z is up in every workspace. */
  up: Up;
  light?: Light;
  quality?: Quality;
  onDrawn?: (drawn: Drawn) => void;
  turning?: boolean;
  covered?: number;
  /** The same for the box's right side. */
  coveredRight?: number;
  grid?: boolean;
  backdrop?: boolean;
  selected?: string | null;
  onPick?: (path: string | null) => void;
  onSquare?: (metres: number | null) => void;
  onState?: (state: PreviewState) => void;
  /** Gets what the view costs to draw, twice a second, while given. For a frame-rate counter. */
  onCost?: (cost: Cost) => void;
  className?: string;
  ref?: Ref<PreviewHandle>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage>(null);
  const [shown, setShown] = useState<{ src: string; state: PreviewState; drawings?: number; detail?: "far" | "full" }>({ src, state: "loading" });
  const state = shown.src === src ? shown.state : "loading";
  const darkAtStart = useRef(dark);
  const [turns, setTurns] = useState(false);

  useEffect(() => {
    // A browser that can't draw 3D makes no stage. The preview then says it failed, and the page around it stays.
    let made: Stage;
    try {
      made = createStage(box.current!, darkAtStart.current);
    } catch {
      return;
    }
    stage.current = made;
    return () => {
      made.dispose();
      stage.current = null;
    };
  }, []);

  useImperativeHandle(ref, () => ({ resetView: () => stage.current?.resetView() }));
  useEffect(() => stage.current?.setDark(dark), [dark]);
  useEffect(() => stage.current?.setUp(up), [up]);
  const lit = useMemo(() => litBy(light), [light]);
  useEffect(() => stage.current?.setLight(lit), [lit]);
  useEffect(() => stage.current?.setQuality(quality ?? {}), [quality]);
  useEffect(() => {
    stage.current?.watchLevel(onDrawn);
    return () => stage.current?.watchLevel();
  }, [onDrawn]);
  useEffect(() => {
    stage.current?.watchCost(onCost);
    return () => stage.current?.watchCost();
  }, [onCost]);
  useEffect(() => setTurns(stage.current?.setTurning(turning) ?? false), [turning]);
  useEffect(() => stage.current?.setCovered(covered, coveredRight), [covered, coveredRight]);
  useEffect(() => stage.current?.setGrid(grid), [grid]);
  useEffect(() => stage.current?.setBackdrop(backdrop), [backdrop]);
  useEffect(() => stage.current?.setSelected(selected), [selected]);
  useEffect(() => {
    stage.current?.watchPick(onPick);
    return () => stage.current?.watchPick();
  }, [onPick]);
  useEffect(() => {
    stage.current?.watchSquare(onSquare);
    return () => stage.current?.watchSquare();
  }, [onSquare]);

  useEffect(() => {
    let live = true;
    const made = stage.current;
    const show = (detail: "far" | "full") => (model: { drawings: number }) => {
      if (live) setShown({ src, state: "ready", detail, ...model });
      return true;
    };
    (async () => {
      if (!made) throw new Error("This browser can't draw 3D.");
      // A far copy that can't be opened is no reason to stop: the full model may still open.
      const first = far !== undefined && (await made.load(far).then(show("far"), () => false));
      // A newer model took this one's place meanwhile: its own load must not be pushed aside.
      if (!live) return;
      if (first && made.plain && triangles > MOST_WITHOUT_CHIP) return;
      // And a full model that can't be opened leaves the far copy on the stage.
      await made.load(src, first).then(show("full"), (error) => {
        if (!first) throw error;
      });
    })().catch(() => live && setShown({ src, state: "failed" }));
    return () => {
      live = false;
    };
  }, [src, far, triangles]);

  useEffect(() => onState?.(state), [state, onState]);

  return <div ref={box} role="img" aria-label={label} data-state={state} data-drawings={state === "ready" ? shown.drawings : undefined} data-detail={state === "ready" ? shown.detail : undefined} data-turning={turns} data-up={up} data-selected={selected ?? undefined} className={className} />;
}
