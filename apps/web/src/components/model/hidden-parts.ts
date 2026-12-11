import type { TreeNode } from "@kinemate/schema";

/**
 * The parts one person hid in the 3D view, by path. A hidden sub-assembly hides every part inside
 * it, so no path in the list lies inside another.
 */
type Hidden = readonly string[];

/** The sub-assemblies `path` sits in, from the nearest up. */
function above(path: string): string[] {
  const found: string[] = [];
  for (let at = path.lastIndexOf("/"); at > 0; at = path.lastIndexOf("/", at - 1)) found.push(path.slice(0, at));
  return found;
}


/** Whether the part at `path` is hidden: itself, or a sub-assembly it sits in. */
export const isHidden = (hidden: ReadonlySet<string>, path: string) => hidden.has(path) || above(path).some((parent) => hidden.has(parent));

/** `hidden` with the parts at `paths` hidden too. Each part is looked at once, so a row of 16,000 copies takes no longer than it must. */
export function hide(hidden: Hidden, paths: readonly string[]): string[] {
  const next = new Set(hidden);
  for (const path of paths) if (!isHidden(next, path)) next.add(path);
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
  const next = new Set(hidden.filter((old) => !isHidden(showing, old)));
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
export function childrenIn(nodes: TreeNode[]): (path: string) => readonly string[] {
  const children = new Map<string, string[]>();
  for (const { path, parent } of nodes) {
    if (parent === null) continue;
    const list = children.get(parent);
    if (list) list.push(path);
    else children.set(parent, [path]);
  }
  return (path) => children.get(path) ?? [];
}

/** How many parts of the tree are hidden, with the parts inside hidden sub-assemblies. */
export const hiddenParts = (hidden: ReadonlySet<string>, nodes: TreeNode[]) => (hidden.size ? nodes.filter((node) => node.kind === "part" && isHidden(hidden, node.path)).length : 0);

/** A kept list of hidden paths, read back. Anything else is no hidden parts. */
export function parseHidden(text: string | null): string[] {
  try {
    const kept: unknown = JSON.parse(text ?? "[]");
    return Array.isArray(kept) ? kept.filter((path): path is string => typeof path === "string") : [];
  } catch {
    return [];
  }
}
