import { useMemo, useSyncExternalStore } from "react";

/** The parts tree card on a desk: how wide it may be. */
export const TREE_WIDTH = { least: 240, start: 288, most: 640 };
/** How the card looks: its width, and whether it is folded down to its title. */
export type TreeLook = { width: number; shut: boolean };

const KEPT = "km-parts-tree";
const watchers = new Set<() => void>();
/** The look while storage is off or full, so the card still works until the page goes. */
let unsaved: string | null = null;

function read() {
  try {
    return unsaved ?? localStorage.getItem(KEPT);
  } catch {
    return unsaved;
  }
}

function write(text: string) {
  try {
    localStorage.setItem(KEPT, text);
    unsaved = null;
  } catch {
    unsaved = text;
  }
  for (const tell of watchers) tell();
}

function watch(onChange: () => void) {
  watchers.add(onChange);
  // Another tab of this browser changed the card.
  window.addEventListener("storage", onChange);
  return () => {
    watchers.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

const sized = (width: unknown) => Math.min(TREE_WIDTH.most, Math.max(TREE_WIDTH.least, Math.round(Number(width)) || TREE_WIDTH.start));

function parsed(text: string | null): TreeLook {
  try {
    const kept = JSON.parse(text ?? "{}") as Partial<TreeLook>;
    return { width: sized(kept.width), shut: kept.shut === true };
  } catch {
    return { width: TREE_WIDTH.start, shut: false };
  }
}

/**
 * How you left the parts tree card on this browser, and a way to change it. Everything that uses
 * it sees the same look: the card itself, and the 3D view that frames the model beside it. The
 * first HTML shows the card as new.
 */
export function useTreeLook(): [TreeLook, (next: Partial<TreeLook>) => void] {
  const kept = useSyncExternalStore(watch, read, () => null);
  const look = useMemo(() => parsed(kept), [kept]);
  return [look, (next) => write(JSON.stringify({ ...look, ...next, width: sized(next.width ?? look.width) }))];
}
