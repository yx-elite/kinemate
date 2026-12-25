"use client";

import { type Held, type MotionFile, type MotionStep, ownerOf, startOfCycle, type Timing, waitsFor } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Minus, Plus, Scan } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { type MouseEvent as ReactMouseEvent, type PointerEvent, type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Tool } from "@/components/model/stage-tools";
import { useSavedChoices } from "@/components/saved-choices";
import { SearchField } from "@/components/search-field";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useBox } from "@/hooks/use-box";
import { lessMotion } from "@/lib/glide";
import { approvedOf } from "./approve-check";
import { HoverCard } from "./hover-card";
import { KinoraCursor } from "./kinora-cursor";
import { barOf, foldedBar, HeadLane, Lane, longOf, placeOf, type Scale, SIZES } from "./lane";
import { NUDGE, type Row, type Section, startAt } from "./layout";
import { type LinkMap, Links, LiveLinks, PointedLinks } from "./links";
import { RowName, SectionName } from "./names";
import { LEAST_WINDOW, Overview, WHOLE } from "./overview";
import { pointedStore } from "./pointed";
import { GridLines, LABEL_PAD, marksOf, RulerMarks } from "./ruler";
import { barWords, type Hue, plain, roundsOf, signsOf, standsNow, startsFrom } from "./rows";
import { NAMES, type RowScale, SNAP } from "./scale";
import type { Phase, Player } from "./use-player";
import { PAD, sharp, useWindow } from "./use-window";
import { type wordsFor, writer } from "./words";

/** The height of the ruler. */
const RULER = 18;
/** How much one press of a zoom button zooms. */
const ZOOM_STEP = 5 / 3;
/** How far across the view the playhead gets while the cycle plays, as a share of it: from there on it stands still and the bars go by. */
const FOLLOW = 0.7;
/** Where the view puts a time it jumps to, as a share of its width. */
const LEAD = 0.3;
/** How far over and under the view rows are drawn, and how far it scrolls before more are, in pixels. */
const MORE_ROWS = 260;
const ROWS_STEP = 100;
/** How long a line that goes stays, to fade while those under it glide over it, in ms. */
const LEAVES_MS = 320;
/** How often a row that moves says where it stands while the cycle plays, in ms. */
const STANDS_MS = 80;
/** The time over the playhead is this wide for each of its letters, plus its sides, in pixels. */
const CLOCK = { letter: 6.4, sides: 10 };

type Props = {
  motion: MotionFile;
  timing: Timing;
  sections: readonly Section[];
  /** Each row's colour. */
  hues: ReadonlyMap<string, Hue>;
  phase: Phase;
  player: Player;
  words: ReturnType<typeof wordsFor>;
  selected: string | null;
  onSelect: (step: MotionStep) => void;
  folded: ReadonlySet<string>;
  onFold: (section: string) => void;
  /** What you look for among the rows, and how many there are with nothing typed. */
  find: string;
  onFind: (text: string) => void;
  count: number;
  /** How wide the names stand left of the bars, in pixels. */
  names?: number;
  /** Where the zoom buttons go: the timeline's bar. */
  tools: HTMLElement | null;
  /**
   * For a cycle you may change: hears the step as you drag its bar or pull its right edge, and once
   * more with `done` when you let go. `base` is the cycle as saved, which the step snaps against.
   */
  onDrag?: (step: MotionStep, done: boolean) => void;
  base: Timing;
  /** Approves every step of a row, or takes the approval away when all are approved. Undefined where you can't. */
  onApprove?: (row: Row) => void;
  /** Hears a right-click on a step's bar or on a row's name, and where, to open its menu. */
  onMenu?: (on: { step: MotionStep } | { row: Row }, at: { x: number; y: number }) => void;
  /** Adds a step on a row: at `seconds`, or at the playhead when left out. Undefined where you can't change the cycle. */
  onAdd?: (row: Row, seconds?: number) => void;
  /** Who holds each carried thing through the cycle, by its id: its row shows each holder from when it takes the thing. */
  held?: ReadonlyMap<string, readonly Held[]>;
  /**
   * Kinora's change that waits for your Accept: the steps it changes or adds (`ids`) are drawn
   * see-through where they would be, and each changed or removed step's old place (`was`, on the row
   * of what it moves) as a dashed outline.
   */
  ghost?: Ghost;
  /** Kinora's cursor, on the bar of step `step`: at its start or its right edge, and whether it holds it. */
  cursor?: Cursor | null;
  /** Seconds the ruler shows at least, so the scale holds while Kinora's cursor acts and the old places show. */
  least?: number;
  /** Whether the critical path stands out: the steps that decide the cycle time keep their colour, and the others step back. */
  chainOn?: boolean;
  /** Whether every line between two steps shows, and not only those of the step you chose or point at. */
  linksOn?: boolean;
  /** Whether the timeline is folded, so nothing of it shows: then nothing in it moves along with the playhead. */
  idle?: boolean;
  /** The camera's row, pinned under the ruler: what draws it at the ruler's scale, and the chosen shot's own step, which a line ties it to. */
  camera?: { row: (scale: RowScale) => ReactNode; tie: { from: number; step: string } | null };
};

export type Ghost = { ids: ReadonlySet<string>; was: readonly { id: string; owner: string; start: number; end: number }[] };
export type Cursor = { step: string; grip: "start" | "end"; held: boolean };

/** How far, in pixels, the pointer goes before a press on a bar becomes a drag. */
const DRAG_AFTER = 3;

