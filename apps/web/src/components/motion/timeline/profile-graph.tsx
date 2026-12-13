"use client";

import { type MoveProfile, moveSpeeds, shares, speedAt } from "@kinemate/schema";
import { cn } from "cn";
import { animate, useReducedMotion } from "motion/react";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { Row } from "@/components/look/parts";
import { Slider } from "@/components/ui/slider";
import { round } from "./words";

/** The drawing, in its own units: about one per pixel in the step card. */
const WIDE = 296;
const HIGH = 126;
/** Where the top speed and standing still are drawn. */
const TOP = 26;
const FLOOR = 100;
/** A part narrower than this has no room for its time. */
const ROOM = 34;
/** How many straight pieces draw one ramp: enough for a smooth S. */
const PIECES = 16;
/** An arrow key moves a corner by a twentieth of the move. */
const STEP = 0.05;
const tidy = (value: number) => Number((Math.round(value / STEP) * STEP).toFixed(2));
/** A corner you let go of lands on a hundredth of the move. */
const fine = (value: number) => Number(value.toFixed(2));
/** What shows while you change a part of the graph: it lights up, and fades back after. */
const LIT = "transition-opacity duration-200 ease-out motion-reduce:transition-none";

type Shape = { speedUp: number; slowDown: number; soft: number };
type Corner = "speedUp" | "slowDown";
/** Your own profile as the file keeps it: straight ramps have no `soft`. */
type Own = Extract<MoveProfile, object>;
const own = ({ speedUp, slowDown, soft }: Shape): Own => (soft > 0 ? { speedUp, slowDown, soft } : { speedUp, slowDown });
const same = (one: Shape, other: Shape) => one.speedUp === other.speedUp && one.slowDown === other.slowDown && one.soft === other.soft;

type Props = {
  profile: MoveProfile;
  /** How long the move takes, in seconds, and how far it goes, in `unit`. */
  time: number;
  distance: number;
  unit: string;
  disabled?: boolean;
  onChange: (profile: Own) => void;
};

/**
 * A move's speed over its time: it speeds up, holds its top speed, and slows down. The top speed
 * stands over the line and each part's time under it. Drag either top corner, or press the arrow
 * keys on it, to change how long the move speeds up or slows down. **Soft corners**, under the
 * graph, bends both ramps from straight lines into S-curves, the way a servo drive starts and stops
 * gently. The graph follows the pointer with no steps, the part you change lights up in the main
 * colour, and `onChange` hears the new profile once you let go. A profile from outside, such as
 * **Smooth** or an undo, glides in.
 */
