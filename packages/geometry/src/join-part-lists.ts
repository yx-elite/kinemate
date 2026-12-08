import type { PartsFile, TreeFile } from "@kinemate/schema";

/**
 * Joins the part lists of a file read piece by piece into one, as a whole read would have made
 * it: parts in the order of the tree, and each different shape listed once. A piece names its
 * shapes by its own document, so here each shape is named by its design in the tree instead, and a
 * design read in two pieces is listed once.
 */
export function joinPartLists(pieces: PartsFile[], tree: TreeFile): PartsFile {
  const node = new Map(tree.nodes.map((found, at) => [found.path, { design: found.design, at }]));
  const shapes: PartsFile["shapes"] = {};
  const parts: PartsFile["parts"] = [];
  pieces.forEach((piece, number) => {
    for (const part of piece.parts) {
      const key = node.get(part.path)?.design ?? `${number}:${part.shape}`;
      shapes[key] ??= piece.shapes[part.shape];
      parts.push({ ...part, shape: key });
    }
  });
  const order = (path: string) => node.get(path)?.at ?? Infinity;
  return {
    ...pieces[0],
    shapes,
    parts: parts.sort((a, b) => order(a.path) - order(b.path)),
    skipped: pieces.flatMap((piece) => piece.skipped).sort((a, b) => order(a.path) - order(b.path)),
  };
}
