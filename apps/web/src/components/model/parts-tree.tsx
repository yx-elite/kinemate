"use client";

import type { TreeNode } from "@kinemate/schema";
import { Box, Boxes, ChevronRight, Ellipsis, Eye, EyeOff, X } from "lucide-react";
import { cn } from "cn";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/search-field";
import { Segmented } from "@/components/segmented";
import { useLongPress } from "@/hooks/use-long-press";
import { GLIDE as GLIDE_CLASS } from "@/lib/glide";
import type { MenuAnchor } from "./part-menu";
import { findRows, indexTree, rowsAbove, rowsBelow, startOpen, type TreeRow, visibleRows } from "./tree-rows";

/** Every row has the same height, so the list can draw only the rows in view. */
const ROW = 28;
/** Rows drawn above and below the view, so a quick scroll never shows a gap. */
const EXTRA = 12;

/** Each level sits this far right of the one above. */
const STEP = 14;
/** Where the first level's line runs: the middle of a top row's arrow. */
const FIRST_LINE = 4 + STEP / 2;
/** How long rows take to glide when a row above them opens or closes, in ms. */
const GLIDE = 300;

/** Whether the sub-assembly the part at `path` sits in is hidden. A top row sits in none. */
function hiddenAbove(path: string, isHidden: (path: string) => boolean) {
  const at = path.lastIndexOf("/");
  return at > 0 && isHidden(path.slice(0, at));
}

/** How many parts a tree has, for the card's title. */
export const partCount = (nodes: TreeNode[]) => nodes.filter((node) => node.kind === "part").length;

/** Which parts a search keeps by whether they show. */
type FindFilter = "all" | "visible" | "hidden";

/**
 * The state of the parts tree: which rows are open, and the search. The card's title row and the
 * tree share it, as the title holds the buttons that search and close every row.
 *
 * The rows above the selected part open as it is selected, so a part chosen in the 3D view is found
 * here. Closing one of them later stays closed. Nothing else ever closes by itself.
 */
export function usePartsTree(nodes: TreeNode[], selected: string | null, isHidden: (path: string) => boolean) {
  const index = useMemo(() => indexTree(nodes), [nodes]);
  const first = useMemo(() => startOpen(index), [index]);
  const [open, setOpen] = useState(first);
  const [shownFor, setShownFor] = useState<string | null>(null);
  if (selected !== shownFor) {
    setShownFor(selected);
    if (selected !== null) setOpen((current) => new Set([...current, ...rowsAbove(index, selected)]));
  }
  const [finding, setFinding] = useState(false);
  const [asked, setAsked] = useState(0);
  const [words, setWords] = useState("");
  const [filter, setFilter] = useState<FindFilter>("all");
  // Typing stays quick on a tree of 16,680 parts: the list catches up a moment later.
  const typed = useDeferredValue(words.trim().toLowerCase());
  const found = useMemo(() => {
    if (!typed && filter === "all") return null;
    return findRows(index, (node) => (!typed || node.name.toLowerCase().includes(typed)) && (filter === "all" || isHidden(node.path) === (filter === "hidden")));
  }, [index, typed, filter, isHidden]);
  const rows = useMemo(() => visibleRows(index, open, found?.keep), [index, open, found]);
  const [fresh, setFresh] = useState<string | null>(null);
  const forget = useCallback(() => setFresh(null), []);
  return {
    index,
    rows,
    open,
    /** The row opened last: its rows fade in while the rows below glide down. */
    fresh,
    forget,
    /** Opens or closes a row, or with `all` the row and every row inside it. */
    toggle(row: TreeRow, all = false) {
      setFresh(row.open ? null : row.key);
      setOpen((current) => {
        const next = new Set(current);
        for (const key of all ? rowsBelow(index, row.key) : [row.key]) {
          if (row.open) next.delete(key);
          else next.add(key);
        }
        return next;
      });
    },
    /** Whether a row below the top level is open, so Collapse all has something to do. */
    canCollapse: found === null && [...open].some((key) => !first.has(key)),
    collapse: () => setOpen(first),
    find: {
      shown: finding,
      /** Goes up each time the search is asked to open, so its box takes the cursor again even while it is open. */
      asked,
      words,
      typed,
      filter,
      /** How many parts and sub-assemblies the search finds, or null while it finds everything. */
      found: found?.found ?? null,
      /** Opens the search, or closes it and forgets the words and the filter. */
      show(shown: boolean) {
        setFinding(shown);
        if (shown) setAsked((count) => count + 1);
        else {
          setWords("");
          setFilter("all");
        }
      },
      setWords,
      setFilter,
    },
  };
}

