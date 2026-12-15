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

/**
 * The rows to show, top to bottom, with the rows in `open` opened. With `keep`, from `findRows`, only
 * the rows it holds show, and every row with one of them inside opens. A row of copies stays as you
 * left it, and opens to only the copies it holds, so a search for one leg never lists every leg.
 */
export function visibleRows(index: TreeIndex, open: ReadonlySet<string>, keep?: ReadonlySet<string>): TreeRow[] {
  const rows: TreeRow[] = [];
  const kept = (entries: Entry[]): Entry[] =>
    keep === undefined
      ? entries
      : entries.flatMap((entry): Entry[] => {
          if (entry.kind === "node") return keep.has(entry.node.path) ? [entry] : [];
          const nodes = entry.nodes.filter((node) => keep.has(node.path));
          return nodes.length ? [{ ...entry, nodes }] : [];
        });
  const add = (all: Entry[], depth: number, parent: string | null, above: boolean[]) => {
    const entries = kept(all);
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
        const isOpen = keep === undefined ? open.has(entry.node.path) : kept(inside).length > 0;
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

/**
 * What a search finds: the paths of the parts and sub-assemblies that `matches`, how many, and, in
 * `keep`, those paths with every level above them, so each found row shows where it sits.
 */
export function findRows(index: TreeIndex, matches: (node: TreeNode) => boolean): { keep: Set<string>; found: number } {
  const keep = new Set<string>();
  let found = 0;
  for (const node of index.nodes.values()) {
    if (!matches(node)) continue;
    found += 1;
    for (let at: TreeNode | undefined = node; at && !keep.has(at.path); at = at.parent === null ? undefined : index.nodes.get(at.parent)) keep.add(at.path);
  }
  return { keep, found };
}

/** The row at `key` and every row inside it that opens, for opening or closing a whole branch at once. */
export function rowsBelow(index: TreeIndex, key: string): string[] {
  const keys: string[] = [];
  const entries = (list: Entry[]) => {
    for (const entry of list) {
      if (entry.kind === "copies") {
        keys.push(entry.key);
        entry.nodes.forEach(node);
      } else node(entry.node);
    }
  };
  const node = (at: TreeNode) => {
    const inside = index.children.get(at.path);
    if (!inside?.length) return;
    keys.push(at.path);
    entries(inside);
  };
  const own = index.nodes.get(key);
  if (own) node(own);
  else {
    // A row of copies: its key is its parent's path, then its design.
    const parent = key.slice(0, key.indexOf("\u0000"));
    entries((parent === "" ? index.tops : (index.children.get(parent) ?? [])).filter((entry) => entry.kind === "copies" && entry.key === key));
  }
  return keys;
}

/** The rows that start opened: the top assemblies, so the first level shows. */
export const startOpen = (index: TreeIndex) => new Set(index.tops.flatMap((entry) => (entry.kind === "node" ? [entry.node.path] : [])));

/** "Leg 870:3" is copy 3 of "Leg 870", as design programs name copies. */
/** A part's name without the number of its copy, such as "Leg 870" for "Leg 870:3": the name every copy shares, often its part number. */
export const designName = (name: string) => name.replace(/:\d+$/, "");
