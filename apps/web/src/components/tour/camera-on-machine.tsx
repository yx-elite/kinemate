"use client";

import type { DrawnCamera, PreviewHandle } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { Maximize2, Video } from "lucide-react";
import { motion, useIsPresent } from "motion/react";
import { type RefObject, useEffect, useEffectEvent, useRef, useState } from "react";
import { Tool } from "@/components/model/stage-tools";
import { Button } from "@/components/ui/button";
import type { CameraNow, ChosenCamera } from "./camera-stage";
import { BADGE, LABEL_HEIGHT, type LabelSide, labelSpots } from "./label-spots";
import { FADES, LABEL, lineThrough, put, type ScreenPoint, written } from "./on-machine";

/** The cameras drawn on the machine, the least important first: the one drawn last lies on top. */
const CAMERAS = ["start", "end", "now"] as const;
type CameraId = (typeof CAMERAS)[number];

/** Two cameras closer than this on screen, in pixels, are drawn as one: the more important. */
const TOO_CLOSE = 44;

const middleX = (points: readonly ScreenPoint[]) => points.reduce((sum, { x }) => sum + x, 0) / points.length;
const apart = (a: ScreenPoint, b: ScreenPoint) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The tour's camera in Free view, drawn on the machine as the view turns: the way the chosen shot's camera
 * goes, a small camera with the frame of what it sees where it starts, where it ends and where it is now,
 * and a dotted line to what it looks at. A small picture shows what it sees, at the side of the `open` part
 * where it covers less of the camera's `way`: a click on it goes back to Camera view. The labels stay in the `open` part of the stage, between the cards. A walk has
 * no `chosen` way here: it is drawn on the floor, and the post under its camera says enough without a label.
 * Everything is drawn in step with the 3D view, and only what moved.
 */
