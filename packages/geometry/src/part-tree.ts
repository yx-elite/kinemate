import type { Part, PartsFile, Shape } from "@kinemate/schema";

/** A point or a way, as X, Y and Z, in mm. */
export type Point = Part["center"];
/** What the matcher reads of a part list. */
export type PartList = Pick<PartsFile, "recipe" | "shapes" | "parts">;

/** A part or a sub-assembly of one part list, in the tree its paths make. */
export type Node = {
  path: string;
  /** Its own name with its copy number, such as "Leg 870:3", or "" when it has only a number the program gave it. */
  own: string;
  /** The same without its copy number, such as "Leg 870". */
  label: string;
  /** What it is made of: equal for two parts of one shape, and for two sub-assemblies with the same shapes in them. Never for one of those and one that only wraps it. */
  contents: string;
  center: Point;
  /** The box around it, in the machine's coordinates. */
  box: Part["box"];
  /** The sub-assembly that holds it. */
  holder?: Node;
  kids: Node[];
  /** Every part in it. A part holds itself. */
  leaves: Leaf[];
  /** How many parts of each shape are in it. Its screws don't count, unless it holds nothing else: any two sub-assemblies have the same screws. */
  counts: Map<number, number>;
  /** How many that are. */
  counted: number;
  /** The same thing in the other part list, once the matcher found it. */
  partner?: Node;
  /** Only its place said so. */
  swapped?: true;
  /** Nobody can say which of a few it is in the other part list. */
  unsure?: true;
  /** Someone said it is in the other part list no more. */
  gone?: true;
};
/** Parts with the same number in `equal` have the same measures to the last digits, and with the same `kind` nearly the same. */
export type Leaf = Node & { part: Part; shape: Shape; kind: number; equal: number };

/** Two measures of one shape are never further apart than this share while it is drawn in the same place of its own coordinates: it then gives the same numbers to the last digits in every export, also in inches. */
export const NOISE = 1e-6;
/**
 * Shapes whose measures are all this near are taken for one kind, so a part with a new hole is still found.
 * It can't be less. A part list measures a shape from its triangles, and those fall another way when the
 * shape is drawn somewhere else in its own coordinates, which some programs do when a part only moved. Of
 * 1,173 real shapes nine in ten then gave the same numbers, but the worst, a curved hose, was 0.73 % off.
 */
export const ALIKE = 0.01;