type PartsTreeState = ReturnType<typeof usePartsTree>;

/**
 * The parts tree, folded below the top assembly at first. The 2 GB file has 16,680 parts, so the
 * list draws only the rows you can see. It fills its parent's height and scrolls inside it.
 *
 * A click on a row selects its part or sub-assembly, and the arrow before it opens and closes it,
 * with Alt every row inside it too. A click on a row of copies opens or closes it. `selected` is the
 * path of the selected one: its row is raised and the list scrolls to it.
 *
 * The search opens below the title with a small pop. It keeps the rows whose name has the words,
 * with the levels above them, and marks the words. The three choices under it keep all parts, the
 * parts that show or the hidden ones. Enter selects the first row found, and Escape clears the words, then closes it.
 *
 * An eye at the end of a row hides its part, sub-assembly or copies in the 3D view, and shows them
 * again with `onHide`. It shows only on the row you point at or that has focus, or on a phone, so
 * the column stays calm. A hidden row stays, greyed. Only the row you hid keeps its crossed eye in
 * sight: the rows inside it are just grey, and so is every row Show only left out (`showingOnly`). `isHidden` says whether
 * a part is hidden, also by a sub-assembly it sits in.
 *
 * A right-click on a row, a long press on a touch screen, or its "..." while you point at it, opens
 * its menu with `onMenu`. A row
 * that stands for one part or sub-assembly selects it first. `menuFor` is the row whose menu is open,
 * which keeps its buttons in sight.
 *
 * To screen readers it is a list, whose rows say their depth and place. A row that opens holds a
 * button that says whether it is open. Tab moves between the buttons.
 */
export function PartsTree({
  tree,
  label,
  selected,
  onSelect,
  isHidden,
  onHide,
  onMenu,
  menuFor,
  showingOnly,
}: {
  tree: PartsTreeState;
  label: string;
  selected: string | null;
  onSelect: (path: string) => void;
  isHidden: (path: string) => boolean;
  onHide: (paths: string[]) => void;
  onMenu: (row: TreeRow, anchor: MenuAnchor) => void;
  menuFor: string | null;
  showingOnly: boolean;
}) {
  const { rows, fresh, forget, find } = tree;
  const { ref, list, setList, first, last } = useRowsInView(rows.length);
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
  }, [list, selected]);
  // New words start the list from its top.
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = 0;
  }, [ref, list, find.typed, find.filter]);

  // Rows that only scroll into view never fade, so the fresh row is forgotten once the glide ends.
  useEffect(() => {
    if (fresh === null) return;
    const done = setTimeout(forget, GLIDE + 100);
    return () => clearTimeout(done);
  }, [fresh, forget]);

  const pickFirst = () => {
    const words = find.typed;
    const hit = rows.find((row) => row.path !== null && row.label.toLowerCase().includes(words));
    if (hit?.path) onSelect(hit.path);
  };

  return (
    <>
      <FindRow find={find} onEnter={pickFirst} />
      {find.found === 0 ? (
        <p className="px-4 pb-3 text-[13px] text-muted-foreground">{find.typed ? `No part named “${find.words.trim()}”.` : "No part here."}</p>
      ) : (
        <ScrollArea viewportRef={setList} className="flex-auto" viewportClassName="px-2 pb-2">
          <div role="list" aria-label={label} className="relative" style={{ height: rows.length * ROW }}>
            {rows.slice(first, last).map((row, at) => (
              <Row
                key={row.key}
                row={row}
                at={first + at}
                count={rows.length}
                words={find.typed}
                fresh={fresh !== null && row.parent === fresh}
                onToggle={(all) => tree.toggle(row, all)}
                selected={row.path !== null && row.path === selected}
                onSelect={onSelect}
                hidden={row.paths.every(isHidden)}
                hiddenHere={!showingOnly && row.paths.every(isHidden) && !hiddenAbove(row.paths[0], isHidden)}
                onHide={() => onHide(row.paths)}
                onMenu={(anchor) => {
                  if (row.path !== null) onSelect(row.path);
                  onMenu(row, anchor);
                }}
                menuOpen={menuFor === row.key}
              />
            ))}
          </div>
        </ScrollArea>
      )}
    </>
  );
}

