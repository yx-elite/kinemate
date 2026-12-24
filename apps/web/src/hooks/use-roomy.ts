import { useMedia } from "./use-media";

/** Whether the window is at least `width` wide, kept up to date. The first HTML guesses it is. */
export const useWindowFrom = (width: number) => useMedia(`(min-width: ${width}px)`, true);

/** From this width the 3D view has room between two docked panels. */
const ROOMY = 1080;

/** Whether the window has room for panels docked beside the 3D view. In a narrower one they all float. The first HTML guesses it has. */
export const useRoomy = () => useWindowFrom(ROOMY);
