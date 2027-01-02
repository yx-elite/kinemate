import { type layOut, type Resolved, type Sheet, sheetOf } from "@kinemate/make";
import type { MakePaper, MakeSheet, MakeSheetView, SheetLine } from "@kinemate/viewer";

// The plan's drawing as lines in space, for the moment it lies down and becomes the machine. On the page each body of a
// view is filled with the paper's colour and covers what is behind it. Lines have no fill, so here only the pieces that
// show are kept, and they look the same.

const sheets = new WeakMap<Resolved, Sheet>();
/** The drawing of a machine, worked out once: the page shows it and the 3D view folds it. */
export function sheetFor(machine: Resolved): Sheet {
  const sheet = sheets.get(machine) ?? sheetOf(machine);
  sheets.set(machine, sheet);
  return sheet;
}
/** Keeps one that was worked out beside the page. */
export const keepSheet = (machine: Resolved, sheet: Sheet) => void (sheets.has(machine) || sheets.set(machine, sheet));
/** The drawing of a machine, when it is there already. */
export const knownSheet = (machine: Resolved): Sheet | null => sheets.get(machine) ?? null;

type Flat = readonly [number, number];
type Laid = ReturnType<typeof layOut>;
type Piece = readonly [Flat, Flat];

/** The dashes of a line, in pixels, as `plan-sheet` draws them: what shows, a gap, and so on. */
const DASHES: Partial<Record<SheetLine, readonly number[]>> = { product: [10, 3, 2, 3], far: [4, 3] };

/** The pieces of the way round `points`, whole or in dashes that many mm long. */
function piecesOf(points: readonly Flat[], dashes: readonly number[] | undefined): Piece[] {
  const sides = points.map((point, k): Piece => [point, points[(k + 1) % points.length]!]);
  if (!dashes) return sides;
  const pieces: Piece[] = [];
  let [dash, left] = [0, dashes[0]!];
  for (const [a, b] of sides) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const on = (at: number): Flat => [a[0] + ((b[0] - a[0]) * at) / long, a[1] + ((b[1] - a[1]) * at) / long];
    for (let at = 0; at < long - 1e-9; ) {
      const to = Math.min(long, at + left);
      if (dash % 2 === 0) pieces.push([on(at), on(to)]);
      left -= to - at;
      at = to;
      if (left < 1e-9) left = dashes[(dash = (dash + 1) % dashes.length)]!;
    }
  }
  return pieces;
}

/** A body that covers what is under it: its corners against the clock, and the box round them. */
type Cover = { points: readonly Flat[]; from: Flat; to: Flat };

/** A point this near to an outline, in mm, is on it. */
const ON = 1e-4;

/** What is left of `piece` outside `cover`, whose outline bulges out everywhere. */
function outside([a, b]: Piece, { points, from, to }: Cover): Piece[] {
  if (Math.max(a[0], b[0]) < from[0] - ON || Math.min(a[0], b[0]) > to[0] + ON || Math.max(a[1], b[1]) < from[1] - ON || Math.min(a[1], b[1]) > to[1] + ON) return [[a, b]];
  let [enters, leaves] = [0, 1];
  for (let k = 0; k < points.length; k++) {
    const [p, q] = [points[k]!, points[(k + 1) % points.length]!];
    const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (long < 1e-9) continue;
    // How far each end is inside this side. A line that runs along the side is covered too: the body over it draws its own there.
    const inside = (one: Flat) => ((q[0] - p[0]) * (one[1] - p[1]) - (q[1] - p[1]) * (one[0] - p[0])) / long + ON;
    const [x, y] = [inside(a), inside(b)];
    if (x <= 0 && y <= 0) return [[a, b]];
    if (x < 0) enters = Math.max(enters, x / (x - y));
    else if (y < 0) leaves = Math.min(leaves, x / (x - y));
  }
  if (enters >= leaves) return [[a, b]];
  const on = (share: number): Flat => [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
  return [...(enters > 1e-9 ? [[a, on(enters)] as const] : []), ...(leaves < 1 - 1e-9 ? [[on(leaves), b] as const] : [])];
}

/** The lines of one view that show, by their kind, at `scale` pixels for each mm. */
export function linesOf(drawn: Sheet["views"]["top"]["drawn"], scale: number): MakeSheetView["lines"] {
  const found: Record<SheetLine, number[]> = { body: [], detail: [], product: [], far: [] };
  const covers = drawn.map(({ kind, points }): Cover | null => {
    if (kind !== "body" || points.length < 3) return null;
    const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
    return { points, from: [Math.min(...xs), Math.min(...ys)], to: [Math.max(...xs), Math.max(...ys)] };
  });
  drawn.forEach(({ kind, points }, at) => {
    const over = covers.slice(at + 1).filter((cover) => cover !== null);
    for (const piece of piecesOf(points, DASHES[kind]?.map((long) => long / scale))) {
      let left = [piece];
      for (const cover of over) {
        if (left.length === 0) break;
        left = left.flatMap((one) => outside(one, cover));
      }
      for (const [a, b] of left) found[kind].push(a[0], a[1], 0, b[0], b[1], 0);
    }
  });
  return { body: new Float32Array(found.body), detail: new Float32Array(found.detail), product: new Float32Array(found.product), far: new Float32Array(found.far) };
}

/** The faces of the bodies of a view, as triangles. Each bulges out everywhere, so they fan out from its first corner. */
export const facesOf = (drawn: Sheet["views"]["top"]["drawn"]) => new Float32Array(drawn.flatMap(({ kind, points: [first, ...rest] }) => (kind === "body" ? rest.slice(1).flatMap((point, k) => [...first!, 0, ...rest[k]!, 0, ...point, 0]) : [])));

const zeroOf = ({ views }: Laid, id: MakeSheetView["id"]) => views.find((view) => view.id === id)!.zero;
/** Where the drawing stands in the view's box. `left` and `top` are where the sheet starts in it. */
export function paperOf(sheet: Sheet, laid: Laid, { left, top }: { left: number; top: number }): MakePaper {
  const [x, y] = zeroOf(laid, "top");
  return { zero: [left + x, top + y], scale: laid.scale, ground: sheet.rest.from[2] };
}

const folds = new WeakMap<Sheet, { scale: number; views: MakeSheetView[] }>();
/** The views of a drawing with their lines and faces in mm, for the 3D view. Kept, as they take a moment to work out. */
export function foldsOf(sheet: Sheet, laid: Laid): MakeSheetView[] {
  const { scale } = laid;
  const known = folds.get(sheet);
  if (known?.scale === scale) return known.views;
  const [x, y] = zeroOf(laid, "top");
  const views = (["top", "front", "side"] as const).map((id) => {
    const { box, drawn } = sheet.views[id];
    const [u, v] = zeroOf(laid, id);
    return { id, by: [(u - x) / scale, (y - v) / scale] as const, from: box.from, to: box.to, lines: linesOf(drawn, scale), bodies: facesOf(drawn) };
  });
  folds.set(sheet, { scale, views });
  return views;
}
/** Keeps views that were worked out beside the page. */
export const keepFolds = (sheet: Sheet, scale: number, views: MakeSheetView[]) => void folds.set(sheet, { scale, views });
/** The drawing for the 3D view: where it is on the page, and its lines. */
export const foldOf = (sheet: Sheet, laid: Laid, at: { left: number; top: number }): MakeSheet => ({ ...paperOf(sheet, laid, at), views: foldsOf(sheet, laid) });