const FILTERS: { value: FindFilter; label: string }[] = [
  { value: "all", label: "All parts" },
  { value: "visible", label: "Showing" },
  { value: "hidden", label: "Hidden" },
];

/**
 * The search box below the card's title. Its row's height opens like the card folds, and the box
 * pops down into it, a little small at first. Shut, it is gone for readers and for Tab.
 */
function FindRow({ find, onEnter }: { find: PartsTreeState["find"]; onEnter: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (find.shown) input.current?.focus();
  }, [find.shown, find.asked]);
  return (
    <div inert={!find.shown} className={cn("grid shrink-0 transition-[grid-template-rows]", GLIDE_CLASS, find.shown ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
      {/* Shut, it is gone once the fold ends. Open, it shows at once, so it can take focus. */}
      <div className={cn("min-h-0 overflow-hidden", !find.shown && "invisible transition-[visibility] duration-300")}>
        <SearchField
          label="Search parts"
          value={find.words}
          onChange={find.setWords}
          inputRef={input}
          onKeyDown={(event) => {
            if (event.key === "Enter") onEnter();
            else if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            if (find.words) find.setWords("");
            else find.show(false);
          }}
          className={cn("origin-top-right px-2.5 pt-0.5 pb-1.5 transition-[translate,scale,opacity] duration-300 ease-(--ease-pop) motion-reduce:transition-none", !find.shown && "-translate-y-2 scale-95 opacity-0")}
          end={
            <>
              {find.found !== null && <span className="px-1 text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">{find.found.toLocaleString("en")} found</span>}
              {find.words && (
                <Button variant="quiet" size="icon-sm" aria-label="Clear the search" onClick={() => { find.setWords(""); input.current?.focus(); }}>
                  <X />
                </Button>
              )}
            </>
          }
        />
        <div className={cn("px-2.5 pb-2.5 transition-[translate,opacity] duration-300 ease-(--ease-pop) motion-reduce:transition-none", !find.shown && "-translate-y-2 opacity-0")}>
          <Segmented label="Keep" size="sm" value={find.filter} onChange={find.setFilter} choices={FILTERS} className="flex w-full *:flex-1" />
        </div>
      </div>
    </div>
  );
}

/** The row's name, with the searched words marked. */
function Marked({ text, words }: { text: string; words: string }) {
  const at = words ? text.toLowerCase().indexOf(words) : -1;
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark className="bg-foreground/12 font-semibold text-inherit">{text.slice(at, at + words.length)}</mark>
      {text.slice(at + words.length)}
    </>
  );
}

