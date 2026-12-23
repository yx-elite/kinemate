"use client";

import type { DrawnCamera, PreviewHandle } from "@kinemate/viewer";
import { cn } from "cn";
import { Maximize2, Video } from "lucide-react";
import { motion } from "motion/react";
import { type RefObject, useEffect, useEffectEvent, useRef } from "react";
import { createPortal } from "react-dom";
import { Tool } from "@/components/model/stage-tools";
import { Button } from "@/components/ui/button";
import type { CameraNow, ChosenCamera } from "./camera-stage";
import { BADGE, LABEL_HEIGHT, type LabelSide, labelSpots } from "./label-spots";

/** The cameras drawn on the machine, the least important first: the one drawn last lies on top. */
const CAMERAS = [
  { id: "start", label: "Start" },
  { id: "end", label: "End" },
  { id: "now", label: "Camera now" },
] as const;
type CameraId = (typeof CAMERAS)[number]["id"];

/** Comes and goes with a short fade. */
const FADES = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.2 } };

/** Two cameras closer than this on screen, in pixels, are drawn as one: the more important. */
const TOO_CLOSE = 44;
/** A line goes no farther past the box than this, in pixels: a point right beside your eye falls miles away. */
const FAR = 8000;

type Point = { x: number; y: number };
const written = ({ x, y }: Point) => `${x.toFixed(1)} ${y.toFixed(1)}`;
const middleX = (points: readonly Point[]) => points.reduce((sum, { x }) => sum + x, 0) / points.length;
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Sets what differs, so a view that stands still costs the page nothing. */
function put(element: Element, name: string, value: string) {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}

/** The line through `points`, broken where one can't be drawn. */
function lineThrough(points: readonly (Point | null)[]): string {
  let on = false;
  return points
    .flatMap((point) => {
      if (!point || Math.abs(point.x) > FAR || Math.abs(point.y) > FAR) {
        on = false;
        return [];
      }
      const pen = on ? "L" : "M";
      on = true;
      return [`${pen}${written(point)}`];
    })
    .join("");
}

/**
 * The tour's camera in Free view, drawn on the machine as the view turns: the way the chosen shot's camera
 * goes, a small camera with the frame of what it sees where it starts, where it ends and where it is now,
 * and a dotted line to what it looks at. In `picturePlace` stands a small picture of what it sees: a click on
 * it goes back to Camera view. Everything is drawn in step with the 3D view, and only what moved.
 */