/** One line of the timeline: a section's heading, or one row under it, and where it stands from the top. */
type Line = { key: string; top: number; tall: number } & ({ kind: "section"; section: Section; folded: boolean } | { kind: "row"; row: Row });

/** The step, or the row, an event came from: every bar and lane says its id, so the chart needs one ear for them all. */
const idFrom = (event: { target: EventTarget }, what: "step" | "row") => (event.target instanceof Element ? event.target.closest<HTMLElement>(`[data-${what}]`)?.dataset[what] : undefined);

/**
 * The cycle as a timing chart: a row for each belt and group, under its station, and for each thing
 * the machine carries, with who holds it written along its row. Each row has its colour. A bar for
 * each step says what it does; the one that runs fills up to the playhead, and a dashed line runs on
 * to the next step while a row waits. Point at a bar to read what it is and see the lines from the
 * step it waits for and to those that wait for it; click it to choose its step. Click the ruler, or
 * drag along it, to move the playhead.
 *
 * The camera's row (`camera`) stays right under the ruler while the rows scroll.
 *
 * A long cycle opens zoomed in, and the bars go by while it plays. The strip over the ruler shows the
 * whole cycle and which part is in sight. Zoom with its window's ends, the buttons, a pinch, or Ctrl or ⌘
 * and the wheel, round the pointer. The names stay, and a folded section shows all its steps on its heading.
 *
 * While it plays nothing is laid out: the playhead, the bars' fills, the scrolling lanes and the window
 * over the strip are moved by transform, outside React, and React draws only the rows whose steps
 * start or end, and only what is near the view.
 */
