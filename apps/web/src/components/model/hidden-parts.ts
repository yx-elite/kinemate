import type { TreeNode } from "@kinemate/schema";

/**
 * The parts one person hid in the 3D view, by path. A hidden sub-assembly hides every part inside
 * it, so no path in the list lies inside another.
 */
type Hidden = readonly string[];

/** The sub-assemblies `path` sits in, from the nearest up. */
export function above(path: string): string[] {
  const found: string[] = [];
  for (let at = path.lastIndexOf("/"); at > 0; at = path.lastIndexOf("/", at - 1)) found.push(path.slice(0, at));
  return found;
}

/** Whether `path` is `only` or a part inside it. */
export const within = (only: string, path: string) => path === only || path.startsWith(`${only}/`);

/**
 * The paths to leave out so that `only` shows alone, with every part inside it: at each level above
 * it, the sub-assemblies and parts beside the way down. `roots` are the paths at the top of the tree,
 * and `childrenOf` gives the paths right inside a sub-assembly.
 */
export function outside(only: string, roots: readonly string[], childrenOf: (path: string) => readonly string[]): string[] {
  const toward = new Set(above(only));
  const found: string[] = [];
  for (const at = [...roots]; at.length > 0; ) {
    const path = at.pop()!;
    if (toward.has(path)) at.push(...childrenOf(path));
    else if (path !== only) found.push(path);
  }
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

/** How many parts of the tree `hides`, with the parts inside hidden sub-assemblies. */
export const hiddenParts = (hides: (path: string) => boolean, nodes: TreeNode[]) => nodes.filter((node) => node.kind === "part" && hides(node.path)).length;

/**
 * What one person hid in the 3D view of one revision. `hidden` are the parts they hid by hand.
 * Two groups hide too: the fasteners, until `fasteners` is "shown", and the parts smaller than
 * `smaller` mm (0 for none). A part of a group stays shown when it sits at or inside a path of
 * `shown`, which they brought back one by one.
 */
export type Hiding = { hidden: string[]; shown: string[]; fasteners: "hidden" | "shown"; smaller: number };

/** What the groups are made of: the paths of the fasteners, and how big each part is, in mm. */
export type Groups = { fasteners: readonly string[]; sizes: ReadonlyMap<string, number> };

/** Nothing hidden by hand, and the fasteners hidden: how a revision first opens. */
const FIRST: Hiding = { hidden: [], shown: [], fasteners: "hidden", smaller: 0 };

/** Every part shown, the fasteners and the small parts too. */
export const NOTHING_HIDDEN: Hiding = { hidden: [], shown: [], fasteners: "shown", smaller: 0 };

const paths = (list: unknown) => (Array.isArray(list) ? list.filter((path): path is string => typeof path === "string") : []);

/** What a person hid, read back from where the browser keeps it. A plain list is what older Kinemates kept: the parts hidden by hand. Anything else is how a revision first opens. */
export function parseHidden(text: string | null): Hiding {
  try {
    const kept: unknown = JSON.parse(text ?? "null");
    if (Array.isArray(kept)) return { ...FIRST, hidden: paths(kept) };
    if (typeof kept !== "object" || kept === null) return FIRST;
    const { hidden, shown, fasteners, smaller } = kept as Record<string, unknown>;
    return {
      hidden: paths(hidden),
      shown: paths(shown),
      fasteners: fasteners === "shown" ? "shown" : "hidden",
      smaller: typeof smaller === "number" && Number.isFinite(smaller) && smaller > 0 ? smaller : 0,
    };
  } catch {
    return FIRST;
  }
}

/** The parts of each group that hide: every one, but those brought back. */
export function groupHidden({ shown, fasteners: state, smaller }: Hiding, { fasteners, sizes }: Groups): { fasteners: string[]; small: string[] } {
  const back = new Set(shown);
  const stays = (path: string) => back.size === 0 || !isHidden(back, path);
  const small: string[] = [];
  if (smaller > 0) for (const [path, size] of sizes) if (size < smaller && stays(path)) small.push(path);
  return { fasteners: state === "shown" ? [] : fasteners.filter(stays), small };
}

/** Every part that hides with a group, once. */
const allGrouped = (hiding: Hiding, groups: Groups) => {
  const { fasteners, small } = groupHidden(hiding, groups);
  return new Set([...fasteners, ...small]);
};

/**
 * `hiding` with the parts at `paths` shown again, with every part inside them. Parts of a group
 * among them come back one by one, and the group stays hidden.
 */
export function showIn(hiding: Hiding, paths: readonly string[], groups: Groups, childrenOf: (path: string) => readonly string[]): Hiding {
  /** The parts hidden with a group, and every sub-assembly with one inside. */
  const holding = new Set([...allGrouped(hiding, groups)].flatMap((path) => [path, ...above(path)]));
  return { ...hiding, hidden: show(hiding.hidden, paths, childrenOf), shown: [...hiding.shown, ...paths.filter((path) => holding.has(path))] };
}

/** `hiding` with the parts at `paths` hidden too. A part of a group brought back one by one goes back to its group. */
export function hideIn(hiding: Hiding, paths: readonly string[], groups: Groups): Hiding {
  const going = new Set(paths);
  const next = { ...hiding, shown: hiding.shown.filter((path) => !isHidden(going, path)) };
  const group = allGrouped(next, groups);
  return { ...next, hidden: hide(hiding.hidden, paths.filter((path) => !group.has(path))) };
}
