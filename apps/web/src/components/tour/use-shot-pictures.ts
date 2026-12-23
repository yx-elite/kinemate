"use client";

import { useEffect, useEffectEvent, useState, useSyncExternalStore } from "react";
import { whenQuiet } from "./quiet";

/** A shot's picture: as its camera starts, or as it ends. */
export type PictureEnd = "start" | "end";

/** How many pictures are kept, so Undo brings one back without drawing it again. */
const KEPT = 200;

type Wanted = { key: string; draw: () => string | undefined };

/**
 * The pictures of the shots, each drawn once and one at a time, when it hardly shows on the page. A place
 * (a shot's start or end) shows what was last drawn for it until its new picture is there. `soon` runs
 * the next one's drawing when it may go.
 */
export function pictureStore(soon: (run: () => void) => () => void = (run) => whenQuiet(run, { alsoMoving: true })) {
  const shown = new Map<string, string>();
  const drawn = new Map<string, string>();
  const wanted = new Map<string, Wanted>();
  const watchers = new Set<() => void>();
  let stop: (() => void) | undefined;
  const put = (place: string, picture: string) => {
    if (shown.get(place) === picture) return;
    shown.set(place, picture);
    for (const watcher of watchers) watcher();
  };
  const next = () => {
    if (stop || wanted.size === 0) return;
    stop = soon(() => {
      stop = undefined;
      const [place, { key, draw }] = [...wanted][0] ?? ["", { key: "", draw: () => undefined }];
      wanted.delete(place);
      const picture = place ? (drawn.get(key) ?? draw()) : undefined;
      if (picture) {
        drawn.delete(key);
        drawn.set(key, picture);
        if (drawn.size > KEPT) drawn.delete(drawn.keys().next().value!);
        put(place, picture);
      }
      next();
    });
  };
  return {
    watch(watcher: () => void) {
      watchers.add(watcher);
      return () => void watchers.delete(watcher);
    },
    of: (place: string) => shown.get(place),
    /** Asks for the picture `key` at `place`, before all others when `first`. Gives a way to no longer want it. */
    want(place: string, key: string, draw: () => string | undefined, first: boolean) {
      const known = drawn.get(key);
      if (known) {
        wanted.delete(place);
        put(place, known);
        return () => {};
      }
      const mine = { key, draw };
      const others = first ? [...wanted].filter(([other]) => other !== place) : [];
      if (first) wanted.clear();
      wanted.set(place, mine);
      for (const [other, one] of others) wanted.set(other, one);
      next();
      return () => void (wanted.get(place) === mine && wanted.delete(place));
    },
    stop() {
      stop?.();
      stop = undefined;
      wanted.clear();
    },
  };
}

export type ShotPictures = ReturnType<typeof pictureStore>;

/** The store of the shots' pictures, one for as long as the page shows. */
export function useShotPictures(): ShotPictures {
  const [store] = useState(() => pictureStore());
  useEffect(() => () => store.stop(), [store]);
  return store;
}

/** The picture at `place`, and has it drawn as `key` says when that is another one than it shows, before all others when `first`. No key draws nothing. */
export function useShotPicture(store: ShotPictures, place: string, key: string | null, draw: () => string | undefined, first = false): string | undefined {
  const picture = useSyncExternalStore(
    store.watch,
    () => store.of(place),
    () => undefined,
  );
  const take = useEffectEvent(draw);
  useEffect(() => (key === null ? undefined : store.want(place, key, () => take(), first)), [store, place, key, first]);
  return picture;
}