export function TimelineChart({ motion, timing, sections, hues, phase, player, words, selected, onSelect, folded, onFold, find, onFind, count, names = NAMES, tools, onDrag, base, onApprove, onAdd, onMenu, held: holders, ghost, cursor, least = 0, chainOn = false, linksOn = false, idle = false, camera }: Props) {
  const sizes = SIZES[useSavedChoices().choices.textSize];
  const { times } = timing;
  const root = useRef<HTMLDivElement>(null);
  const ruler = useRef<HTMLDivElement>(null);
  const width = useBox(ruler)?.width ?? 0;
  // The scale holds while you drag: a shorter cycle never zooms the bars out from under the pointer.
  const span = Math.max(timing.cycle, base.cycle, motion.target ?? 0, least) || 1;

  /** The layers that go sideways: the ruler's marks and the lanes. */
  const marksLayer = useRef<HTMLDivElement>(null);
  const lanesLayer = useRef<HTMLDivElement>(null);
  const whole = useRef<HTMLDivElement>(null);
  const [pointed] = useState(pointedStore);
  /** Everything that moves outside React, found again after each drawing: see `collect`. */
  const parts = useRef<Parts>(NO_PARTS);
  /** Where the playhead is, and when a row last said where it stands. */
  const seconds = useRef(0);
  const stoodAt = useRef(0);
  /** The place and scale the bars were last put at. */
  const stoodFor = useRef("");

  /** Writes the time over the playhead, and where a slide and a turn stand. */
  const [write] = useState(() => ({
    clock: writer((seconds) => t("when.seconds", { seconds }), 2),
    slide: writer((value) => t("common.mm", { value }), 0),
    turn: writer((value) => t("common.degrees", { value }), 1),
  }));

  /** Puts everything that scrolls sideways in its place, each time the view moves: set below, once all it needs is there. */
  const onMoved = useRef(() => {});
  const view = useWindow({ span, width, letters: sizes.letters, onMoved });
  const { perSecond, wide, zoomed, scroll } = view;
  const scale = useMemo((): Scale => ({ perSecond, from: view.from, to: view.to, wide }), [perSecond, view.from, view.to, wide]);
  /** Where a time stands, on a whole pixel, so edges and marks stay sharp on a plain monitor. */
  const px = (at: number) => placeOf(at, perSecond);
  const froms = useMemo(() => startsFrom(motion, times), [motion, times]);
  const chain = useMemo(() => new Set(timing.chain), [timing.chain]);
  const stepById = useMemo(() => new Map(motion.steps.map((step) => [step.id, step])), [motion.steps]);
  const rowById = useMemo(() => new Map(sections.flatMap((section) => section.rows.map((row) => [row.id, row] as const))), [sections]);
  /** What each step's bar may say, longest first, such as "Down to pick", "Down" and "36°". */
  const labels = useMemo(() => new Map(motion.steps.map((step) => [step.id, barWords(step, words.label(step, froms.get(step.id)))])), [motion.steps, froms, words]);
  const rounds = useMemo(() => new Map(sections.map((section) => [section.name, roundsOf(section, times)])), [sections, times]);

  const slide = () => {
    const move = `translateX(${-scroll.current}px)`;
    if (marksLayer.current) marksLayer.current.style.transform = move;
    if (lanesLayer.current) lanesLayer.current.style.transform = move;
    for (const layer of parts.current.slides) layer.style.transform = move;
    keepWords(parts.current.words, scroll.current, width);
    placeWindow(parts.current, view.sight(), span, width);
    // The bar under the pointer went elsewhere: its card goes. A drawing in the same place leaves it.
    const at = `${scroll.current}|${perSecond}`;
    if (stoodFor.current !== at) pointed.put(null);
    stoodFor.current = at;
    paint(seconds.current);
  };

  /** Puts all that stands at the playhead where it is at `now` seconds, by transform only. */
  const paint = (now: number) => {
    const at = parts.current;
    const x = px(now) - scroll.current;
    const seen = x >= -0.5 && x <= width + 0.5;
    if (at.head) {
      at.head.style.visibility = seen ? "" : "hidden";
      at.head.style.transform = `translateX(${x}px)`;
    }
    if (at.clock) {
      const text = write.clock(now);
      if (at.clock.textContent !== text) at.clock.textContent = text;
      const wide = Math.ceil(text.length * CLOCK.letter + CLOCK.sides);
      const left = sharp(Math.max(0, Math.min(width - wide, x + 0.5 - wide / 2)));
      at.clock.style.width = `${wide}px`;
      at.clock.style.transform = `translateX(${left}px)`;
      at.clock.style.visibility = seen ? "" : "hidden";
      // A number under the time, or cut by the view's edge, steps aside.
      for (const label of at.labels) {
        const x = label.x - scroll.current;
        hide(label, x < -LABEL_PAD || (seen && x + label.wide > left - 4 && x < left + wide + 2));
      }
    }
    if (at.wholeHead) at.wholeHead.style.transform = `translateX(${((now / span) * (width - 1.5)).toFixed(1)}px)`;
    for (const { element, start, end } of at.fills) element.style.transform = `translateX(${((Math.max(0, Math.min(1, (now - start) / (end - start))) - 1) * 100).toFixed(2)}%)`;
    for (const add of at.adds) add.style.transform = `translateX(${px(now) - 12}px)`;
  };
  /** Writes where each slide and turn near the view stands: all of them, or only those that move now. */
  const stand = (now: number, all: boolean) => {
    for (const { element, id } of parts.current.stands) {
      const row = rowById.get(id);
      const group = motion.groups.find((found) => found.id === id);
      if (!row || !group || group.kind === "carried" || (!all && !row.steps.some((step) => phase.running.has(step.id)))) continue;
      const value = write[group.kind](standsNow(row.steps, times, froms, startOfCycle(group), now));
      if (element.dataset.value !== value) element.dataset.value = value;
    }
  };

  /** Whether you scrub the ruler now, and whether the view goes along with the playhead: not after you looked elsewhere, until the playhead is in sight again. */
  const scrubbing = useRef(false);
  const follows = useRef(true);
  /** Glides to `at` seconds, with a little of what was before it in sight. */
  const lead = (at: number) => {
    const wide = width / perSecond;
    const from = Math.max(-PAD / perSecond, at - wide * LEAD);
    view.glideTo(from, from + wide);
  };
  const frame = useEffectEvent((now: number) => {
    const by = now - seconds.current;
    seconds.current = now;
    if (idle) return;
    paint(now);
    const stamp = performance.now();
    const jumped = by < 0 || by > 0.5 || !player.playing;
    if (jumped || stamp - stoodAt.current > STANDS_MS) {
      stoodAt.current = stamp;
      stand(now, jumped);
    }
    if (by === 0 || scrubbing.current || !zoomed || view.gliding()) return;
    const x = px(now) - scroll.current;
    if (!player.playing) {
      if (x < 0 || x > width - PAD) lead(now);
    } else if (!follows.current) follows.current = x >= 0 && x <= width * FOLLOW;
    else if (x > width * FOLLOW) view.scrollTo(px(now) - Math.round(width * FOLLOW));
    else if (x < 0) lead(now);
  });
  const { onFrame } = player;
  useEffect(() => onFrame(frame), [onFrame]);
  // Play brings the playhead into sight, wherever you looked meanwhile.
  const { playing } = player;
  const started = useEffectEvent(() => {
    follows.current = true;
    const x = px(seconds.current) - scroll.current;
    if (zoomed && (x < 0 || x > width)) lead(seconds.current);
  });
  useEffect(() => {
    if (playing) started();
  }, [playing]);
  /** You moved the view yourself: it goes along with the playhead only while that is in sight. */
  const moved = () => {
    // Asked of the view, which knows a zoom before it is drawn.
    const [from, to] = view.sight();
    follows.current = seconds.current >= from && seconds.current <= from + (to - from) * FOLLOW;
  };

  // The wheel: a pinch, or Ctrl or ⌘ with the wheel, zooms round the pointer; sideways, or with Shift, it scrolls the ruler. Up and down scrolls the rows, as ever.
  const wheel = useEffectEvent((event: WheelEvent) => {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      view.zoomBy(Math.exp(-Math.max(-30, Math.min(30, event.deltaY)) * 0.01), Math.max(0, Math.min(width, event.clientX - ruler.current!.getBoundingClientRect().left)), false);
      return moved();
    }
    const sideways = event.shiftKey && !event.deltaX ? event.deltaY : Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : 0;
    if (!sideways || !zoomed) return;
    event.preventDefault();
    view.scrollTo(scroll.current + sideways);
    moved();
  });
  useEffect(() => {
    const box = root.current!;
    const hear = (event: WheelEvent) => wheel(event);
    box.addEventListener("wheel", hear, { passive: false });
    return () => box.removeEventListener("wheel", hear);
  }, []);
  /** A zoom button zooms round the playhead when it is in sight, else round the middle. */
  const zoom = (times: number) => {
    const x = px(seconds.current) - scroll.current;
    view.zoomBy(times, x >= 0 && x <= width ? x : width / 2, true);
    follows.current = true;
  };

  /** The lines top to bottom, where each starts, and the chart's height. */
  const { lines, height } = useMemo(() => {
    const lines: Line[] = [];
    let top = 0;
    const add = (line: { key: string } & ({ kind: "section"; section: Section; folded: boolean } | { kind: "row"; row: Row })) => {
      const tall = line.kind === "section" ? sizes.head : sizes.row;
      lines.push({ ...line, top, tall });
      top += tall;
    };
    for (const section of sections) {
      const shut = folded.has(section.name);
      add({ key: `section:${section.name}`, kind: "section", section, folded: shut });
      if (!shut) for (const row of section.rows) add({ key: `row:${row.id}`, kind: "row", row });
    }
    return { lines, height: top };
  }, [sections, folded, sizes]);
  const drawnLines = useLeaving(lines);
  const tall = Math.max(height, ...drawnLines.map((line) => (line.out ? line.top + line.tall : 0)));

  // Rows are drawn whole only near the view. It is told where the view is a row or four at a time, not at each step of a scroll.
  const [rowsBox, setRowsBox] = useState<HTMLElement | null>(null);
  const [rowsAt, setRowsAt] = useState({ top: 0, tall: 400 });
  useEffect(() => {
    const box = rowsBox;
    if (!box) return;
    const look = () => setRowsAt((was) => (Math.abs(was.top - box.scrollTop) < ROWS_STEP && was.tall === box.clientHeight ? was : { top: box.scrollTop, tall: box.clientHeight }));
    const scrolled = () => (pointed.put(null), look());
    const watch = new ResizeObserver(look);
    watch.observe(box);
    box.addEventListener("scroll", scrolled, { passive: true });
    return () => {
      watch.disconnect();
      box.removeEventListener("scroll", scrolled);
    };
  }, [rowsBox, pointed]);
  const isNear = (line: Line) => line.top + line.tall > rowsAt.top - MORE_ROWS && line.top < rowsAt.top + rowsAt.tall + MORE_ROWS;

  // The chart itself shows at once, as every tab does: only rows that come later fade in.
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  /** What the lines between steps need: where each step's bar is, and which steps wait for which. */
  const map = useMemo((): LinkMap => {
    const places = new Map<string, { y: number; hue: Hue; folded: boolean }>();
    for (const line of lines) {
      const rows = line.kind === "row" ? [line.row] : line.folded ? line.section.rows : [];
      // Half a pixel down, so a level line stays sharp.
      for (const row of rows) for (const step of row.steps) places.set(step.id, { y: Math.round(line.top + line.tall / 2) - 0.5, hue: hues.get(row.id) ?? "grey", folded: line.kind === "section" });
    }
    const after = new Map<string, string[]>();
    for (const step of motion.steps) {
      const before = waitsFor(step.start);
      if (before !== undefined) after.set(before, [...(after.get(before) ?? []), step.id]);
    }
    return { steps: stepById, times, places, after, scale, sizes };
  }, [lines, hues, motion.steps, stepById, times, scale, sizes]);

  /** Where each line of the chart is that a step or a row stands on. */
  const lineOf = (step: string) => {
    const owner = stepById.get(step);
    return owner && lineOfRow(ownerOf(owner));
  };
  const lineOfRow = (row: string) => lines.find((line) => (line.kind === "row" ? line.row.id === row : line.folded && line.section.rows.some((found) => found.id === row)));

  /** Brings a step's start into sight sideways. */
  const bringIn = (id: string) => {
    const start = times.get(id)?.start;
    const [from, to] = view.sight();
    if (zoomed && start !== undefined && (start < from || start > to)) lead(start);
  };
  /** How far down the rows are when `line` stands in their middle, with a whole row at the top. */
  const middleOf = (line: Line, box: HTMLElement) => lines.findLast(({ top }) => top <= line.top - box.clientHeight / 2)?.top ?? 0;
  // A step chosen elsewhere, such as in the Steps list or the step card, and the bar Kinora's cursor goes to, come into sight.
  const reveal = useEffectEvent((id: string) => {
    const line = lineOf(id);
    const box = rowsBox;
    if (!line || !box || !width) return;
    if (line.top < box.scrollTop || line.top + line.tall > box.scrollTop + box.clientHeight) box.scrollTo({ top: middleOf(line, box), behavior: lessMotion() ? "instant" : "smooth" });
    bringIn(id);
  });
  // And the chosen step comes back into sight when a search that showed fewer rows is over.
  const searching = find.trim() !== "";
  useEffect(() => {
    if (selected !== null && !searching) reveal(selected);
  }, [selected, searching]);
  // So does the row of the chosen shot's own step.
  const tie = camera?.tie;
  const tied = tie?.step;
  useEffect(() => {
    if (tied !== undefined) reveal(tied);
  }, [tied]);
  const cursorOn = cursor?.step;
  useEffect(() => {
    if (cursorOn !== undefined) reveal(cursorOn);
  }, [cursorOn]);

  /** Whether the chart has opened: at first it shows the chosen step's row, and the playhead, wherever they are. */
  const opened = useRef(false);
  // What moves outside React is found again after each drawing, and put in its place before it shows.
  useLayoutEffect(() => {
    parts.current = collect(root.current!, whole.current!);
    onMoved.current = slide;
    if (!opened.current && width && rowsBox) {
      opened.current = true;
      const line = selected === null ? undefined : lineOf(selected);
      if (line) rowsBox.scrollTo({ top: middleOf(line, rowsBox), behavior: "instant" });
      if (zoomed && px(seconds.current) > width * FOLLOW) view.scrollTo(px(seconds.current) - width * LEAD);
    }
    slide();
    stand(seconds.current, true);
  });

  /** Where Kinora's cursor points now, on the bar it acts on, or nowhere while that bar doesn't show. */
  const cursorAt = (() => {
    const line = cursor && lineOf(cursor.step);
    const time = cursor && times.get(cursor.step);
    if (!line || !time) return null;
    const x = cursor.grip === "end" ? px(time.end) - 4 : px(time.start) + 10;
    // Near the right edge its name goes on the left, so it stays in sight.
    return { x, y: line.top + line.tall / 2, flip: x > wide - 80 };
  })();

  const tieLine = tie && lineOf(tie.step);

  /** Where the ruler starts, from the window's left, read once as you press: then each move is a sum. */
  const rulerLeft = useRef(0);
  const scrub = (event: PointerEvent<HTMLElement>) => player.seek(Math.min(span, Math.max(0, (event.clientX - rulerLeft.current + scroll.current - PAD) / (perSecond || 1))));
  const marks = useMemo(() => marksOf(scale, span), [scale, span]);

  /** The bar you hold: where the pointer went down, and whether you pull its edge. */
  const held = useRef<{ step: MotionStep; base: Timing; x: number; perSecond: number; edge: boolean; moved: boolean; last?: MotionStep }>(undefined);
  const drag = (event: { clientX: number }) => {
    const grab = held.current;
    // A drag ends with the motion it began on: a new draft or Kinora's change under it stops it.
    if (!grab || !onDrag || !grab.perSecond || grab.base !== base) return;
    const dx = event.clientX - grab.x;
    if (!grab.moved && Math.abs(dx) < DRAG_AFTER) return;
    grab.moved = true;
    pointed.put(null);
    const was = base.times.get(grab.step.id)!;
    const next: MotionStep = grab.edge
      ? { ...grab.step, time: Number(Math.max(NUDGE, Math.round((was.end - was.start + dx / grab.perSecond) / NUDGE) * NUDGE).toFixed(2)), by: "you", guess: undefined }
      : { ...grab.step, start: startAt(motion.steps, base.times, grab.step.id, was.start + dx / grab.perSecond, SNAP / grab.perSecond), by: "you" };
    if (next.guess === undefined) delete next.guess;
    grab.last = next;
    onDrag(next, false);
  };
  const drop = () => {
    const grab = held.current;
    held.current = undefined;
    if (grab?.moved && grab.last && grab.base === base) onDrag?.(grab.last, true);
  };
  // The window hears a drag to its end, wherever you let go: a bar whose row moves loses the pointer on the way.
  const latest = useRef({ drag, drop });
  useEffect(() => {
    latest.current = { drag, drop };
  });
  const letGo = useRef<() => void>(undefined);
  useEffect(() => () => letGo.current?.(), []);
  const grab = (event: PointerEvent<HTMLElement>) => {
    const id = idFrom(event, "step");
    const step = id === undefined ? undefined : stepById.get(id);
    const bar = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-step]") : null;
    // A folded section's bars only open their step.
    if (!step || !bar || !onDrag || event.button !== 0 || idFrom(event, "row") === undefined) return;
    bar.setPointerCapture(event.pointerId);
    held.current = { step, base, x: event.clientX, perSecond, edge: event.target instanceof HTMLElement && event.target.dataset.edge !== undefined, moved: false };
    const { pointerId } = event;
    const move = (moved: globalThis.PointerEvent) => moved.pointerId === pointerId && latest.current.drag(moved);
    const end = (ended: globalThis.PointerEvent) => {
      if (ended.pointerId !== pointerId) return;
      letGo.current?.();
      latest.current.drop();
    };
    letGo.current?.();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    letGo.current = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      letGo.current = undefined;
    };
  };

  /** The row under the pointer, on either side: both light up, and its lane offers to add a step at the playhead. */
  const [over, setOver] = useState<string>();
  const point = (event: PointerEvent<HTMLElement>) => {
    setOver(idFrom(event, "row"));
    const bar = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-step]") : null;
    pointed.put(bar && !held.current?.moved && event.pointerType !== "touch" ? { step: bar.dataset.step!, box: bar.getBoundingClientRect() } : null);
  };
  const leave = () => {
    setOver(undefined);
    pointed.put(null);
  };
  const clicked = (event: ReactMouseEvent) => {
    const row = rowById.get(idFrom(event, "row") ?? "");
    if (row && onAdd && event.target instanceof Element && event.target.closest("[data-add]")) return onAdd(row);
    const step = stepById.get(idFrom(event, "step") ?? "");
    if (!step) return;
    // Its card says it all from here on, so the small one goes.
    pointed.put(null);
    onSelect(step);
  };
  /** Opens the menu of the step or the row where you right-click. */
  const menu = (event: ReactMouseEvent, steps: boolean) => {
    const step = steps && stepById.get(idFrom(event, "step") ?? "");
    const row = !steps && rowById.get(idFrom(event, "row") ?? "");
    if (!onMenu || (!step && !row)) return;
    event.preventDefault();
    pointed.put(null);
    onMenu(step ? { step } : { row: row as Row }, { x: event.clientX, y: event.clientY });
  };
  const wordsOf = (id: string) => {
    const step = stepById.get(id);
    const time = times.get(id);
    if (!step || !time) return undefined;
    const does = words.does(step, froms.get(id) ?? 0);
    return { name: words.nameOf(ownerOf(step)), does: step.why && step.why.length < 40 ? `${plain(step.why)} · ${does}` : does, time, hue: hues.get(ownerOf(step)) ?? "grey" };
  };

  /** What each line of the chart needs of the playhead: a row's signs, and for a section whether anything on it moves and which round is on. */
  const signs = new Map(sections.flatMap((section) => section.rows.map((row) => [row.id, signsOf(row.steps, phase)] as const)));
  /** The runs of each belt, first to last as the file lists them. */
  const runsOf = useMemo(() => {
    const runs = new Map<string, MotionStep[]>();
    for (const step of motion.steps) if (step.do === "run") runs.set(step.belt, [...(runs.get(step.belt) ?? []), step]);
    return runs;
  }, [motion.steps]);
  /** Whether something on a row moves now. A row that just went, as you look for others, has no signs any more. */
  const isOn = (row: Row) => Boolean(signs.get(row.id)?.includes("1") || (row.follows !== undefined && runsOf.get(row.follows)?.some((step) => phase.running.has(step.id))));
  const roundAt = (section: Section) => {
    const all = rounds.get(section.name)!;
    const now = all.findLastIndex((each) => each.steps.some((id) => phase.running.has(id) || phase.done.has(id)));
    return { rounds: all, roundNow: now, roundDone: now < 0 ? 0 : all[now]!.steps.filter((id) => phase.done.has(id)).length };
  };
  const columns = { gridTemplateColumns: `${names}px 1fr` };
  const line = { times, scale, sizes, words, labels, chain, ghosts: ghost?.ids, grabs: onDrag !== undefined };
  const shared = (each: Line & { out: boolean }) => ({ top: each.top, out: each.out, near: isNear(each) });
  return (
    <div ref={root} data-shown={shown || undefined} className="relative flex min-h-0 flex-1 flex-col text-(length:--fs-row)">
      <div className="grid shrink-0 border-y" style={{ ...columns, height: WHOLE + RULER + 2 }}>
        <div className="flex min-w-0 items-center gap-2 border-r pr-1.5 pl-3">
          <SearchField label={t("timeline.chart.find")} value={find} onChange={onFind} className="min-w-0 flex-1 [&_input]:h-6 [&_input]:pl-6.5 [&_input]:text-(length:--fs-row) [&_svg]:left-2 [&_svg]:size-3" />
          <span title={t("counts.movingGroups", { count })} className="shrink-0 text-(length:--fs-note) text-muted-foreground tabular-nums">
            {find.trim() ? t("timeline.chart.found", { found: rowById.size, all: count }) : t("counts.groups", { count })}
          </span>
          {onApprove && (
            <span title={t("timeline.chart.okHint")} className="w-[22px] shrink-0 text-center text-(length:--fs-note) text-muted-foreground">
              {t("timeline.chart.ok")}
            </span>
          )}
        </div>
        <div className="min-w-0">
          <Overview
            ref={whole}
            sections={sections}
            hues={hues}
            times={times}
            span={span}
            width={width}
            sight={view.sight}
            onSight={(from, to) => (view.showFrom(from, to), moved())}
            least={view.most ? width / view.most : span}
          />
          <div
            ref={ruler}
            role="group"
            aria-label={t("timeline.chart.ruler")}
            title={t("timeline.chart.rulerHint")}
            className="relative cursor-ew-resize touch-none overflow-hidden select-none"
            style={{ height: RULER }}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              scrubbing.current = true;
              rulerLeft.current = event.currentTarget.getBoundingClientRect().left;
              scrub(event);
            }}
            onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && scrub(event)}
            onPointerUp={() => (scrubbing.current = false)}
            onPointerCancel={() => (scrubbing.current = false)}
          >
            <div ref={marksLayer} className="absolute inset-y-0 left-0 text-(length:--fs-note) leading-[17px] whitespace-nowrap text-muted-foreground tabular-nums will-change-transform" style={{ width: wide }}>
              <RulerMarks marks={marks} perSecond={perSecond} letters={sizes.letters} span={span} cycle={timing.cycle} target={motion.target} />
            </div>
          </div>
        </div>
      </div>
      {camera?.row({ px, perSecond, wide, zoomed, names })}
      <ScrollArea viewportRef={setRowsBox} className="min-h-0 flex-1">
        <div className="relative grid min-h-full" style={{ ...columns, height: tall }}>
          <ul aria-label={t("timeline.chart.rows")} className="relative overflow-hidden border-r" onPointerOver={(event) => setOver(idFrom(event, "row"))} onPointerLeave={leave} onContextMenu={(event) => menu(event, false)}>
            {drawnLines.map((each) =>
              each.kind === "section" ? (
                <SectionName key={each.key} name={each.section.name} count={each.section.rows.length} folded={each.folded} top={each.top} out={each.out} sizes={sizes} on={each.section.rows.some(isOn)} onFold={onFold} />
              ) : (
                <RowName
                  key={each.key}
                  row={each.row}
                  top={each.top}
                  out={each.out}
                  sizes={sizes}
                  near={isNear(each)}
                  over={over === each.row.id}
                  on={isOn(each.row)}
                  follows={each.row.follows === undefined ? undefined : words.nameOf(each.row.follows)}
                  approved={each.row.steps.length > 0 ? approvedOf(each.row.steps) : undefined}
                  by={each.row.steps.find((step) => step.approved)?.approved?.by}
                  onApprove={onApprove}
                />
              ),
            )}
          </ul>
          <div
            id="cycle-lanes"
            role="group"
            aria-label={t("timeline.chart.steps")}
            data-chain-on={chainOn || undefined}
            // Clipped, not hidden: a hidden box still scrolls by itself to a bar that gets the focus, and the ruler would not.
            className="tl-lanes relative overflow-clip"
            onFocus={(event) => {
              const id = event.target.matches(":focus-visible") ? idFrom(event, "step") : undefined;
              if (id !== undefined) bringIn(id);
            }}
            onPointerOver={point}
            onPointerLeave={leave}
            onPointerDown={grab}
            onClick={clicked}
            onContextMenu={(event) => menu(event, true)}
            // A double click on the row's empty space adds a step there.
            onDoubleClick={(event) => {
              const row = event.target instanceof HTMLElement && event.target.dataset.row !== undefined && rowById.get(event.target.dataset.row);
              if (row && onAdd) onAdd(row, Math.max(0, (event.clientX - event.currentTarget.getBoundingClientRect().left + scroll.current - PAD) / (perSecond || 1)));
            }}
          >
            <div ref={lanesLayer} className="absolute inset-y-0 left-0 will-change-transform" style={{ width: wide }}>
              <GridLines marks={marks} perSecond={perSecond} />
              {drawnLines.map((each) => {
                if (each.kind === "section") {
                  const { rows, name } = each.section;
                  const on = selected !== null && each.folded && rows.some((row) => row.steps.some((step) => step.id === selected));
                  return <HeadLane key={`${each.key}:${each.folded}`} {...line} {...shared(each)} selected={on ? selected : undefined} rows={rows} hues={hues} folded={each.folded} signs={each.folded ? rows.map((row) => signs.get(row.id)).join("|") : ""} {...(each.folded || !rounds.get(name)?.length ? NO_ROUNDS : roundAt(each.section))} />;
                }
                const { row } = each;
                const runs = row.follows === undefined ? undefined : (runsOf.get(row.follows) ?? NO_STEPS);
                return (
                  <Lane
                    key={each.key}
                    {...line}
                    {...shared(each)}
                    row={row}
                    hue={hues.get(row.id) ?? "grey"}
                    signs={signs.get(row.id) ?? signsOf(row.steps, phase)}
                    selected={selected !== null && row.steps.some((step) => step.id === selected) ? selected : undefined}
                    over={over === row.id}
                    held={holders?.get(row.id)}
                    runs={runs}
                    runSigns={runs && signsOf(runs, phase)}
                    span={span}
                    adds={onAdd !== undefined && !each.out}
                  />
                );
              })}
              {ghost?.was.map((was) => {
                const line = lineOfRow(was.owner);
                if (!line) return null;
                const { top, height } = line.kind === "section" ? foldedBar(sizes) : barOf(sizes);
                return <span key={`was:${was.id}`} aria-hidden data-was={was.id} className="bar-was pointer-events-none absolute" style={{ top: line.top + top, height, left: px(was.start), width: longOf(was.start, was.end, perSecond) }} />;
              })}
              <svg aria-hidden className="pointer-events-none absolute top-0 left-0 z-[2] overflow-visible" width={1} height={1}>
                <Links map={map} selected={selected} chain={chainOn ? chain : undefined} all={linksOn} />
                <PointedLinks map={map} store={pointed} selected={selected} />
                {player.playing && <LiveLinks map={map} phase={phase} selected={selected} />}
              </svg>
              {tie && tieLine && <span aria-hidden className="shot-tie pointer-events-none absolute top-0 z-[2]" style={{ left: px(tie.from), height: Math.round(tieLine.top + tieLine.tall / 2) }} />}
              <AnimatePresence>{cursorAt && <KinoraCursor key="kinora" x={cursorAt.x} y={cursorAt.y} held={cursor!.held} flip={cursorAt.flip} />}</AnimatePresence>
            </div>
          </div>
        </div>
      </ScrollArea>
      {/* The playhead: one line from the ruler down over the lanes, and the time over it. It never takes the pointer, so the bar or the ruler under it does. */}
      <div aria-hidden className="pointer-events-none absolute right-0 bottom-0 z-[4] overflow-hidden" style={{ left: names, top: WHOLE + 1 }}>
        <span data-playhead="" className="absolute inset-y-0 left-0 w-px bg-live will-change-transform" />
        <span data-clock="" className="tag-slim absolute top-px left-0 h-4 justify-center text-(length:--fs-note) leading-4 font-semibold whitespace-nowrap tabular-nums will-change-transform" />
      </div>
      <HoverCard store={pointed} wordsOf={wordsOf} />
      {tools &&
        createPortal(
          <>
            <Tool label={t("timeline.chart.zoomOut")} render={<Button variant="quiet" size="icon-sm" disabled={!zoomed} onClick={() => zoom(1 / ZOOM_STEP)} />}>
              <Minus />
            </Tool>
            <Tool label={t("timeline.chart.zoomIn")} render={<Button variant="quiet" size="icon-sm" disabled={perSecond >= view.most} onClick={() => zoom(ZOOM_STEP)} />}>
              <Plus />
            </Tool>
            <Tool label={t("timeline.chart.fit")} render={<Button variant="quiet" size="icon-sm" disabled={!zoomed} onClick={view.fitAll} />}>
              <Scan />
            </Tool>
          </>,
          tools,
        )}
    </div>
  );
}

