"use client";

import { type DependencyList, type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";

/** Where the chosen part sits in its track, in pixels, and whether the thumb glides there: not the first time. */
type Place = { left: number; top: number; width: number; height: number; glides: boolean };

/**
 * The raised layer that slides to the chosen part of a set of choices, such as a `Segmented` choice,
 * the theme in the profile menu or the pages on a 3D stage. `chosen` finds that part inside `track`,
 * such as "[data-checked]". Measure again when `deps` change, such as the value.
 *
 * Until the parts are measured, as in the page the helper sends, the chosen part is raised itself, so
 * nothing flashes; once `placed`, give the parts `segment-flat`. The thumb is put in place at once
 * the first time and glides after that. The track needs `relative isolate`.
 */
export function useThumb<T extends HTMLElement>(chosen: string, deps: DependencyList): { track: RefObject<T | null>; thumb: ReactNode; placed: boolean } {
  const track = useRef<T>(null);
  const [place, setPlace] = useState<Place>();
  useLayoutEffect(() => {
    const box = track.current;
    if (!box) return;
    // The watcher measures once as it starts, before the next picture, and again when the track changes size.
    const watch = new ResizeObserver(() => {
      const part = box.querySelector<HTMLElement>(chosen);
      setPlace((was) => {
        if (!part || part.offsetWidth === 0) return undefined;
        const next = { left: part.offsetLeft, top: part.offsetTop, width: part.offsetWidth, height: part.offsetHeight, glides: was !== undefined };
        return was && was.left === next.left && was.top === next.top && was.width === next.width && was.height === next.height && was.glides ? was : next;
      });
    });
    watch.observe(box);
    return () => watch.disconnect();
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  const thumb = place && (
    <span
      aria-hidden
      data-thumb
      style={{ width: place.width, height: place.height, transform: `translate(${place.left}px, ${place.top}px)`, transitionDuration: place.glides ? undefined : "0s" }}
      className="segment-thumb pointer-events-none absolute top-0 left-0 -z-10 p-0"
    />
  );
  return { track, thumb, placed: place !== undefined };
}
