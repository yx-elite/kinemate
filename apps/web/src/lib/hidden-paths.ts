import { above, isUnder, type TreeNode } from "@kinemate/schema";

/**
 * Parts that are hidden, by path, such as those a person hid in the 3D view or a tour hides in its film. A hidden
 * sub-assembly hides every part inside it, so no path in the list lies inside another.
 */
type Hidden = readonly string[];

/** `hidden` with the parts at `paths` hidden too. Each part is looked at once, so a row of 16,000 copies takes no longer than it must. */
export function hide(hidden: Hidden, paths: readonly string[]): string[] {
  const next = new Set(hidden);
  for (const path of paths) if (!isUnder(next, path)) next.add(path);
  // A sub-assembly hidden now takes in the parts inside it that were hidden before.
  for (const old of next) if (above(old).some((parent) => next.has(parent))) next.delete(old);
  return [...next];
}

/**
 * `hidden` with the parts at `paths` shown again, and every part inside them. A part inside a
 * hidden sub-assembly comes back alone: the sub-assembly makes way for the parts beside it, at
 * each level down to the part, and they stay hidden. `childrenOf` gives the paths right inside a
 * sub-assembly.
 */
export function show(hidden: Hidden, paths: readonly string[], childrenOf: (path: string) => readonly string[]): string[] {
  const showing = new Set(paths);
  // The same test as for hidden: a shown path takes every part inside it along.
  const next = new Set(hidden.filter((old) => !isUnder(showing, old)));
  /** The sub-assemblies on the way down to a part that comes back. */
  const toward = new Set(paths.flatMap(above));
  for (const path of paths) {
    const top = above(path).find((parent) => next.has(parent));
    if (top === undefined) continue;
    next.delete(top);
    for (const at = [top]; at.length > 0; ) {
      for (const child of childrenOf(at.pop()!)) {
        if (showing.has(child)) continue;
        if (toward.has(child)) at.push(child);
        else next.add(child);
      }
    }
  }
  return [...next];
}

/** The paths right inside each sub-assembly of a tree, for `show`. */
export function childrenIn(nodes: readonly Pick<TreeNode, "path" | "parent">[]): (path: string) => readonly string[] {
  const children = new Map<string, string[]>();
  for (const { path, parent } of nodes) {
    if (parent === null) continue;
    const list = children.get(parent);
    if (list) list.push(path);
    else children.set(parent, [path]);
  }
  return (path) => children.get(path) ?? [];
}

/** The same from the paths of the `parts` alone, where the tree isn't read. */
export function childrenOver(parts: readonly string[]): (path: string) => readonly string[] {
  const paths = new Set(parts.flatMap((path) => [path, ...above(path)]));
  return childrenIn([...paths].map((path) => ({ path, parent: above(path)[0] ?? null })));
}
