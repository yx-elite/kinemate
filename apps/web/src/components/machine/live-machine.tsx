"use client";

import type { LookFile, MotionFile, Quality } from "@kinemate/schema";
import { type backdropOf, type CameraPose, ModelPreview, type PreviewHandle } from "@kinemate/viewer";
import { useReducedMotion } from "motion/react";
import { type RefObject, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import { busiest } from "./busiest";
import { around } from "./orbit";
import { Turntable } from "./turntable";
import type { MachineShots } from "./machine-shots";
import { farModelSrc, type Processed } from "./processed";

/** What a live machine takes from the module's look. */
export type Shown = Pick<LookFile, "light" | "background" | "materials">;

/** How far the pointer turns the machine to each side, and how far it sways by itself, in degrees. */
const [REACH, SWAY] = [30, 9];
/** How long one sway there and back takes, in seconds. */
const SWAY_SECONDS = 22;
/** How fast it follows the pointer: the share of the way it goes in a second, as a rate. */
const FOLLOW = 5;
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
  shots?: MachineShots | null;
  dark: boolean;
  /** What stands around it: see `backdropOf`. Nothing on a plain studio. */
  around?: Omit<ReturnType<typeof backdropOf>, "style" | "dark">;
  /** How much of its sides and its foot lie under words, in pixels: it stands in the free part. */
  covered?: { left?: number; right?: number; bottom?: number };
  /** The cycle stands still, as after a click on Pause. The machine still turns with the pointer. */
  paused?: boolean;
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
 * A machine that runs its cycle on a page, for a look: nobody handles it. It sways slowly, and turns as you move
 * the pointer across the card around it (`data-turns`). It rests while it is out of sight, and stands still for a person who
 * asked for less motion and on a computer without a graphics chip. `data-live` says whether it moves. Another STEP file, or one
 * processed again, is another machine: it starts anew, with its own front.
 */
export const LiveMachine = (props: Props) => <Machine key={`${props.revision.id} ${props.revision.model.madeAt}`} {...props} />;

function Machine({ workspaceId, moduleId, revision, look, motion, shots, dark, around: scene, covered, paused = false, onTime, onLive, onState, label, className }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<PreviewHandle>(null);
  const plain = useRef(false);
  const [state, setState] = useState<"loading" | "ready" | "live">("loading");
  const less = useReducedMotion();
  const live = state === "live" && !less;
  const from = useMemo(() => (motion ? busiest(motion.steps) : 0), [motion]);
  const seen = useSeen(box);
  const tell = useEffectEvent((seconds: number) => onTime?.(seconds));
  const tellLive = useEffectEvent((now: boolean) => onLive?.(now));
  useEffect(() => tellLive(live), [live]);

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
    const card = box.current?.closest<HTMLElement>("[data-turns]");
    if (!live || !seen || !shown || !card) return;
    front.current ??= wayOf(shown.pose());
    if (!front.current) return;
    const side = front.current;
    let base = shown.pose()!;
    let framed = "";
    let fresh = 0;
    // Looking at every part of a big machine takes a while, so it is done once: a new size only fits it again.
    const views = shown.viewsOfAll([0, -SWAY, SWAY].map((degrees) => wayOf(around({ position: side, target: [0, 0, 0] }, up, degrees))!));
    // The machine fills the free part of the box from every side it sways to, framed again when the box or what lies over
    // it changes. The view hears of a new size a moment later than this, so it is framed a few times.
    const frameAgain = () => {
      const { clientWidth, clientHeight } = box.current!;
      const now = `${clientWidth} ${clientHeight} ${left} ${right} ${bottom}`;
      if (now !== framed) [framed, fresh] = [now, 3];
      if (fresh-- <= 0) return;
      const fits = views?.() ?? [];
      const middle = fits[0];
      if (!middle) return;
      const far = Math.max(...fits.map(distanceOf));
      base = { target: middle.target, position: middle.target.map((value, axis) => value + side[axis] * far) as Direction };
    };
    let frame = 0;
    let before = performance.now();
    let [aim, now, swayed] = [0, 0, 0];
    const follow = (event: PointerEvent) => {
      const place = card.getBoundingClientRect();
      if (event.pointerType !== "touch") aim = ((event.clientX - place.left) / place.width) * 2 - 1;
    };
    const leave = () => {
      aim = 0;
    };
    const turn = (time: number) => {
      const seconds = Math.min((time - before) / 1000, 0.1);
      before = time;
      swayed += seconds;
      now += (aim - now) * (1 - Math.exp(-seconds * FOLLOW));
      frameAgain();
      shown.steer(around(base, up, now * REACH + Math.sin((swayed / SWAY_SECONDS) * 2 * Math.PI) * SWAY), "beside");
      frame = requestAnimationFrame(turn);
    };
    card.addEventListener("pointermove", follow);
    card.addEventListener("pointerleave", leave);
    frame = requestAnimationFrame(turn);
    return () => {
      cancelAnimationFrame(frame);
      card.removeEventListener("pointermove", follow);
      card.removeEventListener("pointerleave", leave);
    };
  }, [live, seen, motion, up, left, right, bottom]);

  useEffect(() => {
    const shown = view.current;
    if (!live || !seen || !motion || paused || !shown) return;
    shown.play(1, true);
    return () => shown.pause();
  }, [live, seen, motion, paused]);

  return (
    <div ref={box} data-live={live} aria-hidden={label === undefined || undefined} className={cn("pointer-events-none", className)}>
      {/* Its picture goes once the live one is all there, so the machine never dims in between. */}
      {shots && <Turntable shots={shots} turns={false} style={{ left, right, bottom }} className={cn(state !== "loading" && "opacity-0 delay-300")} />}
      <ModelPreview
        ref={view}
        src={farModelSrc(workspaceId, moduleId, revision)}
        label={label ?? "The machine, running"}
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

/** Whether an element is on the screen now. */
function useSeen(ref: RefObject<HTMLElement | null>) {
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting));
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, [ref]);
  return seen;
}
