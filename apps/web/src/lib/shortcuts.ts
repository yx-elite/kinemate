import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import { AGENT } from "./agent";

/** Where a shortcut works. The shortcuts panel groups by it, and lists the groups of the page you are on first. */
export type Area = "everywhere" | "tabs" | "module" | "versions" | "view" | "parts" | "timeline" | "chat" | "tour";

/**
 * One shortcut. `keys` is written once for both systems: the keys you hold, then the key, joined by
 * "+", such as "mod+shift+z". "mod" is ⌘ on a Mac and Ctrl on Windows. Two ways to press it stand
 * side by side with a space between them, such as "left right". `windows` is only for a shortcut whose
 * keys differ there.
 */
export type Shortcut = { label: string; keys: string; windows?: string; area: Area; desktop?: boolean };

/** Every shortcut of the app, in the order the shortcuts panel lists them. A new one goes here, and shows in the panel by itself. */
export const SHORTCUTS = {
  shortcuts: { label: "Keyboard shortcuts", keys: "?", area: "everywhere" },
  search: { label: "Search", keys: "mod+k", area: "everywhere" },
  settings: { label: "Settings", keys: "mod+,", area: "everywhere" },
  sidePanel: { label: "Show or hide the side panel", keys: "mod+\\", area: "everywhere" },

  newTab: { label: "New tab", keys: "mod+t", area: "tabs", desktop: true },
  closeTab: { label: "Close tab", keys: "mod+w", area: "tabs", desktop: true },
  reopenTab: { label: "Reopen the closed tab", keys: "mod+shift+t", area: "tabs", desktop: true },
  reloadTab: { label: "Reload the tab", keys: "mod+r", area: "tabs", desktop: true },
  nextTab: { label: "Next tab", keys: "ctrl+tab", area: "tabs", desktop: true },
  previousTab: { label: "Previous tab", keys: "ctrl+shift+tab", area: "tabs", desktop: true },
  pickTab: { label: "Pick a tab", keys: "mod+1–9", area: "tabs", desktop: true },

  undo: { label: "Undo", keys: "mod+z", area: "module" },
  redo: { label: "Redo", keys: "mod+shift+z", windows: "mod+y", area: "module" },
  saveVersion: { label: "Save a version", keys: "mod+alt+s", area: "versions" },

  fit: { label: "Fit to screen", keys: "f", area: "view" },
  resetView: { label: "Reset view", keys: "0", area: "view" },
  lookFrom: { label: "Look from a side", keys: "1–6", area: "view" },
  savedView: { label: "Go to a saved view", keys: "shift+1–9", area: "view" },

  findPart: { label: "Find a part", keys: "mod+f", area: "parts" },
  hide: { label: "Hide or show the part", keys: "h", area: "parts" },
  showAll: { label: "Show every part", keys: "shift+h", area: "parts" },
  showOnly: { label: "Show only the part", keys: "i", area: "parts" },
  unselect: { label: "Clear the selection", keys: "esc", area: "parts" },

  play: { label: "Play or pause", keys: "space", area: "timeline" },
  cycleStart: { label: "Go to the start", keys: "home", area: "timeline" },
  stepBeside: { label: "Step before or after", keys: "left right", area: "timeline" },
  nudgeStep: { label: "Move the step or shot in time", keys: "shift+left shift+right", area: "timeline" },
  deleteStep: { label: "Delete the step or shot", keys: "del", area: "timeline" },
  splitShot: { label: "Split the shot at the playhead", keys: "mod+b", area: "timeline" },

  ask: { label: `Write to ${AGENT}`, keys: "/", area: "chat" },
  addToChat: { label: "Add the part to the chat", keys: "a", area: "chat" },
  talk: { label: `Talk to ${AGENT}`, keys: "mod+e", area: "chat" },
  send: { label: "Send", keys: "enter", area: "chat" },
  newLine: { label: "New line", keys: "shift+enter", area: "chat" },

  tour: { label: "Start or stop the tour", keys: "s", area: "tour" },
} as const satisfies Record<string, Shortcut>;

export type ShortcutId = keyof typeof SHORTCUTS;