export function CameraOnMachine({ view, now, chosen, gap, picturePlace, onBack }: { view: RefObject<PreviewHandle | null>; now: () => CameraNow | null; chosen: ChosenCamera | null; gap: boolean; picturePlace: HTMLElement | null; onBack: () => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const labels = useRef<Partial<Record<CameraId, HTMLSpanElement | null>>>({});
  const sides = useRef<Partial<Record<CameraId, LabelSide>>>({});
  const picture = useRef<HTMLCanvasElement>(null);
  const dim = useRef<HTMLDivElement>(null);

  const draw = useEffectEvent(() => {
    const [stage, root] = [view.current, svg.current];
    if (!stage || !root) return;
    const at = now();
    stage.monitor(picture.current, at?.pose);
    if (dim.current) put(dim.current, "style", `opacity: ${at?.dark ?? 0}`);

    const shown = new Map<CameraId, DrawnCamera>();
    const show = (id: CameraId, camera: DrawnCamera | null) => {
      if (camera && [...shown.values()].every((other) => apart(other.at, camera.at) >= TOO_CLOSE)) shown.set(id, camera);
    };
    show("now", at && stage.cameraOnScreen(at.pose));
    if (chosen) for (const id of ["start", "end"] as const) show(id, stage.cameraOnScreen(chosen[id]));

    // The part of the way right at your eye would sweep across the whole view: it is left out.
    const way = chosen ? lineThrough(chosen.path.map((pose) => stage.cameraOnScreen(pose)?.at ?? null)) : "";
    for (const line of root.querySelectorAll("[data-way]")) put(line, "d", way);
    const live = shown.get("now");
    for (const line of root.querySelectorAll("[data-aim]")) {
      put(line, "d", live ? lineThrough([live.at, live.target]) : "");
      put(line, "opacity", String(live?.clear ?? 0));
    }
    const spots = labelSpots([...shown].map(([id, camera]) => ({ at: camera.at, looks: middleX(camera.corners) < camera.at.x ? "left" : "right", width: labels.current[id]?.offsetWidth ?? 0, was: sides.current[id] })));
    const ids = [...shown.keys()];
    for (const { id } of CAMERAS) {
      const [group, label, camera, spot] = [root.querySelector(`[data-camera="${id}"]`), labels.current[id], shown.get(id), spots[ids.indexOf(id)]];
      if (!group || !label) continue;
      put(group, "opacity", String(camera?.clear ?? 0));
      put(label, "style", spot && camera ? `transform: translate(${spot.left}px, ${spot.top}px); opacity: ${camera.clear}` : "opacity: 0");
      sides.current[id] = spot?.side;
      if (!camera) continue;
      const rays = camera.corners.map((corner) => `M${written(camera.at)}L${written(corner)}`).join("");
      const face = `M${camera.corners.map(written).join("L")}Z`;
      for (const line of group.querySelectorAll("[data-rays]")) put(line, "d", rays);
      for (const line of group.querySelectorAll("[data-face]")) put(line, "d", face);
      put(group.querySelector("[data-badge]")!, "transform", `translate(${written(camera.at)})`);
    }
  });
  useEffect(() => {
    const stage = view.current;
    const stop = stage?.eachFrame(() => draw());
    return () => {
      stop?.();
      stage?.monitor(null);
    };
  }, [view]);

  return (
    <motion.div {...FADES} className="absolute inset-0">
      {/* Dark lines with a light edge, whatever the theme: they read on floor, steel and cartons alike. */}
      <svg ref={svg} aria-hidden className="absolute inset-0 size-full fill-none" strokeLinecap="round" strokeLinejoin="round">
        <path data-aim className="stroke-paper/85" strokeWidth={4.25} strokeDasharray="2 5" />
        <path data-aim className="stroke-carbon" strokeWidth={1.25} strokeDasharray="2 5" />
        <path data-way className="stroke-paper/85" strokeWidth={5.5} />
        <path data-way className="stroke-carbon" strokeWidth={2.5} />
        {CAMERAS.map(({ id }) => (
          <g key={id} data-camera={id} opacity={0}>
            <path data-rays className="stroke-paper/85" strokeWidth={4.25} />
            <path data-rays className="stroke-carbon" strokeWidth={1.25} />
            <path data-face className="fill-paper/30 stroke-paper" strokeWidth={4.5} />
            <path data-face className="stroke-carbon" strokeWidth={1.5} />
            <g data-badge>
              <rect x={-BADGE / 2} y={-BADGE / 2} width={BADGE} height={BADGE} rx={6} strokeWidth={1.5} className={id === "now" ? "fill-carbon stroke-paper" : "fill-paper stroke-carbon"} />
              <Video x={-7} y={-7} size={14} className={id === "now" ? "text-lime" : "text-carbon"} />
            </g>
          </g>
        ))}
      </svg>
      {CAMERAS.map(({ id, label }) => (
        <span
          key={id}
          ref={(element) => {
            labels.current[id] = element;
          }}
          style={{ opacity: 0 }}
          className="absolute top-0 left-0 flex"
        >
          <span style={{ height: LABEL_HEIGHT }} className="tag bg-paper/85 px-2 text-xs text-carbon">
            {label}
          </span>
        </span>
      ))}
      {picturePlace && createPortal(<SmallPicture ref={picture} dim={dim} gap={gap} onBack={onBack} />, picturePlace)}
    </motion.div>
  );
}

/** What the tour's camera sees, drawn small by the 3D view into the canvas `ref`, with `dim` over it for a fade. */
function SmallPicture({ ref, dim, gap, onBack }: { ref: RefObject<HTMLCanvasElement | null>; dim: RefObject<HTMLDivElement | null>; gap: boolean; onBack: () => void }) {
  return (
    <motion.div {...FADES} className="menu pointer-events-auto flex w-full flex-col p-1">
      <button type="button" aria-label="Look through the camera" onClick={onBack} className="focus-ring pane-cut relative block aspect-video w-full">
        <canvas ref={ref} className="stage-floor size-full" />
        <div ref={dim} aria-hidden style={{ opacity: 0 }} className="absolute inset-0 bg-carbon" />
        <span className={cn("absolute inset-0 grid place-items-center bg-carbon/75 text-xs font-medium text-paper transition-opacity duration-200", !gap && "opacity-0")}>No shot here</span>
      </button>
      <div className="flex h-8 items-center gap-[7px] pt-1 pl-1.5 text-xs font-medium">
        <Video size={14} className="text-muted-foreground" />
        Camera
        <span className="ml-auto">
          <Tool label="Camera view" render={<Button variant="quiet" size="icon-sm" onClick={onBack} />}>
            <Maximize2 size={14} />
          </Tool>
        </span>
      </div>
    </motion.div>
  );
}
