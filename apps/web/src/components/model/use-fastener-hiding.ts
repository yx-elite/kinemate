import type { TreeNode } from "@kinemate/schema";
import { useMemo } from "react";
import { useHiddenParts } from "./use-hidden-parts";
import { useHistory } from "./use-history";

const NO_SIZES: ReadonlyMap<string, number> = new Map();

/**
 * The fasteners of a stage with no parts tree, such as the Design page's: hidden as a group at first, shown and hidden by
 * the same foot as on the Model page, and kept by this browser under `key` in the same way. Each of `paths` is one
 * fastener. Hidden is only how you look at the machine: every list, drawing, check and file still has them.
 */
export function useFastenerHiding(key: string, paths: readonly string[]) {
  const nodes = useMemo(() => paths.map((path): TreeNode => ({ path, name: path, parent: null, design: path, kind: "part" })), [paths]);
  const groups = useMemo(() => ({ fasteners: paths, sizes: NO_SIZES }), [paths]);
  return useHiddenParts(key, nodes, groups, useHistory(true));
}