/** The name of each group in the shortcuts panel. */
export const AREAS: Record<Area, string> = {
  everywhere: "Everywhere",
  tabs: "Tabs",
  module: "Module",
  versions: "Versions",
  view: "3D view",
  parts: "Parts",
  timeline: "Timeline",
  chat: `Chat with ${AGENT}`,
  tour: "Showcase tour",
};

/** The pages of a module, and the groups of shortcuts each one has, the ones you need most first. */
const PAGES = {
  overview: { name: "Overview", areas: ["versions"] },
  versions: { name: "Versions", areas: ["versions"] },
  model: { name: "Model", areas: ["view", "parts", "module", "versions", "tour"] },
  look: { name: "Look", areas: ["view", "parts", "module", "versions", "tour"] },
  motion: { name: "Motion", areas: ["timeline", "chat", "view", "parts", "module", "versions", "tour"] },
} as const satisfies Record<string, { name: string; areas: Area[] }>;

/** The page of a module an address shows, with its groups of shortcuts, or null on any other page. */
export function shortcutPage(pathname: string, search: string): { name: string; areas: readonly Area[] } | null {
  const page = /\/modules\/[^/]+(?:\/(model|versions))?\/?$/.exec(pathname)?.[1];
  if (page === undefined) return /\/modules\/[^/]+\/?$/.test(pathname) ? PAGES.overview : null;
  if (page === "versions") return PAGES.versions;
  const view = new URLSearchParams(search).get("view");
  return PAGES[view === "look" || view === "motion" ? view : "model"];
}

/** The shortcuts of one group, those of the desktop app's tabs only there. */
export const shortcutsOf = (area: Area, desktop: boolean) =>
  (Object.keys(SHORTCUTS) as ShortcutId[]).filter((id) => {
    const shortcut: Shortcut = SHORTCUTS[id];
    return shortcut.area === area && (desktop || !shortcut.desktop);
  });

/** A shortcut's keys on this system, as the registry writes them. */
export function keysOf(id: ShortcutId, mac: boolean) {
  const shortcut: Shortcut = SHORTCUTS[id];
  return mac ? shortcut.keys : (shortcut.windows ?? shortcut.keys);
}

/** The keys you hold, in Apple's order: ⌃ ⌥ ⇧ ⌘. Windows keeps the order they are written in. */
const HELD = ["ctrl", "alt", "shift", "mod"];
const MAC_SIGNS: Record<string, string> = { ctrl: "⌃", alt: "⌥", shift: "⇧", mod: "⌘", enter: "↵", del: "⌫" };
const SIGNS: Record<string, string> = { left: "←", right: "→", up: "↑", down: "↓" };
const WORDS: Record<string, string> = { mod: "Ctrl", ctrl: "Ctrl", alt: "Alt", shift: "Shift", enter: "Enter", del: "Del", esc: "Esc", space: "Space", tab: "Tab", home: "Home", click: "Click" };

/** One key as it shows: a sign (drawn as an icon, named by `name`) or a word or letter. */
export type KeyPart = { name: string; sign?: string; text: string };

/**
 * The parts of written keys as this system shows them, one list for each way to press the shortcut.
 * A Mac shows signs in Apple's order ("⇧⌘Z"); Windows shows words, which `<Keys>` joins with "+".
 */
export function keyParts(keys: string, mac: boolean): KeyPart[][] {
  return keys.split(" ").map((way) => {
    const names = way.split("+");
    const ordered = mac ? [...names.filter((name) => HELD.includes(name)).sort((a, b) => HELD.indexOf(a) - HELD.indexOf(b)), ...names.filter((name) => !HELD.includes(name))] : names;
    return ordered.map((name) => {
      const sign = SIGNS[name] ?? (mac ? MAC_SIGNS[name] : undefined);
      return { name, sign, text: sign ?? WORDS[name] ?? (name.length === 1 ? name.toUpperCase() : name) };
    });
  });
}

/** Written keys as plain words, for a toast, a title or a screen reader: "⌥⌘S" on a Mac, "Ctrl+Alt+S" on Windows. */
export const keyText = (keys: string, mac: boolean) =>
  keyParts(keys, mac)
    .map((way) => way.map((part) => part.text).join(mac ? "" : "+"))
    .join(" ");

/** A shortcut's keys as plain words on this system. */
export const shortcutText = (id: ShortcutId, mac: boolean) => keyText(keysOf(id, mac), mac);

