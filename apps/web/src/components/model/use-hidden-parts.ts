import { above, isUnder, type TreeNode } from "@kinemate/schema";
import { useEffect, useMemo, useState } from "react";
import { useKept } from "@/hooks/use-kept";
import { childrenIn } from "@/lib/hidden-paths";
import { outermost, samePaths } from "./selection";
import type { History } from "./use-history";
import { groupHidden, type Groups, type Hiding, hiddenParts, hideIn, NOTHING_HIDDEN, outside, parseHidden, showIn } from "./hidden-parts";

const NO_PATHS: readonly string[] = [];

/**
 * The parts this person hid in the 3D view of one revision, kept by this browser under `key`, and
 * ways to change them. Never saved to the workspace: nobody else sees them hidden. `nodes` is the
 * revision's tree: `toggle` leaves out a path it doesn't have. `groups` are its fasteners, which
 * hide as a group at first, and how big each part is, for the small parts.
 *
 * **Show only** some parts or sub-assemblies leaves out everything beside them for a while, and keeps what
 * you hid: the parts hidden inside them stay hidden, and the rest comes back as it was when it ends.
 * It is not kept, so a reload or another revision shows everything again. Showing a part outside them
 * ends it, and so does Show all.
 *
 * Every change goes into `history` as a personal step, so undo takes it back, also in a window that
 * doesn't build. Each click or key is a step of its own, however quick; only a drag of the size
 * slider joins into one.
 */
