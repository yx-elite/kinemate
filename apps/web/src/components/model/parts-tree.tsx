"use client";

import type { TreeNode } from "@kinemate/schema";
import { Box, Boxes, ChevronRight, Eye, EyeOff } from "lucide-react";
import { cn } from "cn";
import { useEffect, useMemo, useRef, useState } from "react";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { indexTree, rowsAbove, startOpen, type TreeRow, visibleRows } from "./tree-rows";

/** Every row has the same height, so the list can draw only the rows in view. */
const ROW = 28;
/** Rows drawn above and below the view, so a quick scroll never shows a gap. */
const EXTRA = 12;

/** Each level sits this far right of the one above. */
const STEP = 14;
/** Where the first level's line runs: the middle of a top row's arrow. */
const FIRST_LINE = 4 + STEP / 2;
/** How round a branch turns from its line into its row. */
const TURN = 6;
/** How long rows take to glide when a row above them opens or closes, in ms. */
const GLIDE = 300;

/** How many parts a tree has, for the card's title. */
export const partCount = (nodes: TreeNode[]) => nodes.filter((node) => node.kind === "part").length;

/**
 * The parts tree, folded below the top assembly at first. The 2 GB file has 16,680 parts, so the
 * list draws only the rows you can see. It fills its parent's height and scrolls inside it.
 *
 * With `onSelect`, a click on a row selects its part or sub-assembly, and the arrow before it opens
 * and closes it. `selected` is the path of the selected one: its row is raised, the rows above it
 * open, and the list scrolls to it, so a part chosen in the 3D view is found here.
 *
 * With `onHide`, an eye at the end of a row hides its part, sub-assembly or copies in the 3D view,
 * and shows them again. It shows while you point at the row or it has focus, and always on a touch
 * screen. A hidden row stays, greyed, with a crossed eye that always shows. `isHidden` says
 * whether a part is hidden, also by a sub-assembly it sits in.
 *
 * To screen readers it is a list, whose rows say their depth and place. A row that opens holds a
 * button that says whether it is open. Tab moves between the buttons.
 */