const ARIA: Record<string, string> = { ctrl: "Control", alt: "Alt", shift: "Shift", esc: "Escape", space: "Space", del: "Delete", enter: "Enter", home: "Home", left: "ArrowLeft", right: "ArrowRight" };

/** Written keys as `aria-keyshortcuts` names them: "Meta+Shift+Z" on a Mac, "Control+Y" on Windows. */
export const ariaKeys = (keys: string, mac: boolean) =>
  keys
    .split(" ")
    .map((way) =>
      way
        .split("+")
        .map((name) => (name === "mod" ? (mac ? "Meta" : "Control") : (ARIA[name] ?? (name.length === 1 ? name.toUpperCase() : name))))
        .join("+"),
    )
    .join(" ");

const subscribeNever = () => () => {};

/** Whether a browser's user agent is Apple's, whose keyboards have ⌘. */
export const isAppleAgent = (agent: string) => /Mac|iPhone|iPad|iPod/i.test(agent);

/** Whether this is a Mac, so shortcuts show ⌘ instead of Ctrl. The first HTML guesses a Mac. */
export const useMac = () => useSyncExternalStore(subscribeNever, () => isAppleAgent(navigator.userAgent), () => true);

/** Whether this is Windows, so a terminal command is its own. The first HTML guesses not. */
export const useWindows = () => useSyncExternalStore(subscribeNever, () => navigator.userAgent.includes("Windows"), () => false);

/** Inputs that hold no text, such as the hidden input of a radio: keys pressed there are the page's. */
const NOT_TEXT = ["radio", "checkbox", "range", "button", "submit", "reset", "color", "file"];

/** Whether a key pressed in `target` is typing, which keeps its own undo and its own digits. */
export const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || (target instanceof HTMLInputElement && !NOT_TEXT.includes(target.type)));

/** Whether a menu or dialog is open: it takes the keys for itself, Escape too, which closes it first. */
export const menuOpen = () => document.querySelector('[role="dialog"], [role="menu"]') !== null;

/** What `KeyboardEvent.key` says for a key the registry names by a word. */
const EVENT_KEYS: Record<string, string> = { esc: "escape", space: " ", del: "delete", left: "arrowleft", right: "arrowright", up: "arrowup", down: "arrowdown" };

/** Whether a key press is one way to press written keys, such as "mod+shift+t". ⌘ and Ctrl both count as "mod", on every system. */
export function pressed(event: KeyboardEvent, way: string) {
  const names = way.split("+");
  const key = names[names.length - 1];
  const held = (name: string) => names.includes(name);
  if (held("mod") !== (event.metaKey || event.ctrlKey) || held("alt") !== event.altKey) return false;
  // A sign such as "?" needs Shift on some keyboards and not on others.
  if (/^[a-z0-9]$|^.{2,}$/.test(key) && held("shift") !== event.shiftKey) return false;
  return event.key.toLowerCase() === (EVENT_KEYS[key] ?? key);
}

/**
 * Runs `run` when the shortcut is pressed, while `on`. A shortcut with ⌘ or Ctrl works wherever the
 * focus is. One without, such as "?", never while you type in a field, nor while a menu or dialog is
 * open, which takes the keys.
 */
export function useShortcut(id: ShortcutId, run: () => void, on = true) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const shortcut: Shortcut = SHORTCUTS[id];
    const ways = [...shortcut.keys.split(" "), ...(shortcut.windows?.split(" ") ?? [])];
    if (event.defaultPrevented || !ways.some((way) => pressed(event, way))) return;
    if (!(event.metaKey || event.ctrlKey) && (typing(event.target) || menuOpen())) return;
    // A focused button takes Space for itself.
    if (event.key === " " && event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    run();
  });
  useEffect(() => {
    if (!on) return;
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [on]);
}

const watchers = new Set<() => void>();
let panelOpen = false;

/** Opens or shuts the shortcuts panel, from anywhere: the "?" key, your menu and Search. */
export function showShortcuts(open: boolean) {
  panelOpen = open;
  watchers.forEach((watcher) => watcher());
}

const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};

/** Whether the shortcuts panel is open. */
export const useShortcutsOpen = () => useSyncExternalStore(watch, () => panelOpen, () => false);