const NO_STEPS: readonly MotionStep[] = [];
const NO_ROUNDS = { rounds: [], roundNow: -1, roundDone: 0 };

/**
 * The lines to draw: those there now, and those that just went, each still after the line it stood
 * under, so what comes after covers it while it fades.
 */
function useLeaving(lines: readonly Line[]): readonly (Line & { out: boolean })[] {
  const [seen, setSeen] = useState<{ lines: readonly Line[]; gone: readonly { after: string | null; line: Line }[] }>({ lines, gone: [] });
  if (seen.lines !== lines) {
    const now = new Set(lines.map((line) => line.key));
    const gone: { after: string | null; line: Line }[] = [];
    let after: string | null = null;
    for (const line of seen.lines) {
      if (now.has(line.key)) after = line.key;
      else gone.push({ after, line });
    }
    setSeen({ lines, gone });
  }
  const { gone } = seen;
  useEffect(() => {
    if (gone.length === 0) return;
    const timer = setTimeout(() => setSeen((was) => ({ ...was, gone: [] })), LEAVES_MS);
    return () => clearTimeout(timer);
  }, [gone]);
  return useMemo(() => {
    const here = new Set(lines.map((line) => line.key));
    const under = (key: string | null) => gone.flatMap((each) => (each.after === key && !here.has(each.line.key) ? [{ ...each.line, out: true }] : []));
    return [...under(null), ...lines.flatMap((line) => [{ ...line, out: false }, ...under(line.key)])];
  }, [lines, gone]);
}

