import { useSyncExternalStore } from "react";

/** Whether the window is at least `width` wide, kept up to date. The first HTML guesses it is. */
export function useWindowFrom(width: number): boolean {
  const query = `(min-width: ${width}px)`;
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => true,
  );
}

/** From this width the 3D view has room between two docked panels. */
const ROOMY = 1080;

/** Whether the window has room for panels docked beside the 3D view. In a narrower one they all float. The first HTML guesses it has. */
export const useRoomy = () => useWindowFrom(ROOMY);