export function CameraOnMachine({ view, now, chosen, way, shot, fit, walks, open, gap, picture, onBack }: { view: RefObject<PreviewHandle | null>; now: () => CameraNow | null; chosen: ChosenCamera | null; way?: ChosenCamera["path"]; shot?: string; /** Steps back until the cameras at these places show, unless you moved the view yourself. */ fit?: (poses: ChosenCamera["path"]) => boolean; walks: boolean; open: { left: number; right: number }; gap: boolean; picture: { top: number; width: number } | null; onBack: () => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const labels = useRef<Partial<Record<CameraId, HTMLSpanElement | null>>>({});
  const sides = useRef<Partial<Record<CameraId, LabelSide>>>({});
  const small = useRef<HTMLCanvasElement>(null);
  const dim = useRef<HTMLDivElement>(null);
  const [side, setSide] = useState<"left" | "right" | null>(null);

  const draw = useEffectEvent(() => {
    const [stage, root] = [view.current, svg.current];
    if (!stage || !root) return;
    const at = now();
    stage.monitor(small.current, at?.pose, at?.hiding);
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
    const spots = labelSpots([...shown].map(([id, camera]) => ({ at: camera.at, looks: middleX(camera.corners) < camera.at.x ? "left" : "right", width: labels.current[id]?.offsetWidth ?? 0, was: sides.current[id] })), open);
    const ids = [...shown.keys()];
    for (const id of CAMERAS) {
      const [group, label, camera, spot] = [root.querySelector(`[data-camera="${id}"]`), labels.current[id], shown.get(id), spots[ids.indexOf(id)]];
      if (!group || !label) continue;
      put(group, "opacity", String(camera?.clear ?? 0));
      put(label, "style", spot && camera && !walks ? `transform: translate(${spot.left}px, ${spot.top}px); opacity: ${camera.clear}` : "opacity: 0");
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

  /** The side stays while you turn the view: it is picked for each shot, once the view has come to rest. */
  const poses = () => {
    const at = now();
    return [...(at ? [at.pose] : []), ...(way ?? [])];
  };
  const showCameras = useEffectEvent(() => fit?.(poses()) ?? false);
  const pickSide = useEffectEvent(() => {
    const stage = view.current;
    if (!stage || !picture) return;
    const points = poses().flatMap((pose) => stage.cameraOnScreen(pose)?.at ?? []);
    const under = (from: number) => points.filter(({ x, y }) => x > from - BADGE && x < from + picture.width + BADGE && y < picture.top + picture.width * 0.75).length;
    setSide(under(open.left) > under(open.right - picture.width) ? "right" : "left");
  });
  const hasPicture = picture !== null;
  /** False while it fades out, back to Camera view: the tour's camera holds the view then, so it must not move it any more. */
  const present = useIsPresent();
  useEffect(() => {
    if (!present) return;
    let wait = setTimeout(() => {
      wait = setTimeout(() => pickSide(), showCameras() ? 900 : 0);
    }, 400);
    return () => clearTimeout(wait);
  }, [shot, hasPicture, present]);

  return (
    <motion.div {...FADES} className="absolute inset-0">
      {/* Dark lines with a light edge, whatever the theme: they read on floor, steel and cartons alike. */}
      <svg ref={svg} aria-hidden className="absolute inset-0 size-full fill-none" strokeLinecap="round" strokeLinejoin="round">
        <path data-aim className="stroke-paper/85" strokeWidth={4.25} strokeDasharray="2 5" />
        <path data-aim className="stroke-carbon" strokeWidth={1.25} strokeDasharray="2 5" />
        <path data-way className="stroke-paper/85" strokeWidth={5.5} />
        <path data-way className="stroke-carbon" strokeWidth={2.5} />
        {CAMERAS.map((id) => (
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
      {CAMERAS.map((id) => (
        <span
          key={id}
          ref={(element) => {
            labels.current[id] = element;
          }}
          style={{ opacity: 0 }}
          className="absolute top-0 left-0 flex"
        >
          <span style={{ height: LABEL_HEIGHT }} className={LABEL}>
            {id === "now" ? t("tour.camera.now") : t(`tour.ends.${id}`)}
          </span>
        </span>
      ))}
      {picture && side && (
        <div style={{ width: picture.width, transform: `translate(${side === "left" ? open.left : open.right - picture.width}px, ${picture.top}px)` }} className="flow absolute top-0 left-0">
          <SmallPicture ref={small} dim={dim} gap={gap} onBack={onBack} />
        </div>
      )}
    </motion.div>
  );
}

/** What the tour's camera sees, drawn small by the 3D view into the canvas `ref`, with `dim` over it for a fade. */
function SmallPicture({ ref, dim, gap, onBack }: { ref: RefObject<HTMLCanvasElement | null>; dim: RefObject<HTMLDivElement | null>; gap: boolean; onBack: () => void }) {
  return (
    <motion.div {...FADES} className="menu on-stage pointer-events-auto flex w-full flex-col p-1">
      <button type="button" aria-label={t("tour.camera.lookThrough")} onClick={onBack} className="focus-ring pane-cut relative block aspect-video w-full">
        <canvas ref={ref} className="stage-floor size-full" />
        <div ref={dim} aria-hidden style={{ opacity: 0 }} className="absolute inset-0 bg-carbon" />
        <span className={cn("absolute inset-0 grid place-items-center bg-carbon/75 text-xs font-medium text-paper transition-opacity duration-200", !gap && "opacity-0")}>{t("tour.noShot")}</span>
      </button>
      <div className="flex h-8 items-center gap-2 pt-1 pl-1.5 text-(length:--fs-row) font-medium">
        <Video size={14} />
        {t("tour.camera.title")}
        <span className="ml-auto">
          <Tool label={t("tour.cameraView")} render={<Button variant="quiet" size="icon-sm" onClick={onBack} />}>
            <Maximize2 size={14} />
          </Tool>
        </span>
      </div>
    </motion.div>
  );
}