export function ProfileGraph({ profile, time, distance, unit, disabled, onChange }: Props) {
  const target = shares(profile);
  const [shown, setShown] = useState<Shape>({ ...target });
  /** What the graph shows now, for a drag and a glide to start from. */
  const at = useRef(shown);
  const show = (next: Shape) => {
    at.current = next;
    setShown(next);
  };
  /** The corner you hold: the drawing's place on screen, and how far from the corner's middle you took it. */
  const held = useRef<{ corner: Corner; left: number; width: number; off: number; moved: boolean }>(null);
  /** What you change now: a corner, or how soft the ramps are. */
  const [changing, setChanging] = useState<Corner | "soft">();
  /** Counts the changes you let go of, so the graph settles on the saved profile after each. */
  const [settled, setSettled] = useState(0);
  const still = useReducedMotion();

  // The graph glides to the saved profile. One you just set is already there, so nothing moves.
  useEffect(() => {
    const from = at.current;
    const to = { speedUp: target.speedUp, slowDown: target.slowDown, soft: target.soft };
    if (same(from, to)) return;
    const between = (key: keyof Shape, share: number) => from[key] + (to[key] - from[key]) * share;
    const glide = animate(0, 1, {
      duration: still ? 0 : 0.3,
      ease: [0.23, 1, 0.32, 1],
      onUpdate(share) {
        at.current = share === 1 ? to : { speedUp: between("speedUp", share), slowDown: between("slowDown", share), soft: between("soft", share) };
        setShown(at.current);
      },
    });
    return () => glide.stop();
  }, [target.speedUp, target.slowDown, target.soft, settled, still]);

  /** You let go: the graph lands on tidy numbers, and they are saved when they are new. */
  const land = () => {
    const landed = { speedUp: fine(at.current.speedUp), slowDown: fine(at.current.slowDown), soft: fine(at.current.soft) };
    show(landed);
    setChanging(undefined);
    setSettled((count) => count + 1);
    if (!same(landed, target)) onChange(own(landed));
  };

  const { speedUp, slowDown, soft } = shown;
  const left = speedUp * WIDE;
  const right = (1 - slowDown) * WIDE;
  const top = distance > 0 && time > 0 ? moveSpeeds(distance, time, shown).top : 0;
  const y = (share: number) => FLOOR - speedAt(share, shown) * (FLOOR - TOP);
  /** One ramp as points, from standing still to the top speed. */
  const ramp = (from: number, to: number) => Array.from({ length: PIECES + 1 }, (_, piece) => from + ((to - from) * piece) / PIECES).map((share) => `${share * WIDE},${y(share)}`);
  const up = ramp(0, speedUp);
  const down = ramp(1, 1 - slowDown);
  const line = [...up, ...down.toReversed()].join(" ");
  const parts = [
    { name: "speedUp", from: 0, to: left, share: speedUp, points: up },
    { name: "hold", from: left, to: right, share: 1 - speedUp - slowDown, points: undefined },
    { name: "slowDown", from: right, to: WIDE, share: slowDown, points: down },
  ];
  /** Whether a part lights up: the ramp whose corner you hold, or both ramps while you soften them. */
  const lit = (name: string) => changing !== undefined && name !== "hold" && (changing === name || changing === "soft");

  const corner = (name: Corner) => {
    const share = changing === name ? shown[name] : target[name];
    return {
      role: "slider",
      tabIndex: disabled ? -1 : 0,
      "aria-label": name === "speedUp" ? "Speeds up for" : "Slows down for",
      "aria-valuemin": 0,
      "aria-valuemax": 100,
      "aria-valuenow": Math.round(share * 100),
      "aria-valuetext": `${Math.round(share * 100)}% of the move`,
      "aria-disabled": disabled,
      onPointerDown(event: PointerEvent<SVGGElement>) {
        if (disabled || event.button !== 0) return;
        const rect = event.currentTarget.ownerSVGElement!.getBoundingClientRect();
        const middle = name === "speedUp" ? at.current.speedUp : 1 - at.current.slowDown;
        event.currentTarget.setPointerCapture(event.pointerId);
        // The corner stays under the pointer where you took it: it never jumps to the pointer.
        held.current = { corner: name, left: rect.left, width: rect.width, off: (event.clientX - rect.left) / rect.width - middle, moved: false };
        setChanging(name);
      },
      onPointerMove(event: PointerEvent<SVGGElement>) {
        const hold = held.current;
        if (hold?.corner !== name) return;
        const x = Math.min(1, Math.max(0, (event.clientX - hold.left) / hold.width - hold.off));
        const now = at.current;
        hold.moved = true;
        show(name === "speedUp" ? { ...now, speedUp: Math.min(x, 1 - now.slowDown) } : { ...now, slowDown: Math.min(1 - x, 1 - now.speedUp) });
      },
      onLostPointerCapture() {
        if (held.current?.corner !== name) return;
        held.current = null;
        land();
      },
      onKeyDown(event: KeyboardEvent<SVGGElement>) {
        const by = { ArrowRight: STEP, ArrowUp: STEP, ArrowLeft: -STEP, ArrowDown: -STEP }[event.key];
        if (disabled || by === undefined) return;
        event.preventDefault();
        // The slowing-down corner moves left as its share grows.
        onChange(
          own(
            name === "speedUp"
              ? { ...target, speedUp: tidy(Math.min(1 - target.slowDown, Math.max(0, target.speedUp + by))) }
              : { ...target, slowDown: tidy(Math.min(1 - target.speedUp, Math.max(0, target.slowDown - by))) },
          ),
        );
      },
      className: cn("group/corner outline-none", !disabled && (changing === name ? "cursor-grabbing" : "cursor-grab")),
    };
  };
  /**
   * A corner's dot, inside a far bigger place to take it by. It grows while you point at it. While
   * you hold it, it fills with the main colour, with a lime heart on carbon in light mode.
   */
  const dot = (name: Corner, x: number) => {
    const taken = changing === name;
    return (
      <g {...corner(name)}>
        <circle cx={x} cy={TOP} r={14} fill="transparent" />
        <g className={cn("origin-center transition-[scale] duration-200 ease-(--ease-out-soft) [transform-box:fill-box] motion-reduce:transition-none", !disabled && (taken ? "scale-150" : "group-hover/corner:scale-125 group-focus-visible/corner:scale-125"))}>
          <circle
            cx={x}
            cy={TOP}
            r={4.5}
            strokeWidth={1.5}
            className={cn(
              "transition-[fill,stroke] duration-150 ease-out motion-reduce:transition-none",
              disabled ? "fill-popover stroke-muted-foreground" : taken ? "fill-primary stroke-primary" : "fill-popover stroke-foreground group-focus-visible/corner:stroke-ring group-focus-visible/corner:stroke-2",
            )}
          />
          <circle cx={x} cy={TOP} r={1.75} className={cn("fill-lime dark:fill-primary-foreground", LIT, taken ? "opacity-100" : "opacity-0")} />
        </g>
      </g>
    );
  };

  return (
    <>
      <svg viewBox={`0 0 ${WIDE} ${HIGH}`} className="w-full touch-none overflow-visible select-none" aria-label="Speed over the move" role="group">
        {/* The grid: half speed and top speed. */}
        <line x1={0} x2={WIDE} y1={(TOP + FLOOR) / 2} y2={(TOP + FLOOR) / 2} className="stroke-border" strokeWidth={1} />
        <line x1={0} x2={WIDE} y1={TOP} y2={TOP} className="stroke-border" strokeWidth={1} strokeDasharray="3 3" />
        <polygon points={line} className="fill-foreground/[0.07]" />
        {/* The part you change lights up: its shade, its line and the line down to its time. */}
        {parts.map(
          (part) =>
            part.points && (
              <g key={part.name} className={cn(LIT, lit(part.name) ? "opacity-100" : "opacity-0")}>
                <polygon points={`${part.points.join(" ")} ${part.name === "speedUp" ? left : right},${FLOOR}`} className="fill-primary/20" />
                <polyline points={part.points.join(" ")} fill="none" className="stroke-primary" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
              </g>
            ),
        )}
        {/* Where the move stops speeding up and where it starts to slow down, down to the time line. */}
        {(["speedUp", "slowDown"] as const).map((name) => {
          const x = name === "speedUp" ? left : right;
          return <line key={name} x1={x} x2={x} y1={TOP} y2={FLOOR + 4} strokeWidth={1} strokeDasharray={changing === name ? undefined : "3 3"} className={changing === name ? "stroke-primary" : "stroke-border"} />;
        })}
        {/* The time line: standing still, with a tick at the start and the end of the move. */}
        <path d={`M0,${FLOOR + 4} V${FLOOR} H${WIDE} V${FLOOR + 4}`} fill="none" className="stroke-muted-foreground/60" strokeWidth={1} />
        <polyline points={line} fill="none" className={disabled ? "stroke-muted-foreground" : "stroke-foreground"} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
        {/* The top speed, over the part that holds it. */}
        <text x={Math.min(WIDE - 44, Math.max(44, (left + right) / 2))} y={11} textAnchor="middle" className="fill-foreground text-[11px] font-medium tabular-nums">
          {round(top)} {unit}/s
        </text>
        {/* How long each part takes, and its share of the move while you change it. */}
        {parts.map(
          (part) =>
            part.to - part.from >= (changing === part.name ? 0 : ROOM) && (
              <text key={part.name} x={Math.min(WIDE - 30, Math.max(30, (part.from + part.to) / 2))} y={FLOOR + 18} textAnchor="middle" className={cn("text-[11px] tabular-nums", changing === part.name ? "fill-foreground font-medium" : "fill-muted-foreground")}>
                {round(part.share * time)} s{changing === part.name && ` · ${Math.round(part.share * 100)}%`}
              </text>
            ),
        )}
        {dot("speedUp", left)}
        {dot("slowDown", right)}
      </svg>
      <Row label="Soft corners" info="Rounds each ramp into an S-curve, so the move starts and stops gently.">
        <span className="flex w-44 shrink-0 items-center gap-2">
          <Slider
            label="Soft corners"
            value={Math.round(soft * 100)}
            min={0}
            max={100}
            step={5}
            disabled={disabled || (target.speedUp === 0 && target.slowDown === 0)}
            onChange={(percent) => {
              setChanging("soft");
              show({ ...at.current, soft: percent / 100 });
            }}
            onCommit={land}
          />
          <span className="w-9 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{Math.round(soft * 100)}%</span>
        </span>
      </Row>
    </>
  );
}
