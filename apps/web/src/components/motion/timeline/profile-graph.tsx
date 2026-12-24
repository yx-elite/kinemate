"use client";

import { type MoveProfile, moveSpeeds, shares, speedAt } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { animate, useReducedMotion } from "motion/react";
import { type KeyboardEvent, type PointerEvent, useEffect, useEffectEvent, useRef, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { useBox } from "@/hooks/use-box";
import { EASE_FLUID } from "@/lib/glide";
import { Field } from "./field";
import { gridTimes } from "./step-facts";
import { round } from "./words";

/** How high the drawing is, in pixels, and where the top speed and standing still are drawn: 108 px apart. It is as wide as its panel. */
const HIGH = 152;
const TOP = 24;
const FLOOR = TOP + 108;
/** The quarters of the top speed, where the grid has a line. */
const QUARTERS = [0.25, 0.5, 0.75];
/** The room a time under the graph takes, from its middle to that of the next one. */
const ROOM = 30;
/** How many straight pieces draw one ramp: enough for a smooth S. */
const PIECES = 16;
/** An arrow key moves a corner by a twentieth of the move. */
const STEP = 0.05;
const tidy = (value: number) => Number((Math.round(value / STEP) * STEP).toFixed(2));
/** A time under the graph, to a hundredth of a second, such as "0.25". */
const fineTime = (seconds: number) => numberText(Number(seconds.toFixed(2)), 2, { useGrouping: false });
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
  /** How long the move takes, in seconds, and how far it goes, in mm, or in degrees when it `turns`. */
  time: number;
  distance: number;
  turns: boolean;
  disabled?: boolean;
  onChange: (profile: Own) => void;
  /** When in the cycle the move starts, and who tells the time as the cycle plays: a live line then runs over the graph. */
  start?: number;
  onFrame?: (frame: (seconds: number) => void) => () => void;
};

/**
 * A move's speed over its time: it speeds up, holds its top speed, and slows down. The top speed
 * stands over the line, and under it the times of the start, both corners and the end. A faint grid
 * has a line at each quarter of the speed and at even times. Drag either top corner, or press the arrow
 * keys on it, to change how long the move speeds up or slows down. **Soft corners**, under the
 * graph, bends both ramps from straight lines into S-curves, the way a servo drive starts and stops
 * gently. The graph follows the pointer with no steps, the part you change lights up in the main
 * colour, and `onChange` hears the new profile once you let go. A profile from outside, such as
 * **Smooth** or an undo, glides in. While the cycle plays through the move, a line and a dot in the
 * live colour run along it.
 *
 * It is drawn in the panel's own pixels, so a wide panel gives a wider graph, never bigger words.
 */
