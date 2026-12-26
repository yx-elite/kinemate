"use client";

import type { LookFile, MotionFile, Quality } from "@kinemate/schema";
import { type backdropOf, type CameraPose, ModelPreview, type PreviewHandle } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { useReducedMotion } from "motion/react";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import { useInSight } from "@/hooks/use-in-sight";
import { busiest } from "./busiest";
import { MachineStill } from "./machine-still";
import type { MachineShot } from "./machine-shots";
import { around } from "./orbit";
import { farModelSrc, type Processed } from "./processed";
import { turning } from "./turning";

/** What a live machine takes from the module's look. */
export type Shown = Pick<LookFile, "light" | "background" | "materials">;

/** The sides it is measured from, in degrees, so it fits from each one it shows as it goes round. A machine is as wide from behind as from the front. */
const SIDES = [0, 45, 90, 135];
const SHARP: Quality = { sharpness: 2 };

type Direction = CameraPose["position"];
const distanceOf = ({ position, target }: CameraPose) => Math.hypot(...position.map((value, axis) => value - target[axis]));
/** The way from what a camera looks at to the camera, of length 1. */
const wayOf = (pose: CameraPose | null) => pose && (pose.position.map((value, axis) => (value - pose.target[axis]) / distanceOf(pose)) as Direction);

type Props = {
  workspaceId: string;
  moduleId: string;
  revision: Processed;
  look: Shown;
  motion: MotionFile | null;
  /** Its picture, which shows until the live one is there. */
  shot?: MachineShot | null;
  dark: boolean;
  /** What stands around it: see `backdropOf`. Nothing on a plain studio. */
  around?: Omit<ReturnType<typeof backdropOf>, "style" | "dark">;
  /** How much of its sides and its foot lie under words, in pixels: it stands in the free part. */
  covered?: { left?: number; right?: number; bottom?: number };
  /** The cycle stands still, as after a click on Pause. The machine still turns. */
  paused?: boolean;
  /** Nobody looks at it any more: it goes back to its front, and then `onHome` hears so. */
  leaving?: boolean;
  onHome?: () => void;
  /** Hears where the cycle stands, with every picture. */
  onTime?: (seconds: number) => void;
  /** Hears whether it runs its cycle: not for a person who asked for less motion, and not without a graphics chip. */
  onLive?: (live: boolean) => void;
  onState?: (state: "loading" | "ready" | "failed") => void;
  /** What screen readers hear. Left out where the words beside it say enough. */
  label?: string;
  className?: string;
};

/**
 * A machine that runs its cycle on a page, for a look. It turns slowly all the way round by itself, never after the pointer. It rests while it is out of sight, and stands still for a person who
 * asked for less motion and on a computer without a graphics chip. `data-live` says whether it moves. Another STEP file, or one
 * processed again, is another machine: it starts anew, with its own front.
 */
export const LiveMachine = (props: Props) => <Machine key={`${props.revision.id} ${props.revision.model.madeAt}`} {...props} />;

