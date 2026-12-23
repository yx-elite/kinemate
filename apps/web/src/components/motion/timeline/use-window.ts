"use client";

import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { lessMotion } from "@/lib/glide";
import { scrollAfterZoom, zoomMost } from "./layout";

/** Room left of 0 s and right of the cycle's end, in pixels. */
export const PAD = 8;
/** The scale a long cycle opens at, in pixels a second for 11 px words: a half-second step has room for one short word. A cycle that fits this wide or wider opens whole. */
const READABLE = 80;
const TOO_SMALL = 30;
/** How long a zoom or a jump glides, in ms. */
const GLIDE_MS = 320;
/** How far past the view, in views, the bars are drawn, so a scroll meets them ready. */
const AHEAD = 1.5;

/** The scale as asked, in pixels a second, the whole cycle, or how the timeline opens; and where the view was when its bars were last drawn. */
type Look = { scale: number | "fit" | "open"; at: number };

/** On a whole pixel of the screen, so lines and words stay sharp. */
export const sharp = (pixels: number) => Math.round(pixels * window.devicePixelRatio) / window.devicePixelRatio;

/**
 * The part of the cycle in sight: how many pixels a second takes, and how far the view is scrolled,
 * for a view `width` px wide over a cycle of `span` seconds. Scrolling lives outside React: `scroll`
 * moves and `onMoved` puts everything in its place. A new scale is drawn by React, and `scroll`
 * changes with that very drawing, before the chart puts everything in its place again, so bars and
 * ruler never stand apart.
 */
export function useWindow({ span, width, letters, onMoved }: { span: number; width: number; letters: number; onMoved: RefObject<() => void> }) {
  const [look, setLook] = useState<Look>({ scale: "open", at: 0 });
  const fit = Math.max(0, width - 2 * PAD) / span;
  const most = fit * zoomMost(fit);
  const clamp = (scale: number) => Math.max(fit, Math.min(most, scale));
  const perSecond = look.scale === "fit" ? fit : look.scale === "open" ? (fit < TOO_SMALL ? clamp((READABLE * letters) / 11) : fit) : clamp(look.scale);
  const zoomed = perSecond > fit * 1.0001;
  /** How wide everything that scrolls sideways is: the view's own width at the fit. */
  const wideAt = (scale: number) => (width ? 2 * PAD + span * scale : 0);
  const wide = wideAt(perSecond);
  /** Where the view was when its bars were last drawn, or the end of a cycle that got shorter since. */
  const drawnAt = Math.max(0, Math.min(wide - width, look.at));

  const scroll = useRef(0);
  /** The next look, from when it is asked until React draws it: what is asked meanwhile builds on it. */
  const next = useRef<{ look: Look; perSecond: number }>(undefined);
  const show = (scale: number, pixels: number) => {
    const at = sharp(Math.max(0, Math.min(wideAt(scale) - width, pixels)));
    const asked: Look = { scale: scale <= fit * 1.0001 ? "fit" : scale, at };
    next.current = { look: asked, perSecond: scale };
    setLook(asked);
  };
  const now = () => (next.current ? { perSecond: next.current.perSecond, scroll: next.current.look.at } : { perSecond, scroll: scroll.current });

  const scrollTo = (pixels: number) => {
    if (next.current) return;
    const to = sharp(Math.max(0, Math.min(wide - width, pixels)));
    // Past what is drawn: the bars there and the jump come in one drawing.
    if (to < drawnAt - AHEAD * width || to > drawnAt + AHEAD * width) return show(perSecond, to);
    if (to === scroll.current) return;
    scroll.current = to;
    onMoved.current();
    if (Math.abs(to - drawnAt) > width / 2) setLook((before) => ({ ...before, at: to }));
  };
  useLayoutEffect(() => {
    if (next.current?.look === look) {
      scroll.current = drawnAt;
      next.current = undefined;
    } else if (!next.current) scroll.current = Math.max(0, Math.min(wide - width, scroll.current));
  });

  const running = useRef(0);
  const stop = () => {
    cancelAnimationFrame(running.current);
    running.current = 0;
  };
  useEffect(() => () => cancelAnimationFrame(running.current), []);
  /** Shows the cycle from `from` to `to` seconds: it glides there, or is there at once with less motion. */
  const glideTo = (from: number, to: number) => {
    stop();
    const scale = clamp(width / (to - from));
    const target = { perSecond: scale, scroll: from * scale + PAD };
    if (lessMotion()) return show(target.perSecond, target.scroll);
    const was = now();
    const [a0, b0] = [(was.scroll - PAD) / was.perSecond, (was.scroll - PAD + width) / was.perSecond];
    const [a1, b1] = [from, from + width / scale];
    // Too far to follow by eye: it is there at once.
    if (Math.abs(scale - was.perSecond) < 1e-6 && Math.abs(target.scroll - was.scroll) > 3 * width) return show(target.perSecond, target.scroll);
    const began = performance.now();
    const frame = (time: number) => {
      const done = Math.max(0, Math.min(1, (time - began) / GLIDE_MS));
      const share = 1 - (1 - done) ** 4;
      const a = a0 + (a1 - a0) * share;
      const step = done === 1 ? target.perSecond : width / (b0 + (b1 - b0) * share - a);
      latest.current.move(step, a * step + PAD);
      running.current = done < 1 ? requestAnimationFrame(frame) : 0;
    };
    running.current = requestAnimationFrame(frame);
  };
  /** One frame of a glide, with the sums of the drawing on screen now: a glide that only scrolls needs no drawing at all. */
  const move = (scale: number, pixels: number) => (Math.abs(scale - now().perSecond) < 1e-6 ? scrollTo(pixels) : show(clamp(scale), pixels));
  const latest = useRef({ move });
  useLayoutEffect(() => {
    latest.current = { move };
  });

  /** Zooms by `times` round the place `at` pixels from the view's left, which stays under the pointer. */
  const zoomBy = (times: number, at: number, glides: boolean) => {
    const was = now();
    const scale = clamp(was.perSecond * times);
    if (scale === was.perSecond) return;
    const to = scrollAfterZoom(was.scroll, at, was.perSecond, scale, PAD);
    if (glides) return glideTo((to - PAD) / scale, (to - PAD + width) / scale);
    stop();
    show(scale, to);
  };

  return {
    perSecond,
    most,
    zoomed,
    wide,
    /** Where the bars are drawn, in pixels from the chart's left: more than is in sight, and all of it at the fit. */
    from: zoomed ? drawnAt - AHEAD * width : 0,
    to: zoomed ? drawnAt + (1 + AHEAD) * width : wide,
    scroll,
    /** Scrolls sideways at once, such as with the wheel. A glide under way gives in. */
    scrollTo: (pixels: number) => (stop(), scrollTo(pixels)),
    glideTo,
    zoomBy,
    /** Shows from `from` to `to` seconds at once, such as while you drag the window over the whole cycle. */
    showFrom: (from: number, to: number) => {
      stop();
      const scale = clamp(width / Math.max(1e-6, to - from));
      move(scale, from * scale + PAD);
    },
    fitAll: () => glideTo(-PAD / fit, -PAD / fit + width / fit),
    gliding: () => running.current !== 0,
    /** The seconds in sight, from and to. */
    sight: () => {
      const { perSecond, scroll } = now();
      return [(scroll - PAD) / perSecond, (scroll - PAD + width) / perSecond] as const;
    },
  };
}