export function PartsTree({
  nodes,
  label,
  selected = null,
  onSelect,
  isHidden,
  onHide,
}: {
  nodes: TreeNode[];
  label: string;
  selected?: string | null;
  onSelect?: (path: string) => void;
  isHidden?: (path: string) => boolean;
  onHide?: (paths: string[]) => void;
}) {
  const index = useMemo(() => indexTree(nodes), [nodes]);
  const [open, setOpen] = useState(() => startOpen(index));
  // The rows above the selected part open as it is selected. Closing one of them later stays closed.
  const [shownFor, setShownFor] = useState<string | null>(null);
  if (selected !== shownFor) {
    setShownFor(selected);
    if (selected !== null) setOpen((current) => new Set([...current, ...rowsAbove(index, selected)]));
  }
  const rows = useMemo(() => visibleRows(index, open), [index, open]);
  const { ref, first, last } = useRowsInView(rows.length);
  // The selected row comes into view, with a row to spare on each side.
  const selectedAt = useMemo(() => (selected === null ? -1 : rows.findIndex((row) => row.path === selected)), [rows, selected]);
  useEffect(() => {
    const list = ref.current;
    if (!list || selectedAt < 0) return;
    const [top, bottom] = [(selectedAt - 1) * ROW, (selectedAt + 2) * ROW];
    if (top < list.scrollTop) list.scrollTop = Math.max(0, top);
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    // Only when another part is selected: opening and closing rows never moves the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  // The row opened last: its rows fade in while the rows below glide down. Rows that only scroll
  // into view never fade, so it is forgotten once the glide ends.
  const [fresh, setFresh] = useState<string | null>(null);
  useEffect(() => {
    if (fresh === null) return;
    const done = setTimeout(() => setFresh(null), GLIDE + 100);
    return () => clearTimeout(done);
  }, [fresh]);

  const toggle = (row: TreeRow) => {
    setFresh(row.open ? null : row.key);
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(row.key)) next.add(row.key);
      return next;
    });
  };

  return (
    <div ref={ref} className="min-h-0 flex-auto overflow-y-auto px-2 pb-2">
      <div role="list" aria-label={label} className="relative" style={{ height: rows.length * ROW }}>
        {rows.slice(first, last).map((row, at) => (
          <Row
            key={row.key}
            row={row}
            at={first + at}
            count={rows.length}
            fresh={fresh !== null && row.parent === fresh}
            onToggle={() => toggle(row)}
            selected={row.path !== null && row.path === selected}
            onSelect={onSelect}
            hidden={isHidden !== undefined && row.paths.every(isHidden)}
            onHide={onHide && (() => onHide(row.paths))}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * The branch lines left of a row: an upright line for each level above that goes on below, and the
 * row's own branch, which turns out of its parent's line into the row.
 */
function Branches({ row, accent }: { row: TreeRow; accent: boolean }) {
  if (row.depth === 0) return null;
  const own = FIRST_LINE + (row.depth - 1) * STEP;
  // A row with no arrow has room for a longer branch, up to its icon.
  const end = own + STEP / 2 + (row.canOpen ? 0 : STEP);
  const middle = ROW / 2;
  const paths = row.lines.slice(0, -1).flatMap((goesOn, level) => (goesOn ? [`M${FIRST_LINE + level * STEP} 0V${ROW}`] : []));
  paths.push(`M${own} 0V${middle - TURN}Q${own} ${middle} ${own + TURN} ${middle}H${end}`);
  if (row.lines.at(-1)) paths.push(`M${own} ${middle - TURN}V${ROW}`);
  return (
    <svg aria-hidden width={end} height={ROW} className="pointer-events-none absolute top-0 left-0 fill-none stroke-(--edge-strong)" strokeWidth={1.25} strokeLinecap="round">
      <path d={paths.join("")} />
      {/* The selected row's own branch, from its parent's line into the row, in the focus colour. */}
      {accent && <path d={paths.at(row.lines.at(-1) ? -2 : -1)} className="stroke-ring" strokeWidth={1.5} />}
    </svg>
  );
}

/**
 * Row number `at` of `count`. Only the rows in view are drawn, so each says its place. A row glides
 * to its new place when a row above opens or closes, and a `fresh` row fades in.
 */
function Row({
  row,
  at,
  count,
  fresh,
  onToggle,
  selected,
  onSelect,
  hidden,
  onHide,
}: {
  row: TreeRow;
  at: number;
  count: number;
  fresh: boolean;
  onToggle: () => void;
  selected: boolean;
  onSelect?: (path: string) => void;
  hidden: boolean;
  onHide?: () => void;
}) {
  const Icon = row.kind === "assembly" ? Boxes : Box;
  const arrow = <ChevronRight aria-hidden className={`size-3.5 shrink-0 text-muted-foreground transition-transform ${row.canOpen ? "" : "invisible"} ${row.open ? "rotate-90" : ""}`} />;
  const content = (
    <>
      <Icon aria-hidden className={cn("size-3.5 shrink-0 text-muted-foreground", hidden && "opacity-50")} />
      <span className={cn("truncate", hidden && "text-muted-foreground")}>{row.label}</span>
      {row.copies > 1 && <Tag className="ml-auto">×{row.copies}</Tag>}
    </>
  );
  const indent = { paddingLeft: 4 + row.depth * STEP };
  // A row with an eye leaves room for it at its end.
  const shared = cn("flex size-full items-center gap-1.5 text-left text-[13px]", onHide ? "pr-9" : "pr-2");
  const name = `${row.label}${row.copies > 1 ? ` ×${row.copies}` : ""}`;
  const { path } = row;
  return (
    <div
      role="listitem"
      aria-level={row.depth + 1}
      aria-posinset={at + 1}
      aria-setsize={count}
      title={row.label}
      className={`group absolute inset-x-0 top-0 transition-transform ease-(--ease-out-soft) motion-reduce:transition-none ${fresh ? "animate-branch-in motion-reduce:animate-none" : ""}`}
      style={{ transform: `translateY(${at * ROW}px)`, height: ROW, transitionDuration: `${GLIDE}ms` }}
    >
      <Branches row={row} accent={selected} />
      {onSelect && path !== null ? (
        // The row selects its part. Its arrow is a button of its own, lying over the row's start.
        <>
          <button type="button" aria-pressed={selected} onClick={() => onSelect(path)} className={`item ${shared}`} style={{ paddingLeft: indent.paddingLeft + 14 + 6 }}>
            {content}
          </button>
          {row.canOpen && (
            <button type="button" aria-expanded={row.open} aria-label={`${row.open ? "Close" : "Open"} ${row.label}`} onClick={onToggle} className="focus-ring absolute top-0 grid h-full w-5 place-items-center" style={{ left: indent.paddingLeft - 3 }}>
              {arrow}
            </button>
          )}
        </>
      ) : row.canOpen ? (
        <button type="button" aria-expanded={row.open} onClick={onToggle} className={`item ${shared}`} style={indent}>
          {arrow}
          {content}
        </button>
      ) : (
        <div className={shared} style={indent}>
          {arrow}
          {content}
        </div>
      )}
      {onHide && (
        // 2 px in from the row's end, so its icon lines up with the fold button's above.
        <Button
          variant="quiet"
          size="icon-sm"
          aria-label={`${hidden ? "Show" : "Hide"} ${name}`}
          onClick={onHide}
          className={cn("absolute top-0 right-0.5", !hidden && "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100")}
        >
          {hidden ? <EyeOff /> : <Eye />}
        </Button>
      )}
    </div>
  );
}

/** Which rows are in view of the scrolling element `ref`, with a few extra on each side. */
function useRowsInView(count: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 800 });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setView({ top: element.scrollTop, height: element.clientHeight });
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(element);
    element.addEventListener("scroll", measure, { passive: true });
    return () => {
      resize.disconnect();
      element.removeEventListener("scroll", measure);
    };
  }, []);
  const first = Math.max(0, Math.floor(view.top / ROW) - EXTRA);
  const last = Math.min(count, Math.ceil((view.top + view.height) / ROW) + EXTRA);
  return { ref, first, last };
}
