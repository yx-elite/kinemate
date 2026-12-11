import type { TreeNode } from "@kinemate/schema";
import { useMemo } from "react";
import { useKept } from "@/hooks/use-kept";
import { childrenIn, hiddenParts, hide, isHidden, parseHidden, show } from "./hidden-parts";

/**
 * The parts this person hid in the 3D view of one revision, kept by this browser under `key`, and
 * ways to change them. Never saved to the workspace: nobody else sees them hidden. `nodes` is the
 * revision's tree: `toggle` leaves out a path it doesn't have.
 */
export function useHiddenParts(key: string, nodes: TreeNode[]) {
  const [kept, keep] = useKept(key);
  const hidden = useMemo(() => parseHidden(kept), [kept]);
  const set = useMemo(() => new Set(hidden), [hidden]);
  const known = useMemo(() => new Set(nodes.map((node) => node.path)), [nodes]);
  const childrenOf = useMemo(() => childrenIn(nodes), [nodes]);
  const count = useMemo(() => hiddenParts(set, nodes), [set, nodes]);
  const has = (path: string) => isHidden(set, path);
  return {
    hidden,
    /** How many parts are hidden. */
    count,
    isHidden: has,
    /** Hides the parts at `paths`, or shows them again when all of them are hidden. */
    toggle(paths: readonly string[]) {
      const found = paths.filter((path) => known.has(path));
      if (found.length) keep(JSON.stringify(found.every(has) ? show(hidden, found, childrenOf) : hide(hidden, found)));
    },
    showAll: () => keep("[]"),
  };
}
