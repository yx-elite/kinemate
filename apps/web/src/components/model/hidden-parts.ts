import { above, isUnder, type TreeNode } from "@kinemate/schema";
import { hide, show } from "@/lib/hidden-paths";

/**
 * The paths to leave out so that the parts at `only` show alone, with every part inside them: at each level above
 * them, the sub-assemblies and parts beside the way down. None of `only` is inside another. `roots` are the paths at the top of the tree,
 * and `childrenOf` gives the paths right inside a sub-assembly.
 */
export function outside(only: readonly string[], roots: readonly string[], childrenOf: (path: string) => readonly string[]): string[] {
  const own = new Set(only);
  const toward = new Set(only.flatMap(above));
  const found: string[] = [];
  for (const at = [...roots]; at.length > 0; ) {
    const path = at.pop()!;
    if (toward.has(path)) at.push(...childrenOf(path));
    else if (!own.has(path)) found.push(path);
  }
  return found;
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
  const stays = (path: string) => back.size === 0 || !isUnder(back, path);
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
  const next = { ...hiding, shown: hiding.shown.filter((path) => !isUnder(going, path)) };
  const group = allGrouped(next, groups);
  return { ...next, hidden: hide(hiding.hidden, paths.filter((path) => !group.has(path))) };
}