export function useHiddenParts(key: string, nodes: TreeNode[], groups: Groups, history: History) {
  const [kept, keep] = useKept(key);
  const [isolated, isolate] = useState<{ key: string; paths: readonly string[] } | null>(null);
  const hiding = useMemo(() => parseHidden(kept), [kept]);
  const group = useMemo(() => groupHidden(hiding, groups), [hiding, groups]);
  const grouped = useMemo(() => new Set([...group.fasteners, ...group.small]), [group]);
  /** Whether a part is hidden as you left it, before any Show only. */
  const asLeft = useMemo(() => {
    const own = new Set(hiding.hidden);
    return (path: string) => grouped.has(path) || isUnder(own, path);
  }, [hiding, grouped]);
  const known = useMemo(() => new Set(nodes.map((node) => node.path)), [nodes]);
  const roots = useMemo(() => nodes.filter((node) => node.parent === null).map((node) => node.path), [nodes]);
  const childrenOf = useMemo(() => childrenIn(nodes), [nodes]);
  const only = isolated?.key === key && isolated.paths.every((path) => known.has(path)) ? isolated.paths : null;
  const { hidden, has } = useMemo(() => {
    const yours = [...hiding.hidden, ...grouped];
    if (only === null) return { hidden: yours, has: asLeft };
    // The sub-assemblies above them show, as they are inside those.
    const route = new Set(only.flatMap(above));
    const own = new Set(only);
    return {
      hidden: [...outside(only, roots, childrenOf), ...yours.filter((path) => isUnder(own, path))],
      has: (path: string) => (isUnder(own, path) ? asLeft(path) : !route.has(path)),
    };
  }, [hiding, grouped, asLeft, only, roots, childrenOf]);
  const count = useMemo(() => (hidden.length ? hiddenParts(has, nodes) : 0), [hidden, has, nodes]);
  /** What you hid and what shows alone, as one value for undo. */
  type Shown = { key: string; hiding: string; isolated: typeof isolated };
  const now: Shown = { key, hiding: JSON.stringify(hiding), isolated: only === null ? null : { key, paths: only } };
  /** Puts `next` in place: the hidden parts kept by this browser, and Show only. */
  const put = (next: Shown) => {
    if (next.key !== key) return;
    if (next.hiding !== now.hiding) keep(next.hiding);
    isolate(next.isolated);
  };
  /** Changes what you hid, Show only, or both, as one step to undo. A `drag` joins the changes just before it. */
  const change = ({ hiding: next = hiding, isolated: single = now.isolated }: { hiding?: Hiding; isolated?: typeof isolated }, { drag = false } = {}) => {
    const after: Shown = { key, hiding: JSON.stringify(next), isolated: single };
    if (after.hiding === now.hiding && samePaths(after.isolated?.paths ?? [], now.isolated?.paths ?? [])) return;
    history.record("hiding", now, after, { personal: true, alone: !drag });
    put(after);
  };
  // Another STEP file came on the stage: the steps of the one before wait until it is back.
  const [stood, setStood] = useState(key);
  if (stood !== key) {
    setStood(key);
    // Show only as it was left, also while the tree isn't read yet.
    history.found("hiding", { ...now, isolated: isolated?.key === key ? isolated : null } satisfies Shown);
  }
  // Undo and redo put it back the same way, without counting as a change.
  useEffect(() => history.follow("hiding", (value) => put(value as Shown)));
  return {
    /** The paths the 3D view leaves out. */
    hidden,
    /** How many parts are hidden, also by Show only. */
    count,
    isHidden: has,
    /** The parts and sub-assemblies that show alone, or null. */
    only,
    /** How many fasteners hide as a group. */
    fasteners: group.fasteners.length,
    /** The fasteners while they hide as a group, with those you brought back one by one for yourself: a film hides them all. */
    fastenerGroup: hiding.fasteners === "shown" ? NO_PATHS : groups.fasteners,
    /** How many parts hide for being small. */
    small: group.small.length,
    /** What lies right under a sub-assembly, by its path. */
    childrenOf,
    /** The size in mm below which parts hide, or 0. */
    smaller: hiding.smaller,
    /** Hides the parts at `paths`, or shows them again when all of them are hidden. A path outside Show only ends it. */
    toggle(paths: readonly string[]) {
      const found = paths.filter((path) => known.has(path));
      if (!found.length) return;
      const showing = found.every(has);
      const alone = only && new Set(only);
      const ends = alone !== null && !found.every((path) => isUnder(alone, path));
      change({ hiding: showing ? showIn(hiding, found, groups, childrenOf) : hideIn(hiding, found, groups), ...(ends && { isolated: null }) });
    },
    /** Shows only the parts and sub-assemblies at `paths`, and themselves even if they were hidden, or ends Show only for null. */
    showOnly(paths: readonly string[] | null) {
      if (paths === null) return change({ isolated: null });
      const found = outermost(paths.filter((path) => known.has(path)));
      if (!found.length) return;
      const back = found.filter(asLeft);
      change({ hiding: back.length ? showIn(hiding, back, groups, childrenOf) : hiding, isolated: { key, paths: found } });
    },
    /** Shows the fasteners as a group, or hides them again, every one. */
    showFasteners: (shown: boolean) => change({ hiding: { ...hiding, shown: [], fasteners: shown ? "shown" : "hidden" } }),
    /** Hides every part smaller than `mm`, or none for 0. The parts brought back one by one hide again. */
    hideSmaller: (mm: number) => change({ hiding: { ...hiding, shown: [], smaller: mm } }, { drag: true }),
    showAll: () => change({ hiding: NOTHING_HIDDEN, isolated: null }),
  };
}

export type HiddenParts = ReturnType<typeof useHiddenParts>;

/**
 * What the parts tree and its foot show as hidden, and how you change it: what you hid for yourself, or while the
 * stage shows a tour's film what that leaves out (`useFilmHiding`), which someone who only watches can't change.
 */
export type ShownHiding = Pick<HiddenParts, "count" | "isHidden" | "only" | "showOnly" | "fasteners" | "showFasteners"> &
  Partial<Pick<HiddenParts, "toggle" | "showAll">> & {
    /** Whether a part or sub-assembly stands on the list of what is hidden itself, for the search with no words. As `isHidden` when left out. */
    isListed?: (path: string) => boolean;
    /** What Show all says it does, where that is not all there is to show. */
    showAllName?: string;
  };
