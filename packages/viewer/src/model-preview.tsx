"use client";

import { type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { type Cost, createStage, type Stage, type Up } from "./stage.ts";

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
 */
export function ModelPreview({
  src,
  label,
  dark,
  up,
  turning = false,
  covered = 0,
  onState,
  onCost,
  className,
  ref,
}: {
  src: string;
  label: string;
  dark: boolean;
  /** Which axis of the model's own drawing is up. The view stands it upright: Z is up in every workspace. */
  up: Up;
  turning?: boolean;
  covered?: number;
  onState?: (state: PreviewState) => void;
  /** Gets what the view costs to draw, twice a second, while given. For a frame-rate counter. */
  onCost?: (cost: Cost) => void;
  className?: string;
  ref?: Ref<PreviewHandle>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage>(null);
  const [shown, setShown] = useState<{ src: string; state: PreviewState; drawings?: number }>({ src, state: "loading" });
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
  useEffect(() => {
    stage.current?.watchCost(onCost);
    return () => stage.current?.watchCost();
  }, [onCost]);
  useEffect(() => setTurns(stage.current?.setTurning(turning) ?? false), [turning]);
  useEffect(() => stage.current?.setCovered(covered), [covered]);

  useEffect(() => {
    let live = true;
    (stage.current?.load(src) ?? Promise.reject(new Error("This browser can't draw 3D."))).then(
      ({ drawings }) => live && setShown({ src, state: "ready", drawings }),
      () => live && setShown({ src, state: "failed" }),
    );
    return () => {
      live = false;
    };
  }, [src]);

  useEffect(() => onState?.(state), [state, onState]);

  return <div ref={box} role="img" aria-label={label} data-state={state} data-drawings={state === "ready" ? shown.drawings : undefined} data-turning={turns} data-up={up} className={className} />;
}
