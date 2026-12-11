import type { TreeNode } from "@kinemate/schema";
import { useMemo } from "react";
import { useKept } from "@/hooks/use-kept";
import { childrenIn, groupHidden, type Hiding, hiddenParts, hideIn, isHidden, NOTHING_HIDDEN, parseHidden, showIn } from "./hidden-parts";

/**
 * The parts this person hid in the 3D view of one revision, kept by this browser under `key`, and
 * ways to change them. Never saved to the workspace: nobody else sees them hidden. `nodes` is the
 * revision's tree: `toggle` leaves out a path it doesn't have. `fasteners` are the paths of its
 * fasteners, which hide as a group at first.
 */
export function useHiddenParts(key: string, nodes: TreeNode[], fasteners: readonly string[]) {
  const [kept, keep] = useKept(key);
  const hiding = useMemo(() => parseHidden(kept), [kept]);
  const group = useMemo(() => groupHidden(hiding, fasteners), [hiding, fasteners]);
  const has = useMemo(() => {
    const own = new Set(hiding.hidden);
    const grouped = new Set(group);
    return (path: string) => grouped.has(path) || isHidden(own, path);
  }, [hiding, group]);
  const hidden = useMemo(() => [...hiding.hidden, ...group], [hiding, group]);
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
    fasteners: group.length,
    /** Whether the fasteners show, as a group. */
    fastenersShown: hiding.fasteners === "shown",
    /** Hides the parts at `paths`, or shows them again when all of them are hidden. */
    toggle(paths: readonly string[]) {
      const found = paths.filter((path) => known.has(path));
      if (found.length) save(found.every(has) ? showIn(hiding, found, fasteners, childrenOf) : hideIn(hiding, found, fasteners));
    },
    /** Shows the fasteners as a group, or hides them again, every one. */
    showFasteners: (shown: boolean) => save({ ...hiding, shown: [], fasteners: shown ? "shown" : "hidden" }),
    showAll: () => save(NOTHING_HIDDEN),
  };
}