export function ProfileGraph({ profile, time, distance, turns, disabled, onChange, start = 0, onFrame }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const wide = useBox(frame)?.width ?? 0;
  const target = shares(profile);
  const [shown, setShown] = useState<Shape>({ ...target });
  /** What the graph shows now, for a drag and a glide to start from. */
  const at = useRef(shown);
  const show = (next: Shape) => {
    at.current = next;
    setShown(next);
  };
  /** The corner you hold: the drawing's place on screen, and where you took it: on the screen, and how far from the corner's middle. */
  const held = useRef<{ corner: Corner; left: number; width: number; from: number; off: number }>(null);
  /** What you change now: a corner, or how soft the ramps are. */
  const [changing, setChanging] = useState<Corner | "soft">();
  /** What you moved since you took hold of it: a click alone moves nothing. */
  const moved = useRef<Corner | "soft">(null);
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
      ease: EASE_FLUID,
      onUpdate(share) {
        at.current = share === 1 ? to : { speedUp: between("speedUp", share), slowDown: between("slowDown", share), soft: between("soft", share) };
        setShown(at.current);
      },
    });
    return () => glide.stop();
  }, [target.speedUp, target.slowDown, target.soft, settled, still]);

  /** You let go: what you moved lands on a tidy number, and is saved when it is new. The rest of the profile stays as it was. */
  const land = () => {
    const part = moved.current;
    moved.current = null;
    setChanging(undefined);
    setSettled((count) => count + 1);
    if (!part) return;
    const landed = { speedUp: target.speedUp, slowDown: target.slowDown, soft: target.soft };
    landed[part] = fine(at.current[part]);
    // Rounded up, a corner beside a finer one could take both ramps past the whole move.
    if (landed.speedUp + landed.slowDown > 1) landed[part] = 1 - landed[part === "speedUp" ? "slowDown" : "speedUp"];
    show(landed);
    if (!same(landed, target)) onChange(own(landed));
  };

  const { speedUp, slowDown, soft } = shown;
  const left = speedUp * wide;
  const right = (1 - slowDown) * wide;
  const top = distance > 0 && time > 0 ? moveSpeeds(distance, time, shown).top : 0;
  const y = (share: number) => FLOOR - speedAt(share, shown) * (FLOOR - TOP);
  /** One ramp as points, from standing still to the top speed. */
  const ramp = (from: number, to: number) => Array.from({ length: PIECES + 1 }, (_, piece) => from + ((to - from) * piece) / PIECES).map((share) => `${share * wide},${y(share)}`);
  const up = ramp(0, speedUp);
  const down = ramp(1, 1 - slowDown);
  const line = [...up, ...down.toReversed()].join(" ");
  /** Both ramps, each with its corner's place. */
  const ramps = [
    { name: "speedUp", x: left, points: up },
    { name: "slowDown", x: right, points: down },
  ] as const;
  /** The times under the graph: a corner's stays away from the ends and from the other corner's, and is always there while you hold it. */
  const marks = ramps
    .map(({ name, x }) => ({ name, x: changing === name ? Math.min(wide - 66, Math.max(46, x)) : x, held: changing === name, words: changing === name ? t("timeline.graph.held", { seconds: fineTime(shown[name] * time), percent: Math.round(shown[name] * 100) }) : fineTime(name === "speedUp" ? speedUp * time : (1 - slowDown) * time), fits: x >= ROOM && x <= wide - ROOM }))
    .filter(({ name, held, fits }) => held || (changing !== "speedUp" && changing !== "slowDown" && fits && (name === "speedUp" || right - left >= ROOM)));
  /** Whether a ramp lights up: the one whose corner you hold, or both while you soften them. */
  const lit = (name: Corner) => changing === name || changing === "soft";

  /** The live line and its dot, moved on each frame of the cycle without drawing the graph again. */
  const live = useRef<SVGGElement>(null);
  const liveDot = useRef<SVGCircleElement>(null);
  const follow = useEffectEvent((seconds: number) => {
    const share = time > 0 ? (seconds - start) / time : -1;
    const on = share > 0 && share < 1;
    if (live.current) live.current.style.opacity = on ? "1" : "0";
    if (!on) return;
    live.current?.setAttribute("transform", `translate(${share * wide} 0)`);
    liveDot.current?.setAttribute("cy", String(y(share)));
  });
  useEffect(() => onFrame?.((seconds) => follow(seconds)), [onFrame]);

  const corner = (name: Corner) => {
    const share = changing === name ? shown[name] : target[name];
    return {
      role: "slider",
      tabIndex: disabled ? -1 : 0,
      "aria-label": t(`timeline.graph.${name}`),
      "aria-valuemin": 0,
      "aria-valuemax": 100,
      "aria-valuenow": Math.round(share * 100),
      "aria-valuetext": t("timeline.graph.ofMove", { percent: Math.round(share * 100) }),
      "aria-disabled": disabled,
      onPointerDown(event: PointerEvent<SVGGElement>) {
        if (disabled || event.button !== 0) return;
        const rect = event.currentTarget.ownerSVGElement!.getBoundingClientRect();
        const middle = name === "speedUp" ? at.current.speedUp : 1 - at.current.slowDown;
        event.currentTarget.setPointerCapture(event.pointerId);
        // The corner stays under the pointer where you took it: it never jumps to the pointer.
        held.current = { corner: name, left: rect.left, width: rect.width, from: event.clientX, off: (event.clientX - rect.left) / rect.width - middle };
        setChanging(name);
      },
      onPointerMove(event: PointerEvent<SVGGElement>) {
        const hold = held.current;
        if (hold?.corner !== name || (!moved.current && event.clientX === hold.from)) return;
        const x = Math.min(1, Math.max(0, (event.clientX - hold.left) / hold.width - hold.off));
        const now = at.current;
        moved.current = name;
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
        // The timeline hears the arrow keys on the whole window, and would move the playhead too.
        event.stopPropagation();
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
   * you hold it, it fills with the live colour, with a lime heart on carbon in light mode.
   */
  const dot = (name: Corner, x: number) => {
    const taken = changing === name;
    return (
      <g {...corner(name)}>
        <circle cx={x} cy={TOP} r={15} fill="transparent" />
        <g className={cn("origin-center transition-[scale] duration-200 ease-(--ease-out-soft) [transform-box:fill-box] motion-reduce:transition-none", !disabled && (taken ? "scale-150" : "group-hover/corner:scale-125 group-focus-visible/corner:scale-125"))}>
          <circle
            cx={x}
            cy={TOP}
            r={4.5}
            strokeWidth={1.5}
            className={cn(
              "transition-[fill,stroke] duration-150 ease-out motion-reduce:transition-none",
              disabled ? "fill-popover stroke-muted-foreground" : taken ? "fill-live stroke-live" : "fill-popover stroke-foreground group-focus-visible/corner:stroke-ring group-focus-visible/corner:stroke-2",
            )}
          />
          <circle cx={x} cy={TOP} r={1.75} className={cn("fill-lime dark:fill-on-live", LIT, taken ? "opacity-100" : "opacity-0")} />
        </g>
      </g>
    );
  };

  return (
    <>
      <div ref={frame} style={{ height: HIGH }}>
        {wide > 0 && (
          <svg width={wide} height={HIGH} className="touch-none overflow-visible select-none" aria-label={t("timeline.graph.name")} role="group">
            {/* The grid: quarters of the speed, and even times. The top speed has a dashed line. */}
            <g className="stroke-muted-foreground/20" strokeWidth={1}>
              {QUARTERS.map((share) => (
                <line key={share} x1={0} x2={wide} y1={FLOOR - share * (FLOOR - TOP)} y2={FLOOR - share * (FLOOR - TOP)} />
              ))}
              {gridTimes(time).map((at) => (
                <line key={at} x1={(at / time) * wide} x2={(at / time) * wide} y1={TOP} y2={FLOOR} />
              ))}
            </g>
            <line x1={0} x2={wide} y1={TOP} y2={TOP} className="stroke-muted-foreground/50" strokeWidth={1} strokeDasharray="3 3" />
            <polygon points={line} className="fill-foreground/[0.07]" />
            {/* The ramp you change lights up: its shade, its line and the line down to its time. */}
            {ramps.map(({ name, x, points }) => (
              <g key={name} className={cn(LIT, lit(name) ? "opacity-100" : "opacity-0")}>
                <polygon points={`${points.join(" ")} ${x},${FLOOR}`} className="fill-live/20" />
                <polyline points={points.join(" ")} fill="none" className="stroke-live" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
              </g>
            ))}
            {/* Where the move stops speeding up and where it starts to slow down, down to its time. */}
            {ramps.map(({ name, x }) => (
              <line key={name} x1={x} x2={x} y1={TOP} y2={FLOOR} strokeWidth={1} strokeDasharray={changing === name ? undefined : "3 3"} className={changing === name ? "stroke-live" : "stroke-muted-foreground/50"} />
            ))}
            {/* Standing still, from the start of the move to its end. */}
            <line x1={0} x2={wide} y1={FLOOR} y2={FLOOR} className="stroke-muted-foreground/60" strokeWidth={1} />
            <polyline points={line} fill="none" className={disabled ? "stroke-muted-foreground" : "stroke-foreground"} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
            <g ref={live} opacity={1} style={{ opacity: 0 }} className="pointer-events-none">
              <line x1={0} x2={0} y1={TOP} y2={FLOOR} className="stroke-live" strokeWidth={1} />
              <circle ref={liveDot} cx={0} cy={FLOOR} r={3} className="fill-live" />
            </g>
            <g className="fill-muted-foreground text-(length:--fs-note) tabular-nums">
              {/* The top speed, over the part that holds it. */}
              <text x={Math.min(wide - 44, Math.max(44, (left + right) / 2))} y={TOP - 11} textAnchor="middle" className="fill-foreground font-medium">
                {t(turns ? "timeline.graph.speedTurn" : "timeline.graph.speed", { speed: round(top) })}
              </text>
              <text x={0} y={FLOOR + 15}>
                0
              </text>
              {marks.map((mark) => (
                <text key={mark.name} x={mark.x} y={FLOOR + 15} textAnchor="middle" className={cn(mark.held && "fill-foreground font-medium")}>
                  {mark.words}
                </text>
              ))}
              <text x={wide} y={FLOOR + 15} textAnchor="end">
                {t("when.seconds", { seconds: fineTime(time) })}
              </text>
            </g>
            {dot("speedUp", left)}
            {dot("slowDown", right)}
          </svg>
        )}
      </div>
      <Field label={t("timeline.graph.soft")} info={t("timeline.graph.softInfo")}>
        <span className="flex w-full items-center gap-2">
          <Slider
            label={t("timeline.graph.soft")}
            value={Math.round(soft * 100)}
            min={0}
            max={100}
            step={5}
            disabled={disabled || (target.speedUp === 0 && target.slowDown === 0)}
            onChange={(percent) => {
              moved.current = "soft";
              setChanging("soft");
              show({ ...at.current, soft: percent / 100 });
            }}
            onCommit={land}
          />
          <span className="w-8 shrink-0 text-right text-(length:--fs-note) text-muted-foreground tabular-nums">{t("common.percent", { value: Math.round(soft * 100) })}</span>
        </span>
      </Field>
    </>
  );
}
