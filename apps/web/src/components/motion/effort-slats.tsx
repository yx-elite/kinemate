"use client";

import { useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";

/** One slat, and the gap around it, in CSS pixels: two rows fit the 20 px track. */
const SLAT = { width: 3, height: 6, gapX: 2, gapY: 2 };
/** Half the slider's thumb, in CSS pixels: the slim blank button a bed slider has (`w-3`). */
const THUMB = 6;
/** Max gets the shimmer: it starts to show from this much effort, and is full at Max. */
const MAX_FROM = 0.8;
/** How long one shimmer takes to cross the lit slats, in seconds, and how wide it is, in CSS pixels. */
const SWEEP_S = 1.8;
const SWEEP_WIDTH = 14;
/** How fast the drawn effort catches up with the chosen one, each frame. */
const CATCH_UP = 0.14;

/**
 * The bed of the effort slider: rows of small square-cornered slats that roll like a sea. Up to the thumb they are
 * lit, and the more effort, the brighter they shine and the faster they roll: from grey to the
 * `--glow` colour, lime in dark mode and the text colour in light mode, as the chat's ring. At Max
 * a bright shimmer also runs along them, left to right, so the top effort feels charged. Past
 * the thumb they rest, faint and still. It stands still when the computer asks for less motion.
 *
 * `level` is how much effort, 0 to 1 over every effort there is; `filled` how far along the thumb is, 0 to 1.
 */
export function EffortSlats({ level, filled }: { level: number; filled: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const glow = useRef<HTMLSpanElement>(null);
  const target = useRef({ level, filled });
  const still = useReducedMotion();
  useEffect(() => {
    target.current = { level, filled };
  }, [level, filled]);

  useEffect(() => {
    const box = canvas.current;
    const context = box?.getContext("2d");
    if (!box || !context) return;
    const colours = { hot: "", rest: "" };
    // A canvas can't read CSS variables, so it takes the colours two elements resolved.
    const readColours = () => {
      colours.rest = getComputedStyle(box).color;
      colours.hot = glow.current ? getComputedStyle(glow.current).color : colours.rest;
    };
    readColours();
    const themes = new MutationObserver(readColours);
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });

    let width = 0;
    let height = 0;
    const size = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = box.clientWidth;
      height = box.clientHeight;
      box.width = Math.round(width * ratio);
      box.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    size();
    const sizes = new ResizeObserver(size);
    sizes.observe(box);

    const shown = { ...target.current };
    let time = 0;
    let sweepClock = 0;
    let last = performance.now();
    let frame = 0;
    const draw = (now: number) => {
      const step = Math.min(0.05, (now - last) / 1000);
      last = now;
      shown.level += (target.current.level - shown.level) * (still ? 1 : CATCH_UP);
      shown.filled += (target.current.filled - shown.filled) * (still ? 1 : CATCH_UP);
      if (!still) time += step * (0.8 + 4.2 * shown.level);
      if (!still) sweepClock += step;

      context.clearRect(0, 0, width, height);
      const pitchX = SLAT.width + SLAT.gapX;
      const pitchY = SLAT.height + SLAT.gapY;
      const columns = Math.floor((width - 2 * SLAT.gapX) / pitchX);
      const rows = Math.max(1, Math.floor((height + SLAT.gapY - 2 * SLAT.gapY) / pitchY));
      const left = (width - (columns * pitchX - SLAT.gapX)) / 2;
      const top = (height - (rows * pitchY - SLAT.gapY)) / 2;
      // The thumb keeps inside the track, so its centre runs from one thumb radius in to the other.
      const edge = THUMB + shown.filled * (width - 2 * THUMB);
      // At Max a bright shimmer runs along the lit slats, left to right, once every SWEEP_S.
      const charged = still ? 0 : Math.min(1, Math.max(0, (shown.level - MAX_FROM) / (1 - MAX_FROM)));
      const sweepAt = ((sweepClock % SWEEP_S) / SWEEP_S) * (edge + 2 * SWEEP_WIDTH) - SWEEP_WIDTH;
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
          const x = left + column * pitchX;
          const centre = top + row * pitchY + SLAT.height / 2;
          const lit = Math.min(1, Math.max(0, (edge - x) / pitchX));
          const meander = 0.7 * Math.sin(column * 0.07 + time * 0.35);
          const wave = 0.5 + 0.5 * Math.sin(column * 0.42 - time * 2.2 + row * 1.1 + meander);
          const crest = wave * wave * wave;
          const shimmer = lit > 0 ? charged * Math.exp(-(((x - sweepAt) / SWEEP_WIDTH) ** 2)) : 0;
          const tall = Math.min(SLAT.height, SLAT.height * (lit > 0 ? 0.5 + 0.5 * (1 - shown.level * 0.6 + shown.level * 0.6 * wave) : 0.45) + SLAT.height * shimmer);
          context.beginPath();
          context.rect(x, centre - tall / 2, SLAT.width, tall);
          context.globalAlpha = 0.22 + 0.13 * lit;
          context.fillStyle = colours.rest;
          context.fill();
          if (lit > 0) {
            context.globalAlpha = Math.min(1, lit * (0.2 + 0.8 * shown.level) * (0.35 + 0.45 * wave + 0.2 * crest) + shimmer);
            context.fillStyle = colours.hot;
            context.fill();
          }
        }
      }
      context.globalAlpha = 1;
      const settled = Math.abs(target.current.level - shown.level) < 0.001 && Math.abs(target.current.filled - shown.filled) < 0.001;
      frame = !still || !settled ? requestAnimationFrame(draw) : 0;
    };
    frame = requestAnimationFrame(draw);
    const wake = () => {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(draw);
    };
    box.addEventListener("km-wake", wake);
    return () => {
      cancelAnimationFrame(frame);
      themes.disconnect();
      sizes.disconnect();
      box.removeEventListener("km-wake", wake);
    };
  }, [still]);

  // With less motion the drawing stops once it settles, so a new choice wakes it.
  useEffect(() => {
    canvas.current?.dispatchEvent(new Event("km-wake"));
  }, [level, filled]);

  return (
    <>
      <span ref={glow} hidden className="text-(--glow)" />
      <canvas ref={canvas} aria-hidden className="pointer-events-none absolute inset-0 size-full text-muted-foreground" />
    </>
  );
}
