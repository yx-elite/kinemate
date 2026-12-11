import type { TreeNode } from "@kinemate/schema";
import { useMemo } from "react";
import { useKept } from "@/hooks/use-kept";
import { childrenIn, groupHidden, type Groups, type Hiding, hiddenParts, hideIn, isHidden, NOTHING_HIDDEN, parseHidden, showIn } from "./hidden-parts";

/**
 * The parts this person hid in the 3D view of one revision, kept by this browser under `key`, and
 * ways to change them. Never saved to the workspace: nobody else sees them hidden. `nodes` is the
 * revision's tree: `toggle` leaves out a path it doesn't have. `groups` are its fasteners, which
 * hide as a group at first, and how big each part is, for the small parts.
 */
export function useHiddenParts(key: string, nodes: TreeNode[], groups: Groups) {
  const [kept, keep] = useKept(key);
  const hiding = useMemo(() => parseHidden(kept), [kept]);
  const group = useMemo(() => groupHidden(hiding, groups), [hiding, groups]);
  const grouped = useMemo(() => new Set([...group.fasteners, ...group.small]), [group]);
  const has = useMemo(() => {
    const own = new Set(hiding.hidden);
    return (path: string) => grouped.has(path) || isHidden(own, path);
  }, [hiding, grouped]);
  const hidden = useMemo(() => [...hiding.hidden, ...grouped], [hiding, grouped]);
  const known = useMemo(() => new Set(nodes.map((node) => node.path)), [nodes]);
  const childrenOf = useMemo(() => childrenIn(nodes), [nodes]);
  const count = useMemo(() => (hidden.length ? hiddenParts(has, nodes) : 0), [hidden, has, nodes]);
  const save = (next: Hiding) => keep(JSON.stringify(next));
  return {
    /** The paths the 3D view leaves out. */
    hidden,
    /** How many parts are hidden. */
    count,
    isHidden: has,
    /** How many fasteners hide as a group. */
    fasteners: group.fasteners.length,
    /** How many parts hide for being small. */
    small: group.small.length,
    /** The size in mm below which parts hide, or 0. */
    smaller: hiding.smaller,
    /** Whether the fasteners show, as a group. */
    fastenersShown: hiding.fasteners === "shown",
    /** Hides the parts at `paths`, or shows them again when all of them are hidden. */
    toggle(paths: readonly string[]) {
      const found = paths.filter((path) => known.has(path));
      if (found.length) save(found.every(has) ? showIn(hiding, found, groups, childrenOf) : hideIn(hiding, found, groups));
    },
    /** Shows the fasteners as a group, or hides them again, every one. */
    showFasteners: (shown: boolean) => save({ ...hiding, shown: [], fasteners: shown ? "shown" : "hidden" }),
    /** Hides every part smaller than `mm`, or none for 0. The parts brought back one by one hide again. */
    hideSmaller: (mm: number) => save({ ...hiding, shown: [], smaller: mm }),
    showAll: () => save(NOTHING_HIDDEN),
  };
}
