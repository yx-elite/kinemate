import { useSyncExternalStore } from "react";

/** From this width the 3D view has room between two docked panels. */
const ROOMY_QUERY = "(min-width: 1080px)";

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(ROOMY_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** Whether the window has room for panels docked beside the 3D view. In a narrower one they all float. The first HTML guesses it has. */
export const useRoomy = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(ROOMY_QUERY).matches,
    () => true,
  );
