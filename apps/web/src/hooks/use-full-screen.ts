import { type RefObject, useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  document.addEventListener("fullscreenchange", onChange);
  return () => document.removeEventListener("fullscreenchange", onChange);
}

/** Whether something fills the whole screen now, and the way to fill it with `box`, or with the whole page, and back. A refused request changes nothing. */
export function useFullScreen(box?: RefObject<HTMLElement | null>) {
  const full = useSyncExternalStore(subscribe, () => document.fullscreenElement !== null, () => false);
  const toggle = () => void (document.fullscreenElement ? document.exitFullscreen() : (box ? box.current : document.documentElement)?.requestFullscreen())?.catch(() => undefined);
  return { full, toggle };
}
