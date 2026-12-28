import type { Belt, Group, TreeNode } from "@kinemate/schema";
import { t } from "@kinemate/words";

/**
 * One row of the parts tree on screen. Copies of one design in the same parent share one row, "Leg
 * 870 ×4", where the first copy sits, and it opens to show each copy. The fasteners of one parent
 * share one row at its end, "Fasteners", which opens to show them. A node with children opens to
 * show them.
 */
export type TreeRow = {
  key: string;
  /** The path of the row's part or sub-assembly. Null on a row that stands for several copies or for the fasteners. */
  path: string | null;
  /** The paths the row stands for: its own, each copy's, or each fastener's. */
  paths: string[];
  depth: number;
  label: string;
  kind: TreeNode["kind"];
  /** More than 1 on a row that stands for several copies, or for the fasteners. */
  copies: number;
  /** Whether the row gathers the fasteners of its parent. */
  fasteners: boolean;
  /** How many parts are inside a sub-assembly, or 0. A lone top assembly says none: the card's title does. */
  inside: number;
  canOpen: boolean;
  open: boolean;
  /** The row this one sits inside, or null at the top. */
  parent: string | null;
  /** Index of the parent row in the visible rows array, or -1 at the top. */
  parentAt: number;
  /** Index of the enclosing fasteners row in the visible rows array, or -1 when not inside one. */
  fastenerAt: number;
};

/** One node, or several copies of one design. */
type Single = { kind: "node"; node: TreeNode } | { kind: "copies"; key: string; nodes: TreeNode[] };
/** A node's children, with copies of one design gathered, in the order the file lists them, and its fasteners in one entry at the end. */
type Entry = Single | { kind: "fasteners"; key: string; entries: Single[]; paths: string[] };

export type TreeIndex = {
  tops: Entry[];
  children: Map<string, Entry[]>;
  nodes: Map<string, TreeNode>;
  /** How many parts each sub-assembly has inside, by its path. */
  inside: Map<string, number>;
};

/** Ends the key of a fasteners row, after its parent's path. No design is named so. */
const FASTENERS = "\u0000\u0000fasteners";

/**
 * Indexes the nodes of a tree.json once, so opening a row never walks the whole tree again. The parts
 * at the paths in `fasteners` share one row at the end of their parent, unless the parent holds only one.
 */
export function indexTree(nodes: TreeNode[], fasteners: ReadonlySet<string> = new Set()): TreeIndex {
  const byParent = new Map<string | null, TreeNode[]>();
  for (const node of nodes) push(byParent, node.parent, node);
  const children = new Map<string, Entry[]>();
  for (const [parent, list] of byParent) if (parent !== null) children.set(parent, apart(parent, list, fasteners));
  const all = new Map(nodes.map((node) => [node.path, node]));
  const inside = new Map<string, number>();
  for (const node of nodes) {
    if (node.kind !== "part") continue;
    for (let above = node.parent; above !== null; above = all.get(above)?.parent ?? null) inside.set(above, (inside.get(above) ?? 0) + 1);
  }
  return { tops: gather("", byParent.get(null) ?? []), children, nodes: all, inside };
}

/** The children of `parent`, its fasteners gathered at the end. A parent of nothing but fasteners lists them as they are. */
function apart(parent: string, nodes: TreeNode[], fasteners: ReadonlySet<string>): Entry[] {
  const few = nodes.filter((node) => fasteners.has(node.path));
  if (few.length < 2 || few.length === nodes.length) return gather(parent, nodes);
  return [...gather(parent, nodes.filter((node) => !fasteners.has(node.path))), { kind: "fasteners", key: parent + FASTENERS, entries: gather(parent, few), paths: few.map((node) => node.path) }];
}

