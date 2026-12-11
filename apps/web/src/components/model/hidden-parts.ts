import type { TreeNode } from "@kinemate/schema";

/**
 * The parts one person hid in the 3D view, by path. A hidden sub-assembly hides every part inside
 * it, so no path in the list lies inside another.
 */
export type Hidden = readonly string[];

/** The sub-assemblies `path` sits in, from the nearest up. */
function above(path: string): string[] {
  const found: string[] = [];
  for (let at = path.lastIndexOf("/"); at > 0; at = path.lastIndexOf("/", at - 1)) found.push(path.slice(0, at));
  return found;
}

const inside = (path: string, of: string) => path.startsWith(`${of}/`);

/** Whether the part at `path` is hidden: itself, or a sub-assembly it sits in. */
export const isHidden = (hidden: ReadonlySet<string>, path: string) => hidden.has(path) || above(path).some((parent) => hidden.has(parent));

/** `hidden` with the parts at `paths` hidden too. */
export function hide(hidden: Hidden, paths: readonly string[]): string[] {
  const next = new Set(hidden);
  for (const path of paths) {
    if (isHidden(next, path)) continue;
    for (const old of next) if (inside(old, path)) next.delete(old);
    next.add(path);
  }
  return [...next];
}

/**
 * `hidden` with the parts at `paths` shown again, and every part inside them. A part inside a
 * hidden sub-assembly comes back alone: the sub-assembly makes way for the parts beside it, at
 * each level down to the part, and they stay hidden. `childrenOf` gives the paths right inside a
 * sub-assembly.
 */
export function show(hidden: Hidden, paths: readonly string[], childrenOf: (path: string) => readonly string[]): string[] {
  const next = new Set(hidden);
  for (const path of paths) {
    for (const old of next) if (old === path || inside(old, path)) next.delete(old);
    const top = above(path).find((parent) => next.has(parent));
    if (top === undefined) continue;
    next.delete(top);
    for (let at = top; at !== path; ) {
      const children = childrenOf(at);
      const toward = children.find((child) => child === path || inside(path, child));
      if (toward === undefined) break;
      for (const child of children) if (child !== toward) next.add(child);
      at = toward;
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
