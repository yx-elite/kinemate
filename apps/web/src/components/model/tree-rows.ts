import type { TreeNode } from "@kinemate/schema";

/**
 * One row of the parts tree on screen. Copies of one design in the same parent share one row, "Leg
 * 870 ×4", where the first copy sits, and it opens to show each copy. A node with children opens to
 * show them.
 */
export type TreeRow = {
  key: string;
  /** The path of the row's part or sub-assembly. Null on a row that stands for several copies. */
  path: string | null;
  /** The paths the row stands for: its own, or each copy's. */
  paths: string[];
  depth: number;
  label: string;
  kind: TreeNode["kind"];
  /** More than 1 on a row that stands for several copies. */
  copies: number;
  canOpen: boolean;
  open: boolean;
  /** The row this one sits inside, or null at the top. */
  parent: string | null;
  /**
   * The branch lines to draw left of the row, one for each level above it: whether the line of
   * that level goes on below this row. The last one is the row's own: false on a last child.
   */
  lines: boolean[];
};

/** A node's children, with copies of one design gathered, in the order the file lists them. */
type Entry = { kind: "node"; node: TreeNode } | { kind: "copies"; key: string; nodes: TreeNode[] };

type TreeIndex = { tops: Entry[]; children: Map<string, Entry[]>; nodes: Map<string, TreeNode> };

/** Indexes the nodes of a tree.json once, so opening a row never walks the whole tree again. */
export function indexTree(nodes: TreeNode[]): TreeIndex {
  const byParent = new Map<string | null, TreeNode[]>();
  for (const node of nodes) push(byParent, node.parent, node);
  const children = new Map<string, Entry[]>();
  for (const [parent, list] of byParent) if (parent !== null) children.set(parent, gather(parent, list));
  return { tops: gather("", byParent.get(null) ?? []), children, nodes: new Map(nodes.map((node) => [node.path, node])) };
}

function gather(parent: string, nodes: TreeNode[]): Entry[] {
  const byDesign = new Map<string, TreeNode[]>();
  for (const node of nodes) push(byDesign, node.design, node);
  return [...byDesign.values()].map((copies) => (copies.length === 1 ? { kind: "node", node: copies[0] } : { kind: "copies", key: `${parent}\u0000${copies[0].design}`, nodes: copies }));
}

function push<K>(map: Map<K, TreeNode[]>, key: K, node: TreeNode) {
  const list = map.get(key);
  if (list) list.push(node);
  else map.set(key, [node]);
}

/** The rows to show, top to bottom, with the rows in `open` opened. */
export function visibleRows(index: TreeIndex, open: ReadonlySet<string>): TreeRow[] {
  const rows: TreeRow[] = [];
  const add = (entries: Entry[], depth: number, parent: string | null, above: boolean[]) => {
    for (const [at, entry] of entries.entries()) {
      // The top rows hang from nothing, so they have no line.
      const lines = depth === 0 ? [] : [...above, at < entries.length - 1];
      if (entry.kind === "copies") {
        const [first] = entry.nodes;
        const isOpen = open.has(entry.key);
        rows.push({ key: entry.key, path: null, paths: entry.nodes.map((node) => node.path), depth, label: designName(first.name), kind: first.kind, copies: entry.nodes.length, canOpen: true, open: isOpen, parent, lines });
        if (isOpen) add(entry.nodes.map((node) => ({ kind: "node", node })), depth + 1, entry.key, lines);
      } else {
        const inside = index.children.get(entry.node.path) ?? [];
        const isOpen = open.has(entry.node.path);
        rows.push({ key: entry.node.path, path: entry.node.path, paths: [entry.node.path], depth, label: entry.node.name, kind: entry.node.kind, copies: 1, canOpen: inside.length > 0, open: isOpen, parent, lines });
        if (isOpen) add(inside, depth + 1, entry.node.path, lines);
      }
    }
  };
  add(index.tops, 0, null, []);
  return rows;
}

/**
 * The rows to open so that the row of the part at `path` shows: every level above it, and the row
 * that gathers it with its copies, if it has one. Nothing for a path the tree doesn't have.
 */
export function rowsAbove(index: TreeIndex, path: string): string[] {
  const keys: string[] = [];
  for (let node = index.nodes.get(path); node; node = node.parent === null ? undefined : index.nodes.get(node.parent)) {
    const { path: own, parent } = node;
    const beside = parent === null ? index.tops : (index.children.get(parent) ?? []);
    const gathered = beside.find((entry) => entry.kind === "copies" && entry.nodes.some((copy) => copy.path === own));
    if (gathered?.kind === "copies") keys.push(gathered.key);
    if (parent !== null) keys.push(parent);
  }
  return keys;
}

/** The rows that start opened: the top assemblies, so the first level shows. */
export const startOpen = (index: TreeIndex) => new Set(index.tops.flatMap((entry) => (entry.kind === "node" ? [entry.node.path] : [])));

/** "Leg 870:3" is copy 3 of "Leg 870", as design programs name copies. */
const designName = (name: string) => name.replace(/:\d+$/, "");