/** A number on the ruler, where it stands and how wide it is. */
type Label = { element: HTMLElement; x: number; wide: number };
/** What the chart moves outside React: found once after each drawing, so no frame looks for anything. */
type Parts = {
  slides: HTMLElement[];
  head: HTMLElement | null;
  clock: HTMLElement | null;
  labels: Label[];
  fills: { element: HTMLElement; start: number; end: number }[];
  adds: HTMLElement[];
  stands: { element: HTMLElement; id: string }[];
  words: { element: HTMLElement; x: number; long: number; words: number; middle: boolean }[];
  window: HTMLElement | null;
  shades: { left: HTMLElement | null; right: HTMLElement | null };
  wholeHead: HTMLElement | null;
};
const NO_PARTS: Parts = { slides: [], head: null, clock: null, labels: [], fills: [], adds: [], stands: [], words: [], window: null, shades: { left: null, right: null }, wholeHead: null };

function collect(root: HTMLElement, whole: HTMLElement): Parts {
  const all = (what: string) => [...root.querySelectorAll<HTMLElement>(`[data-${what}]`)];
  const pair = (said: string | undefined) => (said ?? "").split("|").map(Number) as [number, number];
  return {
    slides: all("slides"),
    head: root.querySelector("[data-playhead]"),
    clock: root.querySelector("[data-clock]"),
    labels: all("label").map((element) => {
      const [x, wide] = pair(element.dataset.label);
      return { element, x, wide };
    }),
    fills: all("fill").map((element) => {
      const [start, end] = pair(element.dataset.fill);
      return { element, start, end };
    }),
    adds: all("add"),
    stands: all("stands").map((element) => ({ element, id: element.dataset.stands! })),
    words: all("stays").map((element) => ({ element, x: Number(element.dataset.x), long: Number(element.dataset.long), words: Number(element.dataset.words), middle: element.dataset.stays === "middle" })),
    window: whole.querySelector("[data-window]"),
    shades: { left: whole.querySelector('[data-shade="left"]'), right: whole.querySelector('[data-shade="right"]') },
    wholeHead: whole.querySelector("[data-whole-head]"),
  };
}

