"use client";

import { useEffect, useRef, useState } from "react";
import { createStage, type Stage } from "./stage.ts";

/** How far the preview is: opening the file, showing it, or the file couldn't be opened. */
export type PreviewState = "loading" | "ready" | "failed";

/**
 * A plain 3D preview of a packed model.glb: it fills its box, frames the whole model, and you can
 * turn it and zoom. No selection and no settings. The box behind it shows through, so put it on
 * the page's stage. `dark` follows the page's theme. The element carries `data-state` and, once
 * ready, `data-drawings`: how many draw calls the model takes. `covered` is how many pixels on the
 * left a floating card hides: the model is framed in the rest, until you turn or zoom it.
 */
export function ModelPreview({
  src,
  label,
  dark,
  covered = 0,
  onState,
  className,
}: {
  src: string;
  label: string;
  dark: boolean;
  covered?: number;
  onState?: (state: PreviewState) => void;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage>(null);
  const [shown, setShown] = useState<{ src: string; state: PreviewState; drawings?: number }>({ src, state: "loading" });
  const state = shown.src === src ? shown.state : "loading";
  const darkAtStart = useRef(dark);

  useEffect(() => {
    const made = createStage(box.current!, darkAtStart.current);
    stage.current = made;
    return () => {
      made.dispose();
      stage.current = null;
    };
  }, []);

  useEffect(() => stage.current?.setDark(dark), [dark]);
  useEffect(() => stage.current?.setCovered(covered), [covered]);

  useEffect(() => {
    let live = true;
    stage.current?.load(src).then(
      ({ drawings }) => live && setShown({ src, state: "ready", drawings }),
      () => live && setShown({ src, state: "failed" }),
    );
    return () => {
      live = false;
    };
  }, [src]);

  useEffect(() => onState?.(state), [state, onState]);

  return <div ref={box} role="img" aria-label={label} data-state={state} data-drawings={state === "ready" ? shown.drawings : undefined} className={className} />;
}
