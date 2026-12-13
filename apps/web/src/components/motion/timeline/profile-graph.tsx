"use client";

import { along, type MoveProfile, shares } from "@kinemate/schema";
import { type KeyboardEvent, type PointerEvent, useState } from "react";

const WIDE = 240;
const HIGH = 56;
const TOP = 6;
/** A corner moves in twentieths of the move. */
const STEP = 0.05;

type Shares = { speedUp: number; slowDown: number };
const tidy = (value: number) => Number((Math.round(value / STEP) * STEP).toFixed(2));

/**
 * A move's speed over its time, as a trapezoid: it speeds up, keeps its top speed, and slows down.
 * The dashed line under it is how far along the move is. Drag either top corner, or press the arrow
 * keys on it, to change how long it speeds up or slows down: the graph follows as you drag, and
 * `onChange` hears the new profile once you let go.
 */
export function ProfileGraph({ profile, disabled, onChange }: { profile: MoveProfile; disabled?: boolean; onChange: (profile: Shares) => void }) {
  const [dragged, setDragged] = useState<Shares>();
  const { speedUp, slowDown } = dragged ?? shares(profile);
  const [grab, setGrab] = useState<"speedUp" | "slowDown">();
  const x = (share: number) => share * WIDE;
  const flat = HIGH - 1;
  const line = Array.from({ length: 25 }, (_, at) => `${x(at / 24)},${flat - along(at / 24, { speedUp, slowDown }) * (flat - TOP)}`).join(" ");

  const sharesAt = (event: PointerEvent<SVGElement>, corner: "speedUp" | "slowDown"): Shares => {
    const rect = (event.currentTarget as SVGGraphicsElement).ownerSVGElement!.getBoundingClientRect();
    const u = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    return corner === "speedUp" ? { speedUp: tidy(Math.min(u, 1 - slowDown)), slowDown } : { speedUp, slowDown: tidy(Math.min(1 - u, 1 - speedUp)) };
  };
  const corner = (name: "speedUp" | "slowDown") => ({
    role: "slider",
    tabIndex: disabled ? -1 : 0,
    "aria-label": name === "speedUp" ? "Speeds up for" : "Slows down for",
    "aria-valuemin": 0,
    "aria-valuemax": 100,
    "aria-valuenow": Math.round((name === "speedUp" ? speedUp : slowDown) * 100),
    "aria-valuetext": `${Math.round((name === "speedUp" ? speedUp : slowDown) * 100)}% of the move`,
    "aria-disabled": disabled,
    onPointerDown(event: PointerEvent<SVGElement>) {
      if (disabled) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      setGrab(name);
    },
    onPointerMove(event: PointerEvent<SVGElement>) {
      if (grab === name) setDragged(sharesAt(event, name));
    },
    onPointerUp() {
      if (grab !== name) return;
      setGrab(undefined);
      if (dragged) onChange(dragged);
      setDragged(undefined);
    },
    onKeyDown(event: KeyboardEvent<SVGElement>) {
      const by = { ArrowRight: STEP, ArrowUp: STEP, ArrowLeft: -STEP, ArrowDown: -STEP }[event.key];
      if (disabled || by === undefined) return;
      event.preventDefault();
      // The slowing-down corner moves left as its share grows.
      const next = name === "speedUp" ? { speedUp: tidy(Math.min(1 - slowDown, Math.max(0, speedUp + by))), slowDown } : { speedUp, slowDown: tidy(Math.min(1 - speedUp, Math.max(0, slowDown - by))) };
      onChange(next);
    },
    className: disabled ? "fill-background stroke-muted-foreground" : "cursor-ew-resize fill-background stroke-foreground focus-visible:fill-ring focus-visible:stroke-ring focus-visible:outline-none",
  });

  return (
    <svg viewBox={`-6 0 ${WIDE + 12} ${HIGH}`} className="h-14 w-full touch-none overflow-visible" aria-label="Speed over the move" role="group">
      <polygon points={`0,${flat} ${x(speedUp)},${TOP} ${x(1 - slowDown)},${TOP} ${WIDE},${flat}`} className="fill-foreground/[0.06] stroke-foreground" strokeWidth={1} strokeLinejoin="round" />
      <polyline points={line} fill="none" strokeDasharray="2 3" strokeWidth={1} className="stroke-muted-foreground" />
      <circle cx={x(speedUp)} cy={TOP} r={4.5} strokeWidth={1.5} {...corner("speedUp")} />
      <circle cx={x(1 - slowDown)} cy={TOP} r={4.5} strokeWidth={1.5} {...corner("slowDown")} />
    </svg>
  );
}
