import { isUnder, type MaterialChoice, type TreeNode } from "@kinemate/schema";

/**
 * Copies of one part or sub-assembly, as the parts tree knows them: the paths that share a
 * `design`, anywhere in the machine. The 3D view draws every copy of a part with one shape, so
 * they always show one material, and the Materials tab treats them as one part.
 */
export type PartCopies = {
  /** Every copy of the part or sub-assembly at `path`, itself included. */
  of(path: string): string[];
  /** Every copy of the parts and sub-assemblies at `paths`, each once. */
  all(paths: readonly string[]): string[];
  /** Whether those at `paths` have a copy that is not one of them, nor inside one of them. */
  more(paths: readonly string[]): boolean;
  /**
   * A test for the choices about the parts at `paths`: one made on them or on any copy, and, for a
   * sub-assembly, one made on any part inside it, wherever that part's choice was made.
   */
  about(paths: readonly string[]): (key: string) => boolean;
  /** Whether `path` is a part, not a sub-assembly. A path the tree doesn't have counts as a part. */
  isPart(path: string): boolean;
};

/** The copies in the tree of `nodes`. A path the tree doesn't have is its own only copy. */
export function partCopies(nodes: readonly TreeNode[]): PartCopies {
  const designOf = new Map(nodes.map((node) => [node.path, node.design]));
  const assemblies = new Set(nodes.filter((node) => node.kind === "assembly").map((node) => node.path));
  const byDesign = new Map<string, string[]>();
  for (const { path, design } of nodes) {
    const list = byDesign.get(design);
    if (list) list.push(path);
    else byDesign.set(design, [path]);
  }
  const of = (path: string) => byDesign.get(designOf.get(path) ?? "") ?? [path];
  // Each design's list once, so thousands of copies of one screw are added once. A path the tree doesn't have stays itself.
  const all = (paths: readonly string[]) => [...new Set(paths.map((path) => byDesign.get(designOf.get(path) ?? "") ?? path))].flat();
  return {
    of,
    all,
    more(paths) {
      const own = new Set(paths);
      return all(paths).some((path) => !isUnder(own, path));
    },
    about(paths) {
      const own = new Set(paths);
      const designs = new Set(nodes.filter((node) => isUnder(own, node.path)).map((node) => node.design));
      return (key) => {
        const design = designOf.get(key);
        return design === undefined ? isUnder(own, key) : designs.has(design);
      };
    },
    isPart: (path) => !assemblies.has(path),
  };
}

/** Where the material of a part comes from: a choice made on it or a copy, or the nearest sub-assembly's. */
type PartSource = {
  /** The choice made on the part or one of its copies. */
  own?: MaterialChoice;
  /** The path of the sub-assembly whose choice it follows when it has none of its own, and that choice. */
  around?: { path: string; choice: MaterialChoice };
};

/**
 * The choice that decides how the part or sub-assembly with `copies` is drawn, in the order the 3D
 * view draws them: sub-assemblies first, the outer before the inner, then parts, in the order they
 * were chosen. The last choice that reaches any copy wins, because one shape draws them all. So a
 * part's own choice wins over any sub-assembly's, and the sub-assembly it follows may hold another
 * copy, not this one.
 */
export function sourceOf(byPart: Record<string, MaterialChoice>, copies: readonly string[], part: boolean): PartSource {
  const mine = new Set(copies);
  const rules = Object.entries(byPart);
  const own = part ? rules.findLast(([key]) => mine.has(key)) : undefined;
  if (own) return { own: own[1] };
  const depth = (path: string) => path.split("/").length;
  let last: [string, MaterialChoice] | undefined;
  for (const rule of rules) {
    const [path] = rule;
    const reaches = (!part && mine.has(path)) || copies.some((copy) => copy.startsWith(`${path}/`));
    if (reaches && (!last || depth(path) >= depth(last[0]))) last = rule;
  }
  if (!last) return {};
  return mine.has(last[0]) ? { own: last[1] } : { around: { path: last[0], choice: last[1] } };
}
