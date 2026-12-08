"use client";

import type { TreeNode } from "@kinemate/schema";
import { Box, Boxes, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Tag } from "@/components/tag";
import { indexTree, startOpen, type TreeRow, visibleRows } from "./tree-rows";

/** Every row has the same height, so the list can draw only the rows in view. */
const ROW = 28;
/** Rows drawn above and below the view, so a quick scroll never shows a gap. */
const EXTRA = 12;

/** How many parts a tree has, for the card's title. */
export const partCount = (nodes: TreeNode[]) => nodes.filter((node) => node.kind === "part").length;

/**
 * The parts tree, folded below the top assembly at first. The 2 GB file has 16,680 parts, so the
 * list draws only the rows you can see. It fills its parent's height and scrolls inside it.
 */
export function PartsTree({ nodes, label }: { nodes: TreeNode[]; label: string }) {
  const index = useMemo(() => indexTree(nodes), [nodes]);
  const [open, setOpen] = useState(() => startOpen(index));
  const rows = useMemo(() => visibleRows(index, open), [index, open]);
  const { ref, first, last } = useRowsInView(rows.length);

  const toggle = (row: TreeRow) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(row.key)) next.add(row.key);
      return next;
    });

  return (
    <div ref={ref} role="tree" aria-label={label} className="min-h-0 flex-auto overflow-y-auto px-2 pb-2">
      <div className="relative" style={{ height: rows.length * ROW }}>
        {rows.slice(first, last).map((row, at) => (
          <Row key={row.key} row={row} top={(first + at) * ROW} onToggle={() => toggle(row)} />
        ))}
      </div>
    </div>
  );
}

function Row({ row, top, onToggle }: { row: TreeRow; top: number; onToggle: () => void }) {
  const Icon = row.kind === "assembly" ? Boxes : Box;
  const content = (
    <>
      <ChevronRight aria-hidden className={`size-3.5 shrink-0 text-muted-foreground transition-transform ${row.canOpen ? "" : "invisible"} ${row.open ? "rotate-90" : ""}`} />
      <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="truncate">{row.label}</span>
      {row.copies > 1 && <Tag className="ml-auto">×{row.copies}</Tag>}
    </>
  );
  const style = { top, height: ROW, paddingLeft: 4 + row.depth * 14 };
  const shared = "absolute inset-x-0 flex items-center gap-1.5 pr-2 text-left text-[13px]";
  return row.canOpen ? (
    <button type="button" role="treeitem" aria-selected={false} aria-level={row.depth + 1} aria-expanded={row.open} title={row.label} onClick={onToggle} className={`item ${shared}`} style={style}>
      {content}
    </button>
  ) : (
    <div role="treeitem" aria-selected={false} aria-level={row.depth + 1} title={row.label} className={shared} style={style}>
      {content}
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
