"use client";

import { useReducedMotion } from "motion/react";
import { type CSSProperties, useEffect, useRef } from "react";
import { cn } from "cn";
import type { MachineShots } from "./machine-shots";

/** How fast the machine follows the pointer, and swings back after it: the share of the way it goes in a second, as a rate. */
const FOLLOW = 9;

/**
 * A machine on its card, which turns as you move the pointer across the card (`data-turns`). It
 * follows softly, and swings back to its usual side when you leave. The pictures are opened when you point
 * at it and let go once it is back, so a page full of machines costs no more than their stills. Where it never `turns`, only its still shows.
 */
export function Turntable({ shots: { still, frames }, turns = true, className, style }: { shots: MachineShots; turns?: boolean; className?: string; style?: CSSProperties }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const less = useReducedMotion();
  useEffect(() => {
    const board = canvas.current;
    const card = board?.closest<HTMLElement>("[data-turns]");
    const pen = board?.getContext("2d");
    if (less || !turns || !board || !card || !pen || frames.length < 2) return;
    let pictures: ImageBitmap[] = [];
    let inside = false;
    let frame = 0;
    let before = 0;
    // From -1 at the card's left end to 1 at its right: where the pointer is, and where the machine has come to.
    let [aim, now, drawn] = [0, 0, -1];

    const close = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      now = 0;
      drawn = -1;
      delete board.dataset.on;
      for (const picture of pictures) picture.close();
      pictures = [];
    };
    const draw = (time: number) => {
      now += (aim - now) * (1 - Math.exp((-(time - before) / 1000) * FOLLOW));
      before = time;
      const at = Math.round(((now + 1) / 2) * (frames.length - 1));
      if (at !== drawn) {
        drawn = at;
        pen.clearRect(0, 0, board.width, board.height);
        pen.drawImage(pictures[at], 0, 0, board.width, board.height);
        board.dataset.on = "";
      }
      if (!inside && Math.abs(now) < 0.02) return close();
      frame = requestAnimationFrame(draw);
    };
    const start = () => {
      before = performance.now();
      frame = requestAnimationFrame(draw);
    };
    const follow = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const box = card.getBoundingClientRect();
      aim = Math.max(-1, Math.min(1, ((event.clientX - box.left) / box.width) * 2 - 1));
    };
    const enter = async (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      inside = true;
      follow(event);
      if (frame) return;
      const opened = await Promise.all(frames.map((picture) => createImageBitmap(picture))).catch(() => []);
      // Left again, or two at once: the first one there turns it.
      if (!inside || frame || opened.length === 0) for (const picture of opened) picture.close();
      else {
        pictures = opened;
        start();
      }
    };
    const leave = () => {
      inside = false;
      aim = 0;
    };
    const enters = (event: PointerEvent) => void enter(event);
    card.addEventListener("pointerenter", enters);
    card.addEventListener("pointermove", follow);
    card.addEventListener("pointerleave", leave);
    return () => {
      inside = false;
      card.removeEventListener("pointerenter", enters);
      card.removeEventListener("pointermove", follow);
      card.removeEventListener("pointerleave", leave);
      close();
    };
  }, [less, turns, frames]);
  return (
    <span aria-hidden className={cn("turntable", className)} style={style}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a picture made in this browser, not a file of the app */}
      <img src={still} alt="" draggable={false} />
      <canvas ref={canvas} width={720} height={405} />
    </span>
  );
}
