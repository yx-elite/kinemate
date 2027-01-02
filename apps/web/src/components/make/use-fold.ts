"use client";

import { foldedWords, FOLDS, type MakeHandle } from "@kinemate/viewer";
import { type RefObject, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { lessMotion } from "@/lib/glide";

/** How much quicker than in the replay the drawing folds when you go from one to the other. */
const QUICK = 1.5;

/** How far the drawing is folded, and the one way to fold it further, for each picture. */
export type Folding = { /** For the element the drawing stands in. */ paper: RefObject<HTMLDivElement | null>; at: RefObject<number>; /** Shows the drawing folded as far as `fold`, and the moment `seconds` of how the parts come in. */ show(fold: number, seconds: number): void };

/** The fold of the drawing on the page, and of the same drawing in the 3D view. */
export function useFolding(view: RefObject<MakeHandle | null>): Folding {
  const paper = useRef<HTMLDivElement>(null);
  const at = useRef<number>(FOLDS.done);
  const show = useCallback(
    (fold: number, seconds: number) => {
      at.current = Math.min(FOLDS.done, Math.max(0, fold));
      view.current?.filmAt(at.current, seconds);
      const own = paper.current;
      if (!own) return;
      // The words of the drawing go, and its lines are the 3D view's from the first moment on.
      own.style.opacity = String(foldedWords(at.current));
      own.toggleAttribute("data-folds", at.current > 0);
    },
    [view],
  );
  return useMemo(() => ({ paper, at, show }), [show]);
}

/**
 * The plan's drawing lies down and becomes the machine in 3D, and the other way round. `flat` says which of both the page shows: the other one folds
 * into it from wherever it is right then, so a second click turns it round. While something else plays the same film, such as the replay, it is `held`.
 * With `ready` off there is no 3D view to fold anything, and they change at once.
 */
export function useFold({ at, show }: Folding, { flat, held, ready, seconds }: { flat: boolean; held: boolean; ready: boolean; /** The moment of how the parts come in, which goes on meanwhile. */ seconds: () => number }) {
  const [was, setWas] = useState({ flat, held });
  const [moving, setMoving] = useState(false);
  if (was.flat !== flat || was.held !== held) {
    setWas({ flat, held });
    setMoving(!held && ready && !lessMotion());
  }
  // A layout effect, so a drawing that comes onto the page shows nothing of its own while it is still folded.
  useLayoutEffect(() => {
    if (held) return;
    const to = flat ? 0 : FOLDS.done;
    if (!moving) return show(to, seconds());
    show(at.current, seconds());
    let last = performance.now();
    let frame = requestAnimationFrame(function next(now) {
      // A page that was busy goes on from where it was, and doesn't leap.
      const step = (Math.min(50, Math.max(0, now - last)) / 1000) * QUICK;
      last = now;
      show(to > at.current ? Math.min(to, at.current + step) : Math.max(to, at.current - step), seconds());
      if (at.current === to) setMoving(false);
      else frame = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(frame);
  }, [flat, held, moving, ready, at, show, seconds]);
  return { /** The drawing is on the page, whole or on its way. */ drawn: flat || moving, moving };
}
