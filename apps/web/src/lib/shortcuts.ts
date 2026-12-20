import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import { AGENT } from "./agent";

/** A key pressed together with ⌘ on a Mac, or Ctrl on Windows. */
export type Shortcut = { key: string; label: string };

/** Every shortcut that works anywhere in the app, in the order the Keyboard shortcuts dialog lists them. */
export const SHORTCUTS = {
  search: { key: "K", label: "Search" },
  settings: { key: ",", label: "Settings" },
} as const satisfies Record<string, Shortcut>;

/** The shortcuts of the desktop app's tabs, with their keys on a Mac and on Windows. The Keyboard shortcuts dialog lists them only there. */
export const TAB_SHORTCUTS: { label: string; keys: [mac: string, windows: string] }[] = [
  { label: "Close tab", keys: ["⌘W", "Ctrl+W"] },
  { label: "Next tab", keys: ["⌃Tab", "Ctrl+Tab"] },
  { label: "Previous tab", keys: ["⌃⇧Tab", "Ctrl+Shift+Tab"] },
  { label: "Pick a tab", keys: ["⌘1 to ⌘9", "Ctrl+1 to Ctrl+9"] },
];

/** Talks to the agent: only while the chat's bar is on screen, so it is not in the list above. */
export const VOICE_SHORTCUT: Shortcut = { key: "E", label: `Talk to ${AGENT}` };

const subscribeNever = () => () => {};

/** Whether a browser's user agent is Apple's, whose keyboards have ⌘. */
export const isAppleAgent = (agent: string) => /Mac|iPhone|iPad|iPod/i.test(agent);

/** Whether this is a Mac, so shortcuts show ⌘ instead of Ctrl. The first HTML guesses a Mac. */
export const useMac = () => useSyncExternalStore(subscribeNever, () => isAppleAgent(navigator.userAgent), () => true);

/** Whether this is Windows, so a terminal command is its own. The first HTML guesses not. */
export const useWindows = () => useSyncExternalStore(subscribeNever, () => navigator.userAgent.includes("Windows"), () => false);

/** "⌘K" on a Mac, "Ctrl+K" on Windows. */
export const keysOf = (shortcut: Shortcut, mac: boolean) => (mac ? `⌘${shortcut.key}` : `Ctrl+${shortcut.key}`);

/** The keys that open the card that saves a version, on a module's pages: "⌥⌘S" on a Mac, "Ctrl+Alt+S" on Windows. */
export const versionKeys = (mac: boolean) => (mac ? "⌥⌘S" : "Ctrl+Alt+S");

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