function gather(parent: string, nodes: TreeNode[]): Single[] {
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
 * Fasteners stand among the rows then, not in a row of their own, so each one found shows at once.
 */
export function visibleRows(index: TreeIndex, open: ReadonlySet<string>, keep?: ReadonlySet<string>): TreeRow[] {
  const rows: TreeRow[] = [];
  const alone = index.tops.length === 1;
  const kept = (entries: Entry[]): Entry[] =>
    keep === undefined
      ? entries
      : entries.flatMap((entry): Entry[] => {
          if (entry.kind === "fasteners") return kept(entry.entries);
          if (entry.kind === "node") return keep.has(entry.node.path) ? [entry] : [];
          const nodes = entry.nodes.filter((node) => keep.has(node.path));
          return nodes.length ? [{ ...entry, nodes }] : [];
        });
  const add = (all: Entry[], depth: number, parent: string | null, parentAt: number, fastenerAt: number, alreadyKept = false) => {
    const entries = alreadyKept ? all : kept(all);
    for (const entry of entries) {
      const at = rows.length;
      if (entry.kind === "fasteners") {
        const isOpen = open.has(entry.key);
        rows.push({ key: entry.key, path: null, paths: entry.paths, depth, label: t("model.tree.fasteners"), kind: "part", copies: entry.paths.length, fasteners: true, inside: 0, canOpen: true, open: isOpen, parent, parentAt, fastenerAt });
        if (isOpen) add(entry.entries, depth + 1, entry.key, at, at, true);
      } else if (entry.kind === "copies") {
        const [first] = entry.nodes;
        const isOpen = open.has(entry.key);
        rows.push({ key: entry.key, path: null, paths: entry.nodes.map((node) => node.path), depth, label: designName(first.name), kind: first.kind, copies: entry.nodes.length, fasteners: false, inside: 0, canOpen: true, open: isOpen, parent, parentAt, fastenerAt });
        if (isOpen) add(entry.nodes.map((node) => ({ kind: "node", node })), depth + 1, entry.key, at, fastenerAt, true);
      } else {
        const inside = index.children.get(entry.node.path) ?? [];
        const shownInside = keep === undefined ? inside : kept(inside);
        const isOpen = keep === undefined ? open.has(entry.node.path) : shownInside.length > 0;
        rows.push({ key: entry.node.path, path: entry.node.path, paths: [entry.node.path], depth, label: entry.node.name, kind: entry.node.kind, copies: 1, fasteners: false, inside: depth === 0 && alone ? 0 : (index.inside.get(entry.node.path) ?? 0), canOpen: inside.length > 0, open: isOpen, parent, parentAt, fastenerAt });
        if (isOpen) add(shownInside, depth + 1, entry.node.path, at, fastenerAt, true);
      }
    }
  };
  add(index.tops, 0, null, -1, -1);
  return rows;
}

/**
 * The rows to open so that the row of the part at `path` shows: every level above it, and the rows
 * that gather it with its copies and with the other fasteners, if it has them. Nothing for a path the
 * tree doesn't have.
 */
export function rowsAbove(index: TreeIndex, path: string): string[] {
  const keys: string[] = [];
  for (let node = index.nodes.get(path); node; node = node.parent === null ? undefined : index.nodes.get(node.parent)) {
    const { path: own, parent } = node;
    const beside = parent === null ? index.tops : (index.children.get(parent) ?? []);
    const few = beside.find((entry) => entry.kind === "fasteners" && entry.paths.includes(own));
    const gathered = (few?.kind === "fasteners" ? few.entries : beside).find((entry) => entry.kind === "copies" && entry.nodes.some((copy) => copy.path === own));
    if (gathered?.kind === "copies") keys.push(gathered.key);
    if (few?.kind === "fasteners") keys.push(few.key);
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
  const entries = (list: readonly Entry[]) => {
    for (const entry of list) {
      if (entry.kind === "fasteners") {
        keys.push(entry.key);
        entries(entry.entries);
      } else if (entry.kind === "copies") {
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
    // A row of copies or fasteners: its key is its parent's path, then its design. Copies may stand among the fasteners.
    const parent = key.slice(0, key.indexOf("\u0000"));
    const beside = parent === "" ? index.tops : (index.children.get(parent) ?? []);
    entries([...beside, ...beside.flatMap((entry) => (entry.kind === "fasteners" ? entry.entries : []))].filter((entry) => entry.kind !== "node" && entry.key === key));
  }
  return keys;
}

/** The rows that start opened: the top assemblies, so the first level shows. */
export const startOpen = (index: TreeIndex) => new Set(index.tops.flatMap((entry) => (entry.kind === "node" ? [entry.node.path] : [])));

/** Where each row stands among the others: `end`, the number of the first row after it that is not inside it. */
export function rowEnds(rows: readonly TreeRow[]): number[] {
  const ends = new Array<number>(rows.length).fill(rows.length);
  const above: number[] = [];
  for (const [at, row] of rows.entries()) {
    while (above.length > 0 && rows[above.at(-1)!].depth >= row.depth) ends[above.pop()!] = at;
    above.push(at);
  }
  return ends;
}

/**
 * The rows that stay on top of the list scrolled to `top`, in pixels: the open rows above the first
 * row in sight, one under another, each as the number of its row and how far down it stands. As the
 * last row inside one of them leaves, it pushes that one up and out, so nothing jumps.
 */
export function stuckRows(rows: readonly TreeRow[], ends: readonly number[], top: number, height: number): { at: number; y: number }[] {
  const stuck: { at: number; y: number }[] = [];
  if (top <= 0) return stuck;
  for (let from = 0, to = rows.length; ; ) {
    // The row in the next place: under those that stay already.
    const under = Math.floor((top + stuck.length * height) / height);
    if (under >= to) return stuck;
    const depth = stuck.length;
    // Walk directly up parent pointers in O(depth) to find the ancestor at `depth`.
    let at = Math.min(under, rows.length - 1);
    while (at > from && rows[at].depth > depth && rows[at].parentAt >= from) at = rows[at].parentAt;
    if (rows[at].depth !== depth || !rows[at].open || at * height >= top + depth * height) return stuck;
    const y = depth * height;
    stuck.push({ at, y: Math.min(y, ends[at] * height - top - height) });
    from = at + 1;
    to = ends[at];
  }
}

/** What moves a part: a slide, a turn, a belt or something that carries it. */
export type MoverKind = Group["kind"] | "belt";

/** What moves each part or sub-assembly that a belt or moving group names itself, by its path: not the parts inside it. */
export function moverKinds(found: { belts: readonly Belt[]; groups: readonly Group[] } | null | undefined): (path: string) => MoverKind | undefined {
  const kinds = new Map<string, MoverKind>();
  for (const thing of [...(found?.groups ?? []), ...(found?.belts ?? [])]) for (const path of thing.parts) if (!kinds.has(path)) kinds.set(path, "kind" in thing ? thing.kind : "belt");
  return (path) => kinds.get(path);
}

/** A part's name without the number of its copy, such as "Leg 870" for "Leg 870:3": the name every copy shares, often its part number. */
export const designName = (name: string) => name.replace(/:\d+$/, "");
