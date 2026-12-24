"use client";

import { type CSSProperties, type RefObject, useEffect, useRef } from "react";
import { type CubeWidget, createCubeWidget } from "./cube-widget.ts";
import type { PreviewHandle } from "./model-preview.tsx";
import { VIEWS } from "./views.ts";

/** How big the view cube's box is, in CSS pixels. */
const CUBE_SIZE = 168;

/** Hidden from sight, kept for screen readers and the keyboard. */
const unseen: CSSProperties = { position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" };

const FACE_BUTTONS = [
  ["Front", VIEWS.front],
  ["Back", VIEWS.back],
  ["Left", VIEWS.left],
  ["Right", VIEWS.right],
  ["Top", VIEWS.top],
  ["Bottom", VIEWS.bottom],
] as const;

/**
 * The view cube of the preview behind `view`: it turns with the camera, and a click on a face, an
 * edge or a corner looks at the model from there. `dark` follows how dark the stage is drawn, and
 * `glass` lets you see through it. For the keyboard and screen readers, each face is also a button
 * no one sees.
 */
export function ViewCube({ view, dark, glass = true, className }: { view: RefObject<PreviewHandle | null>; dark: boolean; glass?: boolean; className?: string }) {
  const drawing = useRef<HTMLDivElement>(null);
  const widget = useRef<CubeWidget>(null);
  const atStart = useRef({ dark, glass });

  useEffect(() => {
    const stage = view.current;
    let made: CubeWidget;
    // A browser that can't draw 3D shows no cube; the keys and the buttons still work.
    try {
      made = createCubeWidget(drawing.current!, (side) => view.current?.viewFrom(side), atStart.current.dark, atStart.current.glass);
    } catch {
      return;
    }
    widget.current = made;
    stage?.watchView((axes) => made.turn(axes));
    return () => {
      stage?.watchView();
      made.dispose();
      widget.current = null;
    };
  }, [view]);

  useEffect(() => widget.current?.setLook(dark, glass), [dark, glass]);

  return (
    <div role="group" aria-label="View cube" className={className} style={{ width: CUBE_SIZE, height: CUBE_SIZE, position: "relative" }}>
      <div ref={drawing} style={{ width: "100%", height: "100%" }} />
      {FACE_BUTTONS.map(([label, side]) => (
        <button key={label} type="button" style={unseen} onClick={() => view.current?.viewFrom(side)}>
          {label} view
        </button>
      ))}
    </div>
  );
}
