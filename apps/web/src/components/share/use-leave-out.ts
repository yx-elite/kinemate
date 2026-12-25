import { filmHides, type LeaveOut, type SharePreview, TreeFile, type TreeNode } from "@kinemate/schema";
import { useEffect, useMemo, useState } from "react";
import { indexTree } from "@/components/model/tree-rows";
import { hiddenRows, largest, partsIn } from "@/components/tour/hidden-rows";
import { useKept } from "@/hooks/use-kept";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";

/** Which parts stay out of the HTML file: none, those the main tour hides in the whole tour, or those you hid for yourself. */
export type LeaveOutChoice = "nothing" | "tour" | "mine";

const NO_PATHS: readonly string[] = [];

/**
 * Which parts you leave out of this module's HTML file. This browser keeps it for each module, as it keeps the parts
 * you hid (`hid`): the choice for one machine says nothing about another. Until you choose, and once nothing is
 * hidden any more, it is the main tour's parts, so what you hid only while working goes along unless you say so.
 */
export function useLeaveOut(workspaceId: string, moduleId: string, hid: readonly string[]) {
  const [kept, choose] = useKept(`km-leave-out:${workspaceId}/${moduleId}`);
  const chosen: LeaveOutChoice = kept === "nothing" || (kept === "mine" && hid.length > 0) ? kept : "tour";
  const asks: LeaveOut = chosen === "tour" ? "tour" : chosen === "mine" ? [...hid] : [];
  return { chosen, asks, choose: (next: LeaveOutChoice) => choose(next) };
}

/** What a list of hidden paths, `hides`, leaves out: its parts, largest first, and how many. Without the tree there are no names and no count, but it still leaves out what it does. */
export function leftOutOf(nodes: TreeNode[] | undefined, hides: readonly string[]) {
  if (!nodes) return { rows: [], count: undefined, any: hides.length > 0 };
  const count = partsIn(filmHides({ hides }), nodes);
  return { rows: largest(hiddenRows(indexTree(nodes), hides)), count, any: count > 0 };
}

/** What each choice leaves out of the machine in `preview`, by the names in its own STEP file: the parts, largest first, and how many. */
export function useLeftOut(workspaceId: string, moduleId: string, preview: SharePreview | undefined, hid: readonly string[]) {
  const revision = preview?.film.revision;
  const [tree, setTree] = useState<{ revision: string; nodes: TreeNode[] }>();
  useEffect(() => {
    if (!revision) return;
    const done = new AbortController();
    api.get(moduleApi(workspaceId, moduleId, `revisions/${revision}/tree`), TreeFile.nullable(), done.signal).then(
      (file) => file && !done.signal.aborted && setTree({ revision, nodes: file.nodes }),
      // Without the names the window still works: only the list under the choice is missing.
      () => undefined,
    );
    return () => done.abort();
  }, [workspaceId, moduleId, revision]);
  const nodes = tree && tree.revision === revision ? tree.nodes : undefined;
  const inTour = preview?.film.tours[0]?.hides ?? NO_PATHS;
  const tour = useMemo(() => leftOutOf(nodes, inTour), [nodes, inTour]);
  const mine = useMemo(() => leftOutOf(nodes, hid), [nodes, hid]);
  return { tour, mine };
}