/** The guide lines left of a row: one straight, faint line for each level above it. */
function Guides({ depth }: { depth: number }) {
  if (depth === 0) return null;
  const lines = Array.from({ length: depth }, (_, level) => `M${FIRST_LINE + level * STEP} 0V${ROW}`);
  return (
    <svg aria-hidden width={FIRST_LINE + depth * STEP} height={ROW} className="pointer-events-none absolute top-0 left-0 fill-none stroke-(--edge)">
      <path d={lines.join("")} />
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
  words,
  fresh,
  onToggle,
  selected,
  onSelect,
  hidden,
  hiddenHere,
  onHide,
  onMenu,
  menuOpen,
}: {
  row: TreeRow;
  at: number;
  count: number;
  words: string;
  fresh: boolean;
  onToggle: (all: boolean) => void;
  selected: boolean;
  onSelect: (path: string) => void;
  hidden: boolean;
  /** Hidden itself, not only by a row above it: its crossed eye stays in sight. */
  hiddenHere: boolean;
  onHide: () => void;
  onMenu: (anchor: MenuAnchor) => void;
  menuOpen: boolean;
}) {
  const Icon = row.kind === "assembly" ? Boxes : Box;
  const arrow = <ChevronRight aria-hidden className={`size-3.5 shrink-0 text-muted-foreground transition-transform ${row.canOpen ? "" : "invisible"} ${row.open ? "rotate-90" : ""}`} />;
  const content = (
    <>
      <Icon aria-hidden className={cn("size-3.5 shrink-0 text-muted-foreground", hidden && "opacity-50")} />
      <span className={cn("truncate", hidden && "text-muted-foreground")}>
        <Marked text={row.label} words={words} />
      </span>
      {row.copies > 1 && <Tag className="ml-auto">×{row.copies}</Tag>}
    </>
  );
  const indent = { paddingLeft: 4 + row.depth * STEP };
  // Each row leaves room for its "..." and its eye at its end. A phone has no pointer to show the "...".
  const shared = "flex size-full items-center gap-1.5 text-left text-[13px] pr-16 pointer-coarse:pr-9";
  // The row's buttons show while you point at the row, it has focus, or its menu is open.
  const inSight = cn("group-hover:opacity-100 group-has-focus-visible:opacity-100", menuOpen ? "opacity-100" : "opacity-0");
  const name = `${row.label}${row.copies > 1 ? ` ×${row.copies}` : ""}`;
  const { path } = row;
  const { touching, ...press } = useLongPress(onMenu);
  return (
    <div
      role="listitem"
      aria-level={row.depth + 1}
      aria-posinset={at + 1}
      aria-setsize={count}
      title={row.label}
      {...press}
      onContextMenu={(event) => {
        event.preventDefault();
        // A long press on a touch screen opens the menu by its own timer.
        if (!touching()) onMenu({ x: event.clientX, y: event.clientY });
      }}
      className={`group absolute [-webkit-touch-callout:none] inset-x-0 top-0 transition-transform ease-(--ease-out-soft) motion-reduce:transition-none ${fresh ? "animate-branch-in motion-reduce:animate-none" : ""}`}
      style={{ transform: `translateY(${at * ROW}px)`, height: ROW, transitionDuration: `${GLIDE}ms` }}
    >
      <Guides depth={row.depth} />
      {path !== null ? (
        // The row selects its part. Its arrow is a button of its own, lying over the row's start.
        <>
          <button type="button" aria-pressed={selected} onClick={() => onSelect(path)} className={`item ${shared}`} style={{ paddingLeft: indent.paddingLeft + 14 + 6 }}>
            {content}
          </button>
          {row.canOpen && (
            <button type="button" aria-expanded={row.open} aria-label={`${row.open ? "Close" : "Open"} ${row.label}`} onClick={(event) => onToggle(event.altKey)} className="focus-ring absolute top-0 grid h-full w-5 place-items-center" style={{ left: indent.paddingLeft - 3 }}>
              {arrow}
            </button>
          )}
        </>
      ) : (
        // A row of copies stands for no one part, so a click only opens or closes it.
        <button type="button" aria-expanded={row.open} onClick={(event) => onToggle(event.altKey)} className={`item ${shared}`} style={indent}>
          {arrow}
          {content}
        </button>
      )}
      <Button variant="quiet" size="icon-sm" aria-label={`More for ${name}`} aria-haspopup="menu" aria-expanded={menuOpen} onClick={(event) => onMenu(event.currentTarget)} className={cn("absolute top-0 right-8 text-muted-foreground pointer-coarse:hidden", inSight)}>
        <Ellipsis />
      </Button>
      {/* 2 px in from the row's end, so its icon lines up with the fold button's above. */}
      <Button
        variant="quiet"
        size="icon-sm"
        aria-label={`${hidden ? "Show" : "Hide"} ${name}`}
        onClick={onHide}
        className={cn("absolute top-0 right-0.5 text-muted-foreground", !hiddenHere && cn(inSight, "pointer-coarse:opacity-100"))}
      >
        {hidden ? <EyeOff /> : <Eye />}
      </Button>
    </div>
  );
}

/**
 * Which rows are in view of the scrolling list, with a few extra on each side. The scroll box hands
 * the list over one render late, and again when it is drawn anew, so it is also kept as state: the
 * effects that watch it run again when it comes.
 */
function useRowsInView(count: number) {
  const ref = useRef<HTMLElement>(null);
  const [list, setBox] = useState<HTMLElement | null>(null);
  const setList = useCallback((element: HTMLElement | null) => {
    ref.current = element;
    setBox(element);
  }, []);
  const [view, setView] = useState({ top: 0, height: 800 });
  useEffect(() => {
    const element = list;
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
  }, [list]);
  const first = Math.max(0, Math.floor(view.top / ROW) - EXTRA);
  const last = Math.min(count, Math.ceil((view.top + view.height) / ROW) + EXTRA);
  return { ref, list, setList, first, last };
}
