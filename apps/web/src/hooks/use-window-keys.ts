import { useEffect, useEffectEvent } from "react";

/** Hears every key pressed on the page, wherever the focus is. For keys that are no shortcut of ours: those go through `useShortcut`. */
export function useWindowKeys(run: (event: KeyboardEvent) => void) {
  const onKey = useEffectEvent(run);
  useEffect(() => {
    const hear = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", hear);
    return () => window.removeEventListener("keydown", hear);
  }, []);
}
