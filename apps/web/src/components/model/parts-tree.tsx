"use client";

import type { TreeNode } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { ChevronRight, Ellipsis, Eye, EyeOff, X } from "lucide-react";
import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import { type CSSProperties, type MouseEvent, type RefObject, useCallback, useDeferredValue, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { KIND_ICONS } from "@/components/motion/proposal-view";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/search-field";
import { EVEN } from "@/components/look/parts";
import { Segmented } from "@/components/segmented";
import { useLongPress } from "@/hooks/use-long-press";
import { useMedia } from "@/hooks/use-media";
import { EASING_FLUID, GLIDE as GLIDE_CLASS } from "@/lib/glide";
import type { MenuAnchor } from "./part-menu";
import { holdsRow, outermost, rowRange, type Selection, withRow } from "./selection";
import type { ShownHiding } from "./use-hidden-parts";
import { findRows, indexTree, type MoverKind, rowEnds, rowsAbove, rowsBelow, startOpen, stuckRows, type TreeIndex, type TreeRow, visibleRows } from "./tree-rows";

/** Every row has the same height, so the list can draw only the rows in view: slim for a pointer, taller for a finger. */
const ROW = { fine: 24, coarse: 32 };
/** Rows drawn above and below the view, so a quick scroll never shows a gap. */
const EXTRA = 12;

/** Each level sits this far right of the one above. */
const STEP = 11;
/** Where a top row's arrow stands, how wide its place is, and where the row's name starts after it. */
const ARROW = 2;
const ARROW_WIDE = 18;
const NAME = ARROW + ARROW_WIDE;
/** How rows glide when a row above them opens or closes, in ms, and how fast the rows that go fade out. */
const GLIDE = { duration: 320, easing: EASING_FLUID };
const GONE = 140;

/** No fasteners known: one list, so the default never looks like a change. */
const NO_PATHS: readonly string[] = [];

/** Whether row number `at` is inside a row of fasteners that are all hidden. */
function hiddenWithFasteners(rows: readonly TreeRow[], at: number, isHidden: (path: string) => boolean) {
  const fastener = rows[at].fastenerAt;
  return fastener >= 0 && rows[fastener].paths.every(isHidden);
}

/** Whether the sub-assembly the part at `path` sits in is hidden. A top row sits in none. */
function hiddenAbove(path: string, isHidden: (path: string) => boolean) {
  const at = path.lastIndexOf("/");
  return at > 0 && isHidden(path.slice(0, at));
}

/** How many parts a tree has, for the card's title. */
export const partCount = (nodes: TreeNode[]) => nodes.filter((node) => node.kind === "part").length;

/** Which parts a search keeps by whether they show. */
const FILTERS = ["all", "visible", "hidden"] as const;
type FindFilter = (typeof FILTERS)[number];

/**
 * The state of the parts tree: which rows are open, and the search. The card's title row and the
 * tree share it, as the title holds the buttons that search and close every row.
 *
 * The rows above the selected part open as it is selected, so a part chosen in the 3D view is found
 * here. Closing one of them later stays closed. Nothing else ever closes by itself. The `fasteners`,
 * by their paths, share one row in each parent: when they come after the tree, or an answer moves the
 * selected part there, that row opens too. With no words, the search for hidden parts finds those of `isListed`: a film's own list, with a sub-assembly as one row.
 */
export function usePartsTree(nodes: TreeNode[], selected: string | null, { isHidden, isListed = isHidden }: Pick<ShownHiding, "isHidden" | "isListed">, fasteners: readonly string[] = NO_PATHS) {
  const index = useMemo(() => indexTree(nodes, new Set(fasteners)), [nodes, fasteners]);
  const first = useMemo(() => startOpen(index), [index]);
  const [open, setOpen] = useState(first);
  /** The part whose rows were opened last, and the rows it stood under. */
  const [shownFor, setShownFor] = useState<{ part: string | null; index: TreeIndex; above: readonly string[] }>({ part: null, index, above: NO_PATHS });
  if (selected !== shownFor.part || index !== shownFor.index) {
    const above = selected === null ? NO_PATHS : rowsAbove(index, selected);
    const before = selected === shownFor.part ? shownFor.above : NO_PATHS;
    setShownFor({ part: selected, index, above });
    const more = above.filter((key) => !before.includes(key));
    if (more.length > 0) setOpen((current) => new Set([...current, ...more]));
  }
  const [finding, setFinding] = useState(false);
  const [asked, setAsked] = useState(0);
  const [words, setWords] = useState("");
  const [filter, setFilter] = useState<FindFilter>("all");
  // Typing stays quick on a tree of 16,680 parts: the list catches up a moment later.
  const typed = useDeferredValue(words.trim().toLowerCase());
  const found = useMemo(() => {
    if (!typed && filter === "all") return null;
    return findRows(index, (node) => (!typed || node.name.toLowerCase().includes(typed)) && (filter === "all" || (filter === "visible" ? !isHidden(node.path) : (typed ? isHidden : isListed)(node.path))));
  }, [index, typed, filter, isHidden, isListed]);
  const rows = useMemo(() => visibleRows(index, open, found?.keep), [index, open, found]);
  const ends = useMemo(() => rowEnds(rows), [rows]);
  /** Counts the times you opened or closed rows: only then the rows glide to their new places. */
  const [glides, setGlides] = useState(0);
  /** The rows that were just closed, each with the place it had: they fade out while the rows below glide up. */
  const [gone, setGone] = useState<readonly { row: TreeRow; at: number }[]>([]);
  const forget = useCallback(() => setGone([]), []);
  return {
    rows,
    ends,
    /** The rows the selected part stands under: another list when it moved to another place. */
    above: shownFor.above.join(),
    glides,
    gone,
    forget,
    /** Opens or closes a row, or with `all` the row and every row inside it. */
    toggle(row: TreeRow, all = false) {
      const at = rows.findIndex((shown) => shown.key === row.key);
      setGlides((count) => count + 1);
      setGone(row.open && found === null && at >= 0 ? rows.slice(at + 1, ends[at]).map((closed, below) => ({ row: closed, at: at + 1 + below })) : []);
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
    collapse() {
      setGlides((count) => count + 1);
      const stay = new Set(visibleRows(index, first).map((row) => row.key));
      setGone(rows.flatMap((row, at) => (stay.has(row.key) ? [] : [{ row, at }])));
      setOpen(first);
    },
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
 * A row is slim and says only what helps: its name, and at its end how many parts are inside it, or
 * "×4" for copies. The part or sub-assembly a belt or moving group names has that motion's small icon
 * (`kindOf`). The rows above the first one in sight stay on top while you scroll inside them, and a
 * click on one goes back to it. The fasteners of one sub-assembly share a row at its end.
 *
 * A click on a row selects its part or sub-assembly. With Shift it selects every row from the last one you clicked,
 * and with ⌘ or Ctrl it adds the row or takes it out (`onSelectAll`), also a row of copies. The arrow before it opens and closes it,
 * with Alt every row inside it too. A click on a row of copies or fasteners opens or closes it. `selected` are
 * the paths of the selected ones, whose rows are raised, and the list scrolls to `lead`.
 *
 * The search opens below the title with a small pop. It keeps the rows whose name has the words,
 * with the levels above them, and marks the words. The three choices under it keep all parts, the
 * parts that show or the hidden ones. Enter selects the first row found, and Escape clears the words, then closes it.
 *
 * An eye at the end of a row hides its part, sub-assembly or copies in the 3D view, and shows them
 * again with `onHide`. It takes the count's place on the row you point at or that has focus, and always shows on a phone, so
 * the column stays calm. A hidden row stays, greyed. Only the row you hid keeps its crossed eye in
 * sight: the rows inside it are just grey, and so are the fasteners, which hide as a group, and every row Show only left out (`showingOnly`). `isHidden` says whether
 * a part is hidden, also by a sub-assembly it sits in.
 *
 * A right-click on a row, a long press on a touch screen, or its "..." while you point at it, opens
 * its menu with `onMenu`. A row
 * that stands for one part or sub-assembly selects it first, unless it is one of several selected: then the menu is theirs. `menuFor` is the row whose menu is open,
 * which keeps its buttons in sight.
 *
 * To screen readers it is a list, whose rows say their depth and place. A row that opens holds a
 * button that says whether it is open. Tab moves between the buttons.
 */
export function PartsTree({
  tree,
  label,
  selected,
  lead,
  onSelect,
  onSelectAll,
  isHidden,
  onHide,
  onMenu,
  menuFor,
  showingOnly,
  kindOf,
}: {
  tree: PartsTreeState;
  label: string;
  selected: readonly string[];
  lead: string | null;
  onSelect: (path: string) => void;
  /** Selects several. Undefined while a click on a row does something else, such as add it to a new motion. */
  onSelectAll?: (selection: Selection) => void;
  isHidden: (path: string) => boolean;
  /** Undefined where you can't change what is hidden: then no row has an eye to click. */
  onHide?: (paths: string[]) => void;
  onMenu: (row: TreeRow, anchor: MenuAnchor) => void;
  menuFor: string | null;
  showingOnly: boolean;
  /** What moves the part or sub-assembly at a path, when a belt or moving group names it: see `moverKinds`. */
  kindOf?: (path: string) => MoverKind | undefined;
}) {
  const { rows, ends, gone, forget, find } = tree;
  // The first HTML guesses a pointer. A finger needs taller rows.
  const high = useMedia("(pointer: coarse)", false) ? ROW.coarse : ROW.fine;
  const still = useReducedMotion() === true;
  const { ref, list, setList, top, first, last } = useRowsInView(rows.length, high);
  const lines = useRef<HTMLDivElement>(null);
  useRowGlide(lines, rows, tree.glides, high, still);
  const stuck = stuckRows(rows, ends, top, high);
  const stuckHigh = stuck.length === 0 ? 0 : stuck.at(-1)!.y + high;

  /** Scrolls so row number `at` shows right under the rows that stay on top of it. */
  const goTo = (at: number) => ref.current?.scrollTo({ top: Math.max(0, (at - rows[at].depth) * high), behavior: still ? "auto" : "smooth" });
  // The selected row comes into view, under the rows that stay on top, with a row to spare on each side.
  const selectedAt = useMemo(() => (lead === null ? -1 : rows.findIndex((row) => row.path === lead)), [rows, lead]);
  const showSelected = useEffectEvent(() => {
    const box = ref.current;
    if (!box || selectedAt < 0) return;
    const highest = Math.max(0, (selectedAt - rows[selectedAt].depth - 1) * high);
    const lowest = (selectedAt + 2) * high - box.clientHeight;
    const to = highest < box.scrollTop ? highest : lowest > box.scrollTop ? lowest : undefined;
    if (to === undefined) return;
    // A row close by is scrolled to; one far away shows at once.
    box.scrollTo({ top: to, behavior: still || Math.abs(to - box.scrollTop) > 2 * box.clientHeight ? "auto" : "smooth" });
  });
  // Only when another part leads, or it moved into another row: opening and closing rows never moves the list.
  useEffect(() => showSelected(), [list, lead, tree.above]);
  // New words start the list from its top. With the words gone, the list goes back to the selected row.
  const startAgain = useEffectEvent(() => {
    if (ref.current) ref.current.scrollTop = 0;
    if (find.typed === "") showSelected();
  });
  useEffect(() => startAgain(), [list, find.typed, find.filter]);

  // The closed rows are forgotten once they faded out.
  useEffect(() => {
    if (gone.length === 0) return;
    const done = setTimeout(forget, GONE);
    return () => clearTimeout(done);
  }, [gone, forget]);

  const chosen = useMemo(() => new Set(selected), [selected]);
  /** Whether all a row stands for is selected. An open row of copies or fasteners leaves that to the rows under it. */
  const isChosen = (row: TreeRow) => chosen.size > 0 && !(row.path === null && row.open) && row.paths.every((path) => chosen.has(path));
  /** The row clicked last, by its key: Shift selects from there. A part chosen in the 3D view moves it too. */
  const from = useRef<string | null>(null);
  useEffect(() => {
    if (lead !== null) from.current = lead;
  }, [lead]);
  /** A click on a row with a key held selects several. Gives whether it did: a plain click is the row's own. */
  const clickMany = (row: TreeRow, event: MouseEvent) => {
    if (!onSelectAll) return false;
    if (event.metaKey || event.ctrlKey) {
      from.current = row.key;
      onSelectAll(withRow(selected, row));
      return true;
    }
    if (!event.shiftKey) return false;
    const start = selected.length === 0 ? -1 : rows.findIndex((one) => one.key === from.current);
    const at = rows.findIndex((one) => one.key === row.key);
    if (start < 0) from.current = row.key;
    onSelectAll({ paths: rowRange(rows, start < 0 ? at : start, at), lead });
    return true;
  };
  const select = (path: string) => {
    from.current = path;
    onSelect(path);
  };

  const pickFirst = () => {
    const words = find.typed;
    const hit = rows.find((row) => row.path !== null && row.label.toLowerCase().includes(words));
    if (hit?.path) onSelect(hit.path);
  };
  const faceOf = (row: TreeRow) => ({ row, words: find.typed, kind: kindOf?.(row.paths[0]), hidden: row.paths.every(isHidden) });
  const menu = (row: TreeRow, anchor: MenuAnchor) => {
    if (row.path !== null && !(outermost(selected).length > 1 && holdsRow(selected, row))) select(row.path);
    onMenu(row, anchor);
  };

  return (
    <>
      <FindRow find={find} onEnter={pickFirst} />
      {find.found === 0 ? (
        <p className="px-3 pb-3 text-(length:--fs-row) text-muted-foreground">{find.typed ? t("model.tree.noneNamed", { words: find.words.trim() }) : t("model.tree.noneHere")}</p>
      ) : (
        <div data-guide="parts" className="guide-area relative flex min-h-0 flex-auto flex-col text-(length:--fs-row) pointer-coarse:text-(length:--fs-name)" style={{ "--stuck": `${stuckHigh}px` } as CSSProperties}>
          <ScrollArea viewportRef={setList} className="flex-auto" viewportClassName="tree-view px-1 pb-2.5">
            <div ref={lines} role="list" aria-label={label} className="relative isolate" style={{ height: rows.length * high }}>
              {gone.map(({ row, at }) => at >= first && at < last && <GoneRow key={`gone:${row.key}`} {...faceOf(row)} at={at} high={high} />)}
              {rows.slice(first, last).map((row, at) => (
                <Row
                  key={row.key}
                  {...faceOf(row)}
                  at={first + at}
                  high={high}
                  count={rows.length}
                  onToggle={(all) => tree.toggle(row, all)}
                  selected={isChosen(row)}
                  onSelect={select}
                  onMany={(event) => clickMany(row, event)}
                  hiddenHere={!showingOnly && !row.fasteners && row.paths.every(isHidden) && !hiddenAbove(row.paths[0], isHidden) && !hiddenWithFasteners(rows, first + at, isHidden)}
                  onHide={onHide && (() => onHide(row.paths))}
                  onMenu={(anchor) => menu(row, anchor)}
                  menuOpen={menuFor === row.key}
                />
              ))}
            </div>
          </ScrollArea>
          {/* Only for the eye: the rows themselves are in the list, a little further up. */}
          {stuck.length > 0 && (
            <div aria-hidden className="pointer-events-none absolute inset-x-1 top-0">
              {stuck.map(({ at, y }, depth) => (
                <StuckRow
                  key={rows[at].key}
                  {...faceOf(rows[at])}
                  high={high}
                  top={depth * high}
                  slid={y - depth * high}
                  selected={isChosen(rows[at])}
                  onGo={(event) => {
                    if (clickMany(rows[at], event)) return;
                    if (rows[at].path !== null) select(rows[at].path);
                    goTo(at);
                  }}
                  onShut={(all) => {
                    if (ref.current) ref.current.scrollTop = Math.max(0, (at - rows[at].depth) * high);
                    tree.toggle(rows[at], all);
                  }}
                  onMenu={(anchor) => menu(rows[at], anchor)}
                />
              ))}
              <span className="tree-edge absolute -inset-x-1 h-px" style={{ top: stuckHigh }} />
            </div>
          )}
        </div>
      )}
    </>
  );
}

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
          label={t("model.tree.search")}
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
          end={find.found !== null || find.words ? (
            <>
              {find.found !== null && <span className="px-1 text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">{t("model.tree.found", { count: find.found })}</span>}
              {find.words && (
                <Button variant="quiet" size="icon-sm" aria-label={t("shell.clearSearch")} onClick={() => { find.setWords(""); input.current?.focus(); }}>
                  <X />
                </Button>
              )}
            </>
          ) : undefined}
        />
        <div className={cn("px-2.5 pb-2.5 transition-[translate,opacity] duration-300 ease-(--ease-pop) motion-reduce:transition-none", !find.shown && "-translate-y-2 opacity-0")}>
          <Segmented label={t("model.tree.keep")} size="sm" value={find.filter} onChange={find.setFilter} choices={FILTERS.map((value) => ({ value, label: t(`model.tree.filters.${value}`) }))} className={EVEN} />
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

/** The guide lines left of a row: one straight, faint line for each level above it, under that level's arrow. */
function Guides({ depth, high }: { depth: number; high: number }) {
  if (depth === 0) return null;
  const middle = ARROW + ARROW_WIDE / 2 + 0.5;
  const lines = Array.from({ length: depth }, (_, level) => `M${middle + level * STEP} 0V${high}`);
  return (
    <svg aria-hidden width={middle + depth * STEP} height={high} className="pointer-events-none absolute top-0 left-0 fill-none stroke-(--edge)">
      <path d={lines.join("")} />
    </svg>
  );
}

/** What a row shows: its row, the words you search for, what moves it, and whether it is hidden. */
type Face = { row: TreeRow; words: string; kind: MoverKind | undefined; hidden: boolean };

/** How many parts a row stands for: "×4" for copies, 1,814 for what is inside a sub-assembly. Nothing for one part. */
const amount = (row: TreeRow) => (row.fasteners ? numberText(row.copies) : row.copies > 1 ? `×${numberText(row.copies)}` : row.inside > 0 ? numberText(row.inside) : "");

/** A row's name, its motion's icon and its amount. The amount steps aside for the row's buttons. */
function RowFace({ row, words, kind, hidden }: Face) {
  const Icon = kind && KIND_ICONS[kind];
  return (
    <>
      <span className={cn("min-w-0 flex-1 truncate", hidden || row.fasteners ? "text-muted-foreground" : row.kind === "part" && "text-foreground/80")}>
        <Marked text={row.label} words={words} />
      </span>
      {Icon && <Icon aria-hidden size={11} data-moves={kind} className={cn("shrink-0", hidden && "opacity-50")} />}
      {/* Screen readers hear the copies with the name. A sub-assembly's name stays its own. */}
      <span aria-hidden={row.copies === 1 || undefined} className="tree-amount shrink-0 text-right text-(length:--fs-note) text-muted-foreground tabular-nums">
        {amount(row)}
      </span>
    </>
  );
}

const arrowOf = (row: TreeRow) => <ChevronRight aria-hidden className={cn("size-3 shrink-0 text-muted-foreground transition-transform", GLIDE_CLASS, row.open && "rotate-90")} />;
/** The place of a row's arrow, over the start of the row. */
const arrowAt = (row: TreeRow) => ({ left: ARROW + row.depth * STEP, width: ARROW_WIDE });
/** Where a row's fill starts: just right of the last guide line. A top row has none. */
const fillFrom = (row: TreeRow) => ({ "--row-in": `${row.depth === 0 ? 0 : ARROW + 1 + row.depth * STEP}px` }) as CSSProperties;
const nameAt = (row: TreeRow) => ({ paddingLeft: NAME + row.depth * STEP });

/**
 * Row number `at` of `count`. Only the rows in view are drawn, so each says its place. A row glides
 * to its new place when a row above opens or closes, and a row that is new fades in (`useRowGlide`).
 */
function Row({
  row,
  at,
  high,
  count,
  onToggle,
  selected,
  onSelect,
  onMany,
  hiddenHere,
  onHide,
  onMenu,
  menuOpen,
  ...face
}: Face & {
  at: number;
  high: number;
  count: number;
  onToggle: (all: boolean) => void;
  selected: boolean;
  onSelect: (path: string) => void;
  /** A click that may select several: gives whether it did. */
  onMany: (event: MouseEvent) => boolean;
  /** Hidden itself, not only by a row above it: its crossed eye stays in sight. */
  hiddenHere: boolean;
  onHide?: () => void;
  onMenu: (anchor: MenuAnchor) => void;
  menuOpen: boolean;
}) {
  const { hidden } = face;
  // Each row leaves room for its "..." and its eye while they show, and for the eye that stays on a row you hid or on a phone.
  const shared = cn("tree-hit flex size-full items-center gap-1.5 text-left pointer-coarse:pr-9", hiddenHere ? "pr-7" : "pr-2");
  // The row's buttons show while you point at the row, it has focus, or its menu is open.
  const inSight = "tree-act";
  const part = `${row.label}${row.copies > 1 ? ` ×${row.copies}` : ""}`;
  const more = row.fasteners ? t("model.tree.moreFasteners", { count: row.copies }) : t("model.tree.more", { part });
  const hide = row.fasteners ? t(hidden ? "model.tree.showFasteners" : "model.tree.hideFasteners", { count: row.copies }) : t(hidden ? "model.tree.showPart" : "model.tree.hidePart", { part });
  const { path } = row;
  const { touching, ...press } = useLongPress(onMenu);
  const small = "absolute inset-y-0 my-auto size-5 active:not-aria-[haspopup]:translate-y-0 pointer-coarse:size-8 [&_svg:not([class*='size-'])]:size-3 pointer-coarse:[&_svg:not([class*='size-'])]:size-4";
  return (
    <div
      role="listitem"
      aria-label={row.label}
      aria-level={row.depth + 1}
      aria-posinset={at + 1}
      aria-setsize={count}
      data-row={row.key}
      data-menu={menuOpen || undefined}
      {...press}
      onContextMenu={(event) => {
        event.preventDefault();
        // A long press on a touch screen opens the menu by its own timer.
        if (!touching()) onMenu({ x: event.clientX, y: event.clientY });
      }}
      className="tree-row absolute inset-x-0 top-0 [-webkit-touch-callout:none]"
      style={{ ...fillFrom(row), transform: `translateY(${at * high}px)`, height: high }}
    >
      <Guides depth={row.depth} high={high} />
      {path !== null ? (
        // The row selects its part. Its arrow is a button of its own, lying over the row's start.
        <>
          <button type="button" data-name data-says={row.label} aria-pressed={selected} onClick={(event) => onMany(event) || onSelect(path)} className={shared} style={nameAt(row)}>
            <RowFace row={row} {...face} />
          </button>
          {row.canOpen && (
            <button type="button" aria-expanded={row.open} aria-label={t(row.open ? "model.tree.closePart" : "model.tree.openPart", { part: row.label })} onClick={(event) => onToggle(event.altKey)} className="tree-hit absolute top-0 grid h-full place-items-center" style={arrowAt(row)}>
              {arrowOf(row)}
            </button>
          )}
        </>
      ) : (
        // A row of copies or fasteners stands for no one part, so a click only opens or closes it.
        <button type="button" aria-expanded={row.open} data-name data-says={row.label} aria-pressed={selected || undefined} onClick={(event) => onMany(event) || onToggle(event.altKey)} className={shared} style={nameAt(row)}>
          <span className="absolute grid h-full place-items-center" style={arrowAt(row)}>
            {arrowOf(row)}
          </span>
          <RowFace row={row} {...face} />
        </button>
      )}
      <Button variant="quiet" size="icon-sm" aria-label={more} aria-haspopup="menu" aria-expanded={menuOpen} onClick={(event) => onMenu(event.currentTarget)} className={cn(small, inSight, onHide || hiddenHere ? "right-6" : "right-0.5", "pointer-coarse:hidden")}>
        <Ellipsis />
      </Button>
      {onHide ? (
        <Button variant="quiet" size="icon-sm" aria-label={hide} onClick={onHide} className={cn(small, "right-0.5", !hiddenHere && inSight)}>
          {hidden ? <EyeOff /> : <Eye />}
        </Button>
      ) : (
        hiddenHere && <EyeOff aria-label={t("model.tree.filters.hidden")} className="pointer-events-none absolute inset-y-0 right-1.5 my-auto size-3 text-muted-foreground" />
      )}
    </div>
  );
}

/** A row that was just closed, where it stood: only its look, fading out. */
function GoneRow({ row, at, high, ...face }: Face & { at: number; high: number }) {
  return (
    <div aria-hidden className="tree-gone pointer-events-none absolute inset-x-0 top-0" style={{ transform: `translateY(${at * high}px)`, height: high }}>
      <Guides depth={row.depth} high={high} />
      <div className="flex size-full items-center gap-1.5 pr-2" style={nameAt(row)}>
        <RowFace row={row} {...face} />
      </div>
    </div>
  );
}

/**
 * A row that stays on top while you scroll inside it, `slid` up as its last row leaves. A click goes
 * to the row itself, and its arrow closes it.
 */
function StuckRow({ row, high, top, slid, selected, onGo, onShut, onMenu, ...face }: Face & { high: number; top: number; slid: number; selected: boolean; onGo: (event: MouseEvent) => void; onShut: (all: boolean) => void; onMenu: (anchor: MenuAnchor) => void }) {
  return (
    <div className="pointer-events-auto absolute inset-x-0 overflow-y-clip" style={{ top, height: high }}>
      <div
          onContextMenu={(event) => {
          event.preventDefault();
          onMenu({ x: event.clientX, y: event.clientY });
        }}
        className="tree-row relative size-full"
        style={{ ...fillFrom(row), transform: `translateY(${slid}px)` }}
      >
        <Guides depth={row.depth} high={high} />
        <button type="button" tabIndex={-1} data-says={row.label} data-chosen={selected || undefined} onClick={onGo} className="tree-hit flex size-full items-center gap-1.5 pr-2 text-left" style={nameAt(row)}>
          <RowFace row={row} {...face} />
        </button>
        <button type="button" tabIndex={-1} onClick={(event) => onShut(event.altKey)} className="tree-hit absolute top-0 grid h-full place-items-center" style={arrowAt(row)}>
          {arrowOf(row)}
        </button>
      </div>
    </div>
  );
}

/**
 * Glides the rows in view to their new places when you open or close a row (`glides` counts that):
 * each comes from where it was, and a new one fades in. Moved by the browser's own animations, by
 * transform and opacity only, so it stays smooth beside a 3D view. A search changes the rows at once.
 */
function useRowGlide(box: RefObject<HTMLElement | null>, rows: readonly TreeRow[], glides: number, high: number, still: boolean) {
  const was = useRef<{ glides: number; rows: readonly TreeRow[] }>(undefined);
  useLayoutEffect(() => {
    const before = was.current;
    was.current = { glides, rows };
    if (!before || before.glides === glides || still || !box.current) return;
    const prior = new Map(before.rows.map((row, at) => [row.key, at]));
    const places = new Map(rows.map((row, at) => [row.key, at]));
    // A row from far out of sight comes from just past the edge, not from thousands of rows away.
    const furthest = window.innerHeight / 2;
    for (const element of box.current.querySelectorAll<HTMLElement>("[data-row]")) {
      const now = places.get(element.dataset.row!);
      const then = prior.get(element.dataset.row!);
      if (now === undefined || now === then) continue;
      if (then === undefined) {
        element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 60, easing: "ease-out", fill: "backwards" });
        continue;
      }
      const moved = Math.max(-furthest, Math.min(furthest, (then - now) * high));
      element.animate([{ transform: `translateY(${now * high + moved}px)` }, { transform: `translateY(${now * high}px)` }], GLIDE);
    }
  }, [box, rows, glides, high, still]);
}

/**
 * Which rows are in view of the scrolling list, with a few extra on each side. The scroll box hands
 * the list over one render late, and again when it is drawn anew, so it is also kept as state: the
 * effects that watch it run again when it comes.
 */
function useRowsInView(count: number, high: number) {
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
  const first = Math.max(0, Math.floor(view.top / high) - EXTRA);
  const last = Math.min(count, Math.ceil((view.top + view.height) / high) + EXTRA);
  return { ref, list, setList, top: view.top, first, last };
}