/** A name that only holds a number the program gave the copy, which can be another one in the next export. */
const ONLY_AN_ID = /^(NAUO)?\d+$/i;
const COPY_NUMBER = /(:\d+)?( #\d+)?$/;
/** The name of the part at `path` without its copy number, or its shape's when it has only a number the program gave it. A sub-assembly has no shape. */
export const nameOf = (path: string, shape?: Shape) => {
  const name = path.slice(path.lastIndexOf("/") + 1).replace(COPY_NUMBER, "");
  return ONLY_AN_ID.test(name) ? (shape?.name ?? "") : name;
};
/** A name with every number in it left open, so "Cable Tray L3000" and "Cable Tray L3300" are the same. */
export const sizeless = (label: string) => label.replace(/\d+([.,]\d+)*/g, "#");

const measures = (shape: Shape) => [shape.volume, shape.area, ...shape.moments];

/** How far apart two shapes are: the share of the measure that differs most. */
export function shapesApart(a: Shape, b: Shape): number {
  const other = measures(b);
  return Math.max(...measures(a).map((value, at) => (value === other[at] ? 0 : Math.abs(value - other[at]!) / Math.max(Math.abs(value), Math.abs(other[at]!)))));
}

/**
 * Puts shapes into groups: each one's group number, and the first shape of every group. Every shape
 * is within `share` of the first of its group, its smallest, never of just any other one: or a row of
 * shapes that each differ a little would end up as one.
 */
function groupsOf(shapes: Shape[], share: number): { of: number[]; firsts: Shape[] } {
  const smaller = (a: number, b: number) => measures(shapes[a]!).reduce((sign, value, at) => sign || value - measures(shapes[b]!)[at]!, 0);
  const firsts: Shape[] = [];
  const of: number[] = [];
  for (const at of shapes.map((_, at) => at).sort(smaller)) {
    const shape = shapes[at]!;
    let near = { group: -1, apart: share };
    for (let group = firsts.length - 1; group >= 0 && shape.volume - firsts[group]!.volume <= share * shape.volume; group--) {
      const apart = shapesApart(shape, firsts[group]!);
      if (apart <= near.apart) near = { group, apart };
    }
    of[at] = near.group >= 0 ? near.group : firsts.push(shape) - 1;
  }
  return { of, firsts };
}

/** The group of equal shapes each shape of a part list is in, by its key: some programs write every copy of a part as a part of its own. */
export function equalShapes({ shapes }: PartList): Map<string, number> {
  const { of } = groupsOf(Object.values(shapes), NOISE);
  return new Map(Object.keys(shapes).map((key, at) => [key, of[at]!]));
}

/** The trees of two part lists, each under a top node of its own with no name. A shape has the same `kind` in both. */
export function partTrees(before: PartList, after: PartList): [Node, Node] {
  const equal = groupsOf([...Object.values(before.shapes), ...Object.values(after.shapes)], NOISE);
  // Only one of the shapes that are equal is compared, so two equal shapes are always of one kind.
  const alike = groupsOf(equal.firsts, ALIKE);
  const tree = (list: PartList, from: number) => {
    const numbers = new Map(Object.keys(list.shapes).map((key, at) => [key, equal.of[from + at]!]));
    return treeOf(list, numbers, alike.of);
  };
  return [tree(before, 0), tree(after, Object.keys(before.shapes).length)];
}

/** `equal` is the group of equal shapes each one is in, and `kinds` the kind of each of those. */
function treeOf(list: PartList, equal: Map<string, number>, kinds: number[]): Node {
  const empty = (path: string, own: string): Node => ({ path, own, label: "", contents: "", center: [0, 0, 0], box: [[0, 0, 0], [0, 0, 0]], kids: [], leaves: [], counts: new Map(), counted: 1 });
  const top = empty("", "");
  const assemblies = new Map([["", top]]);
  /** The sub-assembly at `path`, made with everything above it the first time. */
  const holder = (path: string): Node => {
    const known = assemblies.get(path);
    if (known) return known;
    const cut = path.lastIndexOf("/");
    const made = empty(path, path.slice(cut + 1));
    assemblies.set(path, made);
    holder(path.slice(0, Math.max(cut, 0))).kids.push(made);
    return made;
  };
  // In the order of the paths, so the order in the file never matters.
  for (const part of list.parts.toSorted((a, b) => (a.path < b.path ? -1 : 1))) {
    const cut = part.path.lastIndexOf("/");
    const shape = list.shapes[part.shape]!;
    const same = equal.get(part.shape)!;
    const kind = kinds[same]!;
    const leaf: Leaf = { ...empty(part.path, part.path.slice(cut + 1)), part, shape, equal: same, kind, contents: `${kind}`, center: part.center, box: part.box };
    leaf.leaves.push(leaf);
    leaf.counts.set(leaf.kind, 1);
    holder(part.path.slice(0, Math.max(cut, 0))).kids.push(leaf);
  }
  fill(top);
  return top;
}

/** Works out what a node's names say, and for a sub-assembly what its parts make of it. */
function fill(node: Node): void {
  const id = ONLY_AN_ID.test(node.own.replace(COPY_NUMBER, ""));
  node.label = id ? (isLeaf(node) ? node.shape.name : "") : node.own.replace(COPY_NUMBER, "");
  if (id) node.own = "";
  if (isLeaf(node)) return;
  for (const kid of node.kids) {
    kid.holder = node;
    fill(kid);
    for (const leaf of kid.leaves) node.leaves.push(leaf);
  }
  // " #2" only counts equal names in the order of the file, so it says nothing about which copy it is.
  for (const same of Map.groupBy(node.kids, (kid) => kid.own.replace(/ #\d+$/, "")).values()) if (same.length > 1) for (const kid of same) kid.own = "";
  if (node.leaves.length === 0) return;
  const all = new Map<number, number>();
  for (const { kind } of node.leaves) all.set(kind, (all.get(kind) ?? 0) + 1);
  node.contents = isWrapper(node) ? `(${node.kids[0]!.contents})` : [...all].sort(([a], [b]) => a - b).join(" ");
  for (const { kind, shape } of node.leaves) if (!shape.fastener) node.counts.set(kind, all.get(kind)!);
  if (node.counts.size === 0) node.counts = all;
  node.counted = [...node.counts.values()].reduce((sum, count) => sum + count, 0);
  const axes = [0, 1, 2] as const;
  const over = (value: (leaf: Leaf, axis: 0 | 1 | 2) => number, sum: (a: number, b: number) => number) =>
    axes.map((axis) => node.leaves.reduce((so, leaf) => sum(so, value(leaf, axis)), value(node.leaves[0]!, axis))) as Point;
  node.box = [over((leaf, axis) => leaf.box[0][axis], Math.min), over((leaf, axis) => leaf.box[1][axis], Math.max)];
  node.center = axes.map((axis) => node.leaves.reduce((sum, leaf) => sum + leaf.center[axis], 0) / node.leaves.length) as Point;
}

export const isLeaf = (node: Node): node is Leaf => "part" in node;
/** A sub-assembly that holds one other sub-assembly and nothing else, so both hold the same shapes in the same place. */
export const isWrapper = ({ kids: [kid, ...others] }: Node) => kid !== undefined && !isLeaf(kid) && others.length === 0;