const hide = ({ element }: Label, hidden: boolean) => {
  const visibility = hidden ? "hidden" : "";
  if (element.style.visibility !== visibility) element.style.visibility = visibility;
};

/** Keeps the words of a bar, a round or a holder in sight while the view's edge cuts it: they slide along inside it, and hide once there is no room. */
function keepWords(words: Parts["words"], scroll: number, width: number) {
  for (const { element, x, long, words: wide, middle } of words) {
    const from = Math.max(x, scroll);
    const to = Math.min(x + long, scroll + width);
    const whole = from === x && to === x + long;
    const by = whole ? 0 : sharp(middle ? (from + to) / 2 - (x + long / 2) : from - x);
    const transform = by === 0 ? "" : `translateX(${by}px)`;
    const visibility = whole || to - from >= wide + 4 || to <= from ? "" : "hidden";
    if (element.style.transform !== transform) element.style.transform = transform;
    if (element.style.visibility !== visibility) element.style.visibility = visibility;
  }
}

/** Puts the window over the strip round the seconds in sight, and dims the rest. */
function placeWindow({ window: box, shades }: Parts, [from, to]: readonly [number, number], span: number, width: number) {
  if (!box || !width) return;
  const wide = sharp(Math.max(LEAST_WINDOW, (Math.min(1, to / span) - Math.max(0, from / span)) * width));
  const left = sharp(Math.min(width - wide, Math.max(0, from / span) * width));
  const size = `${wide}px`;
  if (box.style.width !== size) box.style.width = size;
  box.style.transform = `translateX(${left}px)`;
  if (shades.left) shades.left.style.transform = `translateX(${left}px)`;
  if (shades.right) shades.right.style.transform = `translateX(${left + wide}px)`;
  const now = String(Math.round(Math.max(0, from)));
  if (box.getAttribute("aria-valuenow") !== now) box.setAttribute("aria-valuenow", now);
}
