"use client";

import { type DependencyList, type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";

/** Where the chosen part sits in its track, in pixels, and whether the thumb glides there: not the first time. */
type Place = { left: number; top: number; width: number; height: number; glides: boolean };

/** Where each named thumb stood last, for the next page that draws it. Gone after a reload, so that never plays a slide. */
const lastPlaces = new Map<string, Place>();

/** Where a part stands in its track, also when a box between them, such as a row's own, is what it is placed in. */
function placeIn(track: HTMLElement, part: HTMLElement) {
  let [left, top] = [part.offsetLeft, part.offsetTop];
  for (let box = part.offsetParent; box instanceof HTMLElement && box !== track && track.contains(box); box = box.offsetParent) {
    left += box.offsetLeft;
    top += box.offsetTop;
  }
  return { left, top };
}

/**
 * The raised layer that slides to the chosen part of a set of choices, such as a `Segmented` choice,
 * the theme in the profile menu or the pages on a 3D stage. `chosen` finds that part inside `track`,
 * such as "[data-checked]". Measure again when `deps` change, such as the value.
 *
 * Until the parts are measured, as in the page the helper sends, the chosen part is raised itself, so
 * nothing flashes; once `placed`, give the parts `segment-flat`. The thumb is put in place at once
 * the first time and glides after that. The track needs `relative isolate`.
 *
 * `from` is for choices that are drawn anew with every page, such as the side panel's rows: the thumb
 * then starts where it stood on the page before, under that name, and glides to its new place.
 */
export function useThumb<T extends HTMLElement>(chosen: string, deps: DependencyList, from?: string): { track: RefObject<T | null>; thumb: ReactNode; placed: boolean } {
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
        const next = { ...placeIn(box, part), width: part.offsetWidth, height: part.offsetHeight, glides: was !== undefined };
        return was && was.left === next.left && was.top === next.top && was.width === next.width && was.height === next.height && was.glides ? was : next;
      });
    });
    watch.observe(box);
    return () => watch.disconnect();
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  const slid = useRef(false);
  const layer = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!from || !place) return;
    const before = lastPlaces.get(from);
    lastPlaces.set(from, place);
    if (slid.current) return;
    slid.current = true;
    if (!before || (before.left === place.left && before.top === place.top) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const at = ({ left, top, width, height }: Place) => ({ transform: `translate(${left}px, ${top}px)`, width: `${width}px`, height: `${height}px` });
    layer.current?.animate([at(before), at(place)], { duration: 380, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  }, [from, place]);
  const thumb = place && (
    <span
      ref={layer}
      aria-hidden
      data-thumb
      style={{ width: place.width, height: place.height, transform: `translate(${place.left}px, ${place.top}px)`, transitionDuration: place.glides ? undefined : "0s" }}
      className="segment-thumb pointer-events-none absolute top-0 left-0 -z-10 p-0"
    />
  );
  return { track, thumb, placed: place !== undefined };
}
