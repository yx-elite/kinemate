import { useEffect, useEffectEvent, useSyncExternalStore } from "react";

/** A key pressed together with ⌘ on a Mac, or Ctrl on Windows. */
type Shortcut = { key: string; label: string };

/** Every shortcut that works anywhere in the app, in the order the Keyboard shortcuts dialog lists them. */
export const SHORTCUTS = {
  search: { key: "K", label: "Search" },
  settings: { key: ",", label: "Settings" },
} as const satisfies Record<string, Shortcut>;

const subscribeNever = () => () => {};

/** Whether a browser's user agent is Apple's, whose keyboards have ⌘. */
export const isAppleAgent = (agent: string) => /Mac|iPhone|iPad|iPod/i.test(agent);

/** Whether this is a Mac, so shortcuts show ⌘ instead of Ctrl. The first HTML guesses a Mac. */
export const useMac = () => useSyncExternalStore(subscribeNever, () => isAppleAgent(navigator.userAgent), () => true);

/** "⌘K" on a Mac, "Ctrl+K" on Windows. */
export const keysOf = (shortcut: Shortcut, mac: boolean) => (mac ? `⌘${shortcut.key}` : `Ctrl+${shortcut.key}`);

/** Runs `run` when the shortcut is pressed, wherever the focus is. */
export function useShortcut(shortcut: Shortcut, run: () => void) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== shortcut.key.toLowerCase()) return;
    event.preventDefault();
    run();
  });
  useEffect(() => {
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