function Machine({ workspaceId, moduleId, revision, look, motion, shot, dark, around: scene, covered, paused = false, leaving = false, onHome, onTime, onLive, onState, label, className }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<PreviewHandle>(null);
  const plain = useRef(false);
  const [state, setState] = useState<"loading" | "ready" | "live">("loading");
  const less = useReducedMotion();
  const live = state === "live" && !less;
  const from = useMemo(() => (motion ? busiest(motion.steps) : 0), [motion]);
  const seen = useInSight(box);
  const tell = useEffectEvent((seconds: number) => onTime?.(seconds));
  const tellLive = useEffectEvent((now: boolean) => onLive?.(now));
  const tellHome = useEffectEvent(() => onHome?.());
  useEffect(() => tellLive(live), [live]);
  const [turn] = useState(() => turning());
  useEffect(() => turn.goHome(leaving), [turn, leaving]);
  // Out of sight nothing is drawn, so it is home at once.
  useEffect(() => {
    if (leaving && !seen) tellHome();
  }, [leaving, seen]);

  useEffect(() => {
    const shown = view.current;
    if (state === "loading" || !shown) return;
    if (live) shown.setPlayhead(from);
    shown.watchPlayhead((seconds) => tell(seconds));
    return () => shown.watchPlayhead();
  }, [state, live, from]);

  /** The side of the machine it opened on, as the way from it to the camera. */
  const front = useRef<Direction | null>(null);
  const { up } = revision.placement;
  const { left = 0, right = 0, bottom = 0 } = covered ?? {};
  useEffect(() => {
    const shown = view.current;
    if (!live || !seen || !shown) return;
    front.current ??= wayOf(shown.pose());
    if (!front.current) return;
    const side = front.current;
    let base = shown.pose()!;
    const usual = distanceOf(base);
    // How far away it is from the front, and from where every side fits.
    let [near, far] = [distanceOf(base), distanceOf(base)];
    let framed = "";
    let fresh = 0;
    // Looking at every part of a big machine takes a while, so it is done once: a new size only fits it again.
    const views = shown.viewsOfAll(SIDES.map((degrees) => wayOf(around({ position: side, target: [0, 0, 0] }, up, degrees))!));
    // The machine fills the free part of the box from every side it shows, framed again when the box or what lies over
    // it changes. The view hears of a new size a moment later than this, so it is framed a few times.
    const frameAgain = () => {
      const { clientWidth, clientHeight } = box.current!;
      const now = `${clientWidth} ${clientHeight} ${left} ${right} ${bottom}`;
      if (now !== framed) [framed, fresh] = [now, 3];
      if (fresh-- <= 0) return;
      const fits = views?.() ?? [];
      const middle = fits[0];
      if (!middle) return;
      // Never nearer than its picture was taken from, so nothing jumps where one takes the place of the other.
      near = Math.max(distanceOf(middle), usual);
      far = Math.max(near, ...fits.map(distanceOf));
      base = middle;
    };
    let frame = 0;
    let before = performance.now();
    const draw = (time: number) => {
      const { yaw, back } = turn.step(Math.min((time - before) / 1000, 0.1));
      before = time;
      frameAgain();
      const away = near + (far - near) * back;
      const { target } = base;
      const pose: CameraPose = { target, position: target.map((value, axis) => value + side[axis] * away) as Direction };
      shown.steer(around(pose, up, yaw), "beside");
      if (turn.isHome()) return tellHome();
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [live, seen, motion, up, left, right, bottom, turn]);

  useEffect(() => {
    const shown = view.current;
    if (!live || !seen || !motion || paused || !shown) return;
    shown.play(1, true);
    return () => shown.pause();
  }, [live, seen, motion, paused]);

  return (
    <div ref={box} data-live={live} aria-hidden={label === undefined || undefined} className={cn("pointer-events-none", className)}>
      {/* Its picture goes once the live one is all there, so the machine never dims in between. */}
      {shot && <MachineStill shot={shot} style={{ left, right, bottom }} className={cn(state !== "loading" && "opacity-0 delay-300")} />}
      <ModelPreview
        ref={view}
        src={farModelSrc(workspaceId, moduleId, revision)}
        label={label ?? t("machine.runningUnnamed")}
        dark={dark}
        backdrop={scene?.scene}
        floor={scene?.floor}
        factory={scene?.factory}
        covered={left}
        coveredRight={right}
        coveredBottom={bottom}
        placement={revision.placement}
        light={look.light}
        materials={look.materials}
        // The fences and chains of a machine are thinner than a pixel here: twice the pixels on a plain screen keep them from sparkling.
        quality={devicePixelRatio < 2 ? SHARP : undefined}
        motion={motion}
        onDrawn={(drawn) => {
          plain.current = drawn.plain;
        }}
        onState={(next) => {
          onState?.(next);
          if (next === "ready") setState(plain.current ? "ready" : "live");
        }}
        className={cn("absolute inset-0 transition-opacity duration-400", state === "loading" ? "opacity-0" : "opacity-100")}
      />
    </div>
  );
}
