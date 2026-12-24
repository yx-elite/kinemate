import { useSyncExternalStore } from "react";

/** Whether the window matches a media query, kept up to date. `first` is what the first HTML guesses. */
export function useMedia(query: string, first: boolean): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => first,
  );
}
