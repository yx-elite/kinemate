import type { MenuEntry } from "./part-menu";

/**
 * The rows of a menu while it is open: the ones it opened with, each as it is now. A row that comes
 * while you point at the menu, such as "Add to chat" once the 3D model has loaded, waits for the next
 * time it opens: it would push the rows under it down, and your click would land on another one. A
 * row that is no longer there stays in its place, switched off.
 */
export function steadyRows(opened: MenuEntry[], now: MenuEntry[]): MenuEntry[] {
  if (now.length === opened.length) return now;
  return opened.map((row) => (row === "line" ? row : (now.find((each) => each !== "line" && each.label === row.label) ?? { ...row, disabled: true })));
}
