import { type FilmHiding, hiddenBy, type TreeNode } from "@kinemate/schema";
import { numberText } from "@kinemate/words";
import { hiddenParts } from "@/components/model/hidden-parts";
import { designName, type TreeIndex } from "@/components/model/tree-rows";

/** One row of a list of hidden parts: a part or sub-assembly, or all copies of one that are on the list. */
export type HiddenRow = { key: string; label: string; paths: string[]; /** How many parts it stands for, and that in short: "1,172" inside a sub-assembly, "×17" for copies. */ parts: number; amount: string; /** It shows again in this shot. */ shown?: true };

/** The rows for the parts at `paths`, one to a design. A part that the machine no longer has gets none. */
export function hiddenRows(index: TreeIndex, paths: readonly string[], shown?: true): HiddenRow[] {
  const byDesign = new Map<string, TreeNode[]>();
  for (const path of paths) {
    const node = index.nodes.get(path);
    if (!node) continue;
    const copies = byDesign.get(node.design);
    if (copies) copies.push(node);
    else byDesign.set(node.design, [node]);
  }
  return [...byDesign.values()].map((copies) => {
    const [first] = copies as [TreeNode];
    const parts = copies.reduce((sum, { path, kind }) => sum + (kind === "part" ? 1 : (index.inside.get(path) ?? 0)), 0);
    return {
      key: `${shown ? "shown" : "hidden"}:${first.path}`,
      label: copies.length > 1 ? designName(first.name) : first.name,
      paths: copies.map(({ path }) => path),
      parts,
      amount: copies.length > 1 ? `×${numberText(copies.length)}` : first.kind === "part" ? "" : numberText(parts),
      ...(shown && { shown }),
    };
  });
}

/** The ones that stand for the most parts first. */
export const largest = (rows: HiddenRow[]) => rows.toSorted((a, b) => b.parts - a.parts);

/** How many parts of the tree `nodes` a film hides. */
export const partsIn = (film: FilmHiding, nodes: TreeNode[]) => (film.hides.length > 0 ? hiddenParts(hiddenBy(film), nodes) : 0);
