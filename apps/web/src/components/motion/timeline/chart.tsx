"use client";

import { type Held, type MotionFile, type MotionStep, moveFrom, ownerOf, type Timing } from "@kinemate/schema";
import { cn } from "cn";
import { Check, ChevronRight, Minus, Plus, Scan } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { Fragment, type MouseEvent as ReactMouseEvent, type PointerEvent, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Tool } from "@/components/model/stage-tools";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AGENT } from "@/lib/agent";
import { GLIDE } from "@/lib/glide";
import { countOf } from "@/lib/run-text";
import { KIND_ICONS } from "../proposal-view";
import { ApproveButton, approvedOf } from "./approve-check";
import { KinoraCursor } from "./kinora-cursor";
import { NUDGE, type Row, rulerMarks, scrollAfterZoom, type Section, startAt, zoomMost } from "./layout";
import type { Phase, Player } from "./use-player";
import { round, type wordsFor } from "./words";

/** The height of one row, and of the ruler. */
const ROW = 28;
/** The height of a station's heading, slimmer than a row, so the rows under it stand out. */
const HEAD = 22;
/** A step's bar, 24 px high in the middle of its row; a folded station's bars, slim in the middle of its heading; and a pulley's stretch, a little slimmer than a bar. */
const BAR = { top: (ROW - 24) / 2, height: 24 };
const THIN = { top: (HEAD - 10) / 2, height: 10 };
const FOLLOW = { top: (ROW - 20) / 2, height: 20 };
/** The room between a bar and the step that follows it on the same row, so two steps in a row read as one line with a seam. */
const SEAM = 2;
/** Room left of 0 s and right of the cycle's end, in pixels. */
const PAD = 8;
/** How much one press of a zoom button zooms. */
const ZOOM_STEP = 1.5;
/** How far from the view's edge, in pixels, the playhead lands when the view pages on to keep it in sight. */
const LEAD = 24;
/** How wide the names stand left of the bars, in pixels. */
const NAMES = 236;
/** The names beside the ruler and the bars. */
const COLUMNS = { gridTemplateColumns: `${NAMES}px 1fr` };
/** About how wide one letter of a bar's label is, in pixels, to tell whether the label fits its bar. */
const LETTER = 6.5;
/** How wide a bar must be for `words` inside it, in pixels. */
const needs = (words: string) => words.length * LETTER + 16;
/**
 * What stands at the playhead, which moves each frame without React: each of these hears where it is
 * as `--x`, on itself only, so a frame restyles only them. Until it first hears, it stands at 0 s.
 */
const AT_PLAYHEAD = { "data-playhead": "" };
const PLAYHEAD_X = `var(--x, ${PAD}px)`;

/** One line of the timeline: a station's heading, or one belt's or group's row under it. */
type Line = { kind: "section"; section: Section; folded: boolean } | { kind: "row"; row: Row };

type Props = {
  motion: MotionFile;
  timing: Timing;
  sections: readonly Section[];
  phase: Phase;
  player: Player;
  words: ReturnType<typeof wordsFor>;
  selected: string | null;
  onSelect: (step: MotionStep) => void;
  folded: ReadonlySet<string>;
  onFold: (section: string) => void;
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
  /** Whether the critical path stands out: the steps that decide the cycle time darken, and the others step back. */
  chainOn?: boolean;
};

export type Ghost = { ids: ReadonlySet<string>; was: readonly { id: string; owner: string; start: number; end: number }[] };
export type Cursor = { step: string; grip: "start" | "end"; held: boolean };

/** How close, in pixels, a dragged bar snaps to the end or start of another step. */
const SNAP = 8;
/** A row that comes into sight when its station unfolds fades in. */
const FADE_IN = "transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none";
/** How far, in pixels, the pointer goes before a press on a bar becomes a drag. */
const DRAG_AFTER = 3;
/** What scrolls sideways with the ruler: it moves by `--sx`, which the scroll sets without React. */
const SLIDES = "[transform:translateX(calc(var(--sx,0px)*-1))]";

/**
 * The cycle as a timing chart: a row for each belt and group, under its station, and for each
 * thing the machine carries, with who holds it written along its row; a grey bar for each step, the
 * ruler in seconds, and the playhead. Lines run from a step to the one that waits for it: solid once
 * it is done, dashed before. A folded station shows all its steps on one row. Click a bar to choose
 * its step, or the ruler to move the playhead; drag along the ruler to scrub.
 *
 * The ruler fits the whole cycle at first. Zoom in with the buttons, a pinch, or Ctrl or ⌘ and the
 * wheel, round the pointer; then the ruler and the bars scroll sideways together, and the names stay.
 * A step too short for its words has them beside it; a pulley that turns with its belt shows the
 * belt's runs as dotted stretches; the foot names the chosen step and its times.
 */
export function TimelineChart({ motion, timing, sections, phase, player, words, selected, onSelect, folded, onFold, onDrag, base, onApprove, onAdd, onMenu, held: holders, ghost, cursor, least = 0, chainOn = false }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const lanes = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  /** The zoom as last asked, ahead of React: wheel turns that come before the next drawing build on it. */
  const asked = useRef(1);
  const zoomTo = (next: number) => {
    asked.current = next;
    setZoom(next);
  };
  // The scale holds while you drag: a shorter cycle never zooms the bars out from under the pointer.
  const span = Math.max(timing.cycle, base.cycle, motion.target ?? 0, least) || 1;
  const fit = Math.max(0, width - 2 * PAD) / span;
  const most = zoomMost(fit);
  const zoomNow = Math.min(zoom, most);
  const zoomed = zoomNow > 1;
  const perSecond = fit * zoomNow;
  /** How wide everything that scrolls sideways is: the view's own width at the fit. */
  const wide = width ? 2 * PAD + span * perSecond : 0;
  const xOf = (seconds: number) => PAD + seconds * perSecond;
  /** Where a time stands, on a whole pixel, so edges and marks stay sharp on a plain monitor. */
  const px = (seconds: number) => Math.round(xOf(seconds));
  /** How wide a step's bar from `start` to `end` is drawn, on whole pixels, with the seam to the next. */
  const widthOf = (start: number, end: number) => Math.max(4, Math.round((end - start) * perSecond - SEAM));

  /** How far the ruler and the bars are scrolled sideways, in pixels. It lives outside React, in `--sx`. */
  const scroll = useRef(0);
  /** Where the ruler was scrolled when it last drew its marks: it draws them near there only, and again once it scrolls half a view away. */
  const [marksAt, setMarksAt] = useState(0);
  const scrollTo = (pixels: number, limit = wide - width) => {
    const next = Math.max(0, Math.min(limit, pixels));
    if (next !== scroll.current) {
      scroll.current = next;
      root.current?.style.setProperty("--sx", `${next}px`);
    }
    if (Math.abs(next - marksAt) > width / 2) setMarksAt(next);
  };
  /** Zooms by `times` round the place `at` pixels from the view's left, which stays under the pointer. */
  const zoomBy = (times: number, at = width / 2) => {
    const was = Math.min(asked.current, most);
    const next = Math.max(1, Math.min(most, was * times));
    if (next === was) return;
    scrollTo(scrollAfterZoom(scroll.current, at, fit * was, fit * next, PAD), 2 * PAD + (width - 2 * PAD) * next - width);
    zoomTo(next);
  };

  useEffect(() => {
    const box = lanes.current!;
    const watch = new ResizeObserver(() => setWidth(box.clientWidth));
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  // The wheel: a pinch, or Ctrl or ⌘ with the wheel, zooms round the pointer; sideways, or with Shift, it scrolls the ruler. Up and down scrolls the rows, as ever.
  const wheel = useEffectEvent((event: WheelEvent) => {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      zoomBy(Math.exp(-Math.max(-30, Math.min(30, event.deltaY)) * 0.01), Math.max(0, Math.min(width, event.clientX - lanes.current!.getBoundingClientRect().left)));
      return;
    }
    const sideways = event.shiftKey && !event.deltaX ? event.deltaY : Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : 0;
    if (!sideways || !zoomed) return;
    event.preventDefault();
    scrollTo(scroll.current + sideways);
  });
  useEffect(() => {
    const box = root.current!;
    const hear = (event: WheelEvent) => wheel(event);
    box.addEventListener("wheel", hear, { passive: false });
    return () => box.removeEventListener("wheel", hear);
  }, []);
  // The chart itself shows at once, as every tab does: only rows that come later fade in.
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const fadeIn = shown && FADE_IN;

  // The playhead moves each frame without React. On whole pixels, as the ruler's marks are: on a second the playhead covers its mark instead of standing beside it.
  const clock = useRef<HTMLSpanElement>(null);
  const paint = (seconds: number) => {
    const x = `${px(seconds)}px`;
    for (const each of root.current?.querySelectorAll<HTMLElement>("[data-playhead]") ?? []) each.style.setProperty("--x", x);
  };
  /** Whether you scrub the ruler now, and where the playhead was a frame ago: the view pages on only for a playhead that moved by itself. */
  const scrubbing = useRef(false);
  const secondsWas = useRef(0);
  const frame = useEffectEvent((seconds: number) => {
    paint(seconds);
    if (clock.current) clock.current.textContent = `${seconds.toFixed(2)} s`;
    const moved = seconds !== secondsWas.current;
    secondsWas.current = seconds;
    // Zoomed in, the view pages on when the playhead leaves it: at once, a page at a time, so it never fights the playhead.
    if (!moved || scrubbing.current || !zoomed) return;
    const at = xOf(seconds) - scroll.current;
    if (at < 0 || at > width - PAD) scrollTo(xOf(seconds) - LEAD);
  });
  const { onFrame } = player;
  useEffect(() => onFrame(frame), [onFrame]);
  useLayoutEffect(() => {
    // A narrower view or a shorter cycle never leaves the bars scrolled out of sight.
    scrollTo(scroll.current);
    // What this drawing added at the playhead, and a new scale, stand where the playhead is.
    paint(secondsWas.current);
  });

  /** The lines top to bottom, where each starts from the top, its middle, the chart's height, and the line of each step's bar and of each row. */
  const { lines, tops, tall, middles, height, lineOf, lineOfOwner } = useMemo(() => {
    const lines = sections.flatMap((section): Line[] => (folded.has(section.name) ? [{ kind: "section", section, folded: true }] : [{ kind: "section", section, folded: false }, ...section.rows.map((row): Line => ({ kind: "row", row }))]));
    const tall = lines.map((line) => (line.kind === "section" ? HEAD : ROW));
    const tops: number[] = [];
    let height = 0;
    for (const each of tall) {
      tops.push(height);
      height += each;
    }
    /** Where each step's bar is drawn: its line, for the lines between steps. */
    const lineOf = new Map<string, number>();
    /** The line of each belt's or group's row, for where a step stood before Kinora's change. */
    const lineOfOwner = new Map<string, number>();
    lines.forEach((line, at) => {
      for (const row of line.kind === "row" ? [line.row] : line.folded ? line.section.rows : []) {
        lineOfOwner.set(row.id, at);
        for (const step of row.steps) lineOf.set(step.id, at);
      }
    });
    return { lines, tops, tall, middles: tops.map((top, at) => top + tall[at]! / 2), height, lineOf, lineOfOwner };
  }, [sections, folded]);
  const chain = useMemo(() => new Set(timing.chain), [timing.chain]);
  /** What each step's bar says, such as "Run 1.2 m" or "Slide to 120 mm". */
  const labels = useMemo(() => new Map(motion.steps.map((step) => [step.id, words.label(step, step.do === "move" ? moveFrom(motion, timing.times, step.id) : undefined)])), [motion, timing.times, words]);
  const links = useMemo(() => linkShapes(motion.steps, timing.times, lineOf, middles, tall, (seconds) => PAD + seconds * perSecond), [motion.steps, timing.times, lineOf, middles, tall, perSecond]);

  /** Where Kinora's cursor points now, on the bar it acts on, or nowhere while that bar doesn't show. */
  const cursorAt = (() => {
    if (!cursor) return null;
    const line = lineOf.get(cursor.step);
    const time = timing.times.get(cursor.step);
    if (line === undefined || !time) return null;
    const x = cursor.grip === "end" ? xOf(time.end) - 4 : xOf(time.start) + 10;
    // Near the right edge its name goes on the left, so it stays in sight.
    return { x, y: middles[line]!, flip: x > wide - 80 };
  })();
  const busy = (rows: readonly Row[]) => rows.some((row) => row.steps.some((step) => phase.running.has(step.id)));
  /** Opens the menu of a step or a row where you right-click. */
  const menuAt = (on: { step: MotionStep } | { row: Row }) =>
    onMenu &&
    ((event: ReactMouseEvent) => {
      event.preventDefault();
      onMenu(on, { x: event.clientX, y: event.clientY });
    });

  /** Where the ruler starts, from the window's left, read once as you press: then each move is a sum. */
  const rulerLeft = useRef(0);
  const scrub = (event: PointerEvent<HTMLElement>) => player.seek(Math.min(span, Math.max(0, (event.clientX - rulerLeft.current + scroll.current - PAD) / (perSecond || 1))));
  const { major, minor } = rulerMarks(perSecond);
  /**
   * The ruler's marks: all of them while the whole cycle fits, else those within a view and a half
   * of where it drew them, so a long cycle zoomed in draws only what is near. Each is counted in small
   * steps, so 0.1 s marks never drift. No marks until the ruler has a width.
   */
  const marks = useMemo(() => {
    if (!perSecond) return [];
    const every = Math.round(major / minor);
    const last = Math.floor(span / minor + 1e-9);
    const nth = (pixels: number) => (pixels - PAD) / perSecond / minor;
    const [from, to] = wide > width ? [Math.max(0, Math.floor(nth(marksAt - 1.5 * width))), Math.min(last, Math.ceil(nth(marksAt + 2.5 * width)))] : [0, last];
    return Array.from({ length: Math.max(0, to - from + 1) }, (_, at) => ({ at: (from + at) * minor, labelled: (from + at) % every === 0 }));
  }, [perSecond, major, minor, span, wide, width, marksAt]);
  const labelled = marks.filter((mark) => mark.labelled);
  /** The cycle's end on the ruler, when it ends between two labels: a label too near before it gives way. */
  const end = timing.cycle > 0 && Math.abs(timing.cycle / major - Math.round(timing.cycle / major)) > 1e-6 ? timing.cycle : undefined;
  const crowds = (seconds: number) => (end !== undefined && xOf(end) - xOf(seconds) < 56) || (motion.target !== undefined && Math.abs(xOf(motion.target) - xOf(seconds)) < 44 && seconds !== motion.target);

  /** The bar you hold: where the pointer went down, and whether you pull its edge. */
  const held = useRef<{ step: MotionStep; base: Timing; x: number; perSecond: number; edge: boolean; moved: boolean; last?: MotionStep }>(undefined);
  const drag = (event: { clientX: number }) => {
    const grab = held.current;
    // A drag ends with the motion it began on: a new draft or Kinora's change under it stops it.
    if (!grab || !onDrag || !grab.perSecond || grab.base !== base) return;
    const dx = event.clientX - grab.x;
    if (!grab.moved && Math.abs(dx) < DRAG_AFTER) return;
    grab.moved = true;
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
  const grab = (event: PointerEvent<HTMLElement>, step: MotionStep) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    held.current = { step: motion.steps.find((found) => found.id === step.id)!, base, x: event.clientX, perSecond, edge: event.target instanceof HTMLElement && event.target.dataset.edge !== undefined, moved: false };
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

  /** A step's bar. `room` is the free width right of it on its row, in pixels: a step too short for its words has them there. */
  const bar = (step: MotionStep, thin: boolean, room = 0) => {
    const { start, end } = timing.times.get(step.id)!;
    const grabbable = onDrag && !thin;
    const seeThrough = ghost?.ids.has(step.id);
    const running = phase.running.has(step.id);
    const done = phase.done.has(step.id);
    const left = px(start);
    const long = widthOf(start, end);
    const name = `${words.what(step)}, ${round(end - start)} s, ${words.start(step)}${step.approved ? ", approved" : ""}${seeThrough ? `, as ${AGENT} would change it` : ""}`;
    const label = labels.get(step.id)!;
    const inside = !thin && long >= needs(label);
    /** Beside the bar when the words don't fit in it and the row has the room. */
    const beside = !thin && !inside && room - 10 >= Math.min(needs(label) - 12, 40);
    return (
      <Fragment key={step.id}>
        <button
          type="button"
          aria-label={name}
          title={name}
          aria-pressed={selected === step.id}
          data-running={running || undefined}
          data-done={done || undefined}
          data-chain={chain.has(step.id) || undefined}
          data-ghost={seeThrough || undefined}
          onClick={() => onSelect(step)}
          onContextMenu={menuAt({ step })}
          onPointerDown={grabbable ? (event) => grab(event, step) : undefined}
          style={{ left, width: long, ...(thin ? THIN : BAR) }}
          className={cn(seeThrough ? "bar-ghost" : "bar", "absolute z-[1] flex items-center overflow-hidden text-left", grabbable && "cursor-grab touch-none active:cursor-grabbing")}
        >
          {/* The part played: all of a step done, up to the playhead on a step that runs. */}
          {done && <span aria-hidden className="bar-done absolute inset-y-0 left-0" style={{ width: long }} />}
          {running && <span aria-hidden {...AT_PLAYHEAD} className="bar-done absolute inset-y-0 left-0" style={{ width: `clamp(0px, calc(${PLAYHEAD_X} - ${left}px), ${long}px)` }} />}
          {(inside || (!thin && !beside && long > 28)) && <span className="relative truncate px-2 text-xs leading-none font-medium">{label}</span>}
          {!thin && step.approved && long > Math.max(44, inside ? needs(label) + 14 : 0) && <Check aria-hidden size={11} strokeWidth={2.5} className="relative mr-1.5 ml-auto shrink-0 opacity-60" />}
          {grabbable && <span data-edge="" aria-hidden className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize" />}
        </button>
        {beside && (
          <span aria-hidden data-chain={chain.has(step.id) || undefined} className="bar-beside pointer-events-none absolute top-0 truncate text-[11px] leading-7" style={{ left: left + long + 5, maxWidth: room - 10 }}>
            {label}
          </span>
        )}
      </Fragment>
    );
  };
  /** A row's bars, each with the room up to the next one, or to the end of the ruler. */
  const barsOf = (row: Row) =>
    row.steps.map((step, at) => {
      const { end } = timing.times.get(step.id)!;
      const next = row.steps[at + 1] && timing.times.get(row.steps[at + 1].id);
      return bar(step, false, (next ? xOf(next.start) : wide) - xOf(end));
    });
  /** The runs of the belt a pulley turns with, on the pulley's own row: dotted, with nothing to click. */
  const followed = (row: Row) => {
    const belt = row.follows;
    if (belt === undefined) return null;
    const said = `follows ${words.nameOf(belt)}`;
    return motion.steps.flatMap((step) => {
      const time = step.do === "run" && step.belt === belt ? timing.times.get(step.id) : undefined;
      if (!time) return [];
      const long = widthOf(time.start, time.end);
      return [
        <span key={`follows:${step.id}`} aria-hidden data-running={phase.running.has(step.id) || undefined} className="bar-follows pointer-events-none absolute flex items-center overflow-hidden" style={{ left: px(time.start), width: long, ...FOLLOW }}>
          {long >= needs(said) && <span className="truncate px-2 text-[11px] leading-none">{said}</span>}
        </span>,
      ];
    });
  };

  const groupCount = sections.reduce((count, section) => count + section.rows.length, 0);
  const chosen = selected === null ? undefined : motion.steps.find((step) => step.id === selected);
  const chosenAt = chosen && timing.times.get(chosen.id);
  /** Scrolls the ruler by dragging its bar at the foot: the thumb follows the pointer at once. */
  const thumb = useRef<{ x: number; from: number } | null>(null);
  return (
    <div ref={root} className="flex min-h-0 flex-1 flex-col text-[13px]">
      <div className="tl-band grid shrink-0" style={{ ...COLUMNS, height: ROW }}>
        <div className="flex min-w-0 items-center justify-between gap-2 border-r border-b pr-[10px] pl-3 font-mono text-[10px] text-muted-foreground">
          <span className="truncate">{countOf(groupCount, "moving group")}</span>
          {onApprove && <span title="Approved">OK</span>}
        </div>
        <div
          ref={lanes}
          role="group"
          aria-label="Ruler"
          title="Click or drag to move the playhead"
          className="relative cursor-ew-resize touch-none overflow-hidden select-none"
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
          {/* The ruler's foot line, drawn inside it so the playhead runs over it unbroken into the rows. */}
          <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-border" />
          <div className={cn("absolute inset-y-0 left-0", SLIDES)} style={{ width: wide }}>
            {marks.map((mark) => (
              <span key={mark.at} aria-hidden className={cn("absolute bottom-0 w-px", mark.labelled ? "tl-tick h-[9px]" : "h-1 bg-border")} style={{ left: px(mark.at) }} />
            ))}
            {labelled.map(
              (mark) =>
                !crowds(mark.at) && (
                  <span key={`label:${mark.at}`} className={cn("absolute top-1 font-mono text-[10px] leading-none text-muted-foreground tabular-nums", mark.at > 0 && "-translate-x-1/2")} style={{ left: px(mark.at) + (mark.at > 0 ? 0 : 2) }}>
                    {round(mark.at)} s
                  </span>
                ),
            )}
            {end !== undefined && (
              <>
                <span aria-hidden className="absolute bottom-0 h-[9px] w-px bg-foreground/60" style={{ left: px(end) }} />
                {end * perSecond > 60 && (
                  <span className="absolute top-1 -translate-x-full pr-0.5 font-mono text-[10px] leading-none whitespace-nowrap tabular-nums" style={{ left: px(end) + 6 }}>
                    {round(end)} s
                  </span>
                )}
              </>
            )}
            {motion.target !== undefined && (
              <span className="absolute inset-y-0 border-l border-foreground/40 pt-1 pl-1 font-mono text-[10px] leading-none whitespace-nowrap text-muted-foreground" style={{ left: px(motion.target) }}>
                Target {round(motion.target)} s
              </span>
            )}
            {/* The playhead's top, in the same layer as the marks so it covers the one it stands on: its line runs from under
                the time tag, which stands centred on it, and flush inside the ruler at its ends. */}
            <span aria-hidden {...AT_PLAYHEAD} className="pointer-events-none absolute top-[4px] bottom-0 w-px bg-primary" style={{ left: PLAYHEAD_X }} />
          </div>
          <span ref={clock} {...AT_PLAYHEAD} className="tag-slim absolute top-[4px] w-14 justify-center whitespace-nowrap tabular-nums" style={{ left: `clamp(0px, calc(${PLAYHEAD_X} + 0.5px - var(--sx, 0px) - 1.75rem), calc(100% - 3.5rem))` }} />
        </div>
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col">
        <ScrollArea className="min-h-0 flex-1">
          <div className="relative grid" style={COLUMNS}>
            <ul aria-label="Rows" className="flex flex-col border-r">
              {lines.map((line) =>
                line.kind === "section" ? (
                  <li key={`section:${line.section.name}`} className="tl-band flex border-b" style={{ height: HEAD }}>
                    <button type="button" aria-expanded={!line.folded} onClick={() => onFold(line.section.name)} className="item flex min-w-0 flex-1 items-center gap-[5px] pr-[10px] pl-2 text-[10.5px] font-semibold tracking-[0.01em] text-foreground/70">
                      <ChevronRight aria-hidden size={12} strokeWidth={1.8} className={cn("shrink-0 transition-transform", GLIDE, !line.folded && "rotate-90")} />
                      <span className="truncate">{line.section.name}</span>
                      <Busy on={busy(line.section.rows)} className="ml-auto" />
                      <span className="w-3 shrink-0 text-center font-mono text-[10px] font-normal text-muted-foreground tabular-nums">{line.section.rows.length}</span>
                    </button>
                  </li>
                ) : (
                  <li key={`row:${line.row.id}`} className={cn("flex items-center gap-1.5 border-b pr-2 pl-[18px] text-[11.5px]", line.row.follows !== undefined && "text-muted-foreground", fadeIn)} style={{ height: ROW }} title={line.row.follows === undefined ? undefined : `Turns with ${words.nameOf(line.row.follows)}`} onContextMenu={menuAt({ row: line.row })}>
                    <RowIcon row={line.row} />
                    <span className="truncate">{line.row.name}</span>
                    <Busy on={busy([line.row])} className="ml-auto" />
                    {onApprove && line.row.steps.length > 0 && <ApproveButton name={line.row.name} state={approvedOf(line.row.steps)} by={line.row.steps.find((step) => step.approved)?.approved?.by} onToggle={() => onApprove(line.row)} />}
                  </li>
                ),
              )}
            </ul>
            <div className="relative overflow-hidden">
              <div role="group" aria-label="Steps on the timeline" data-chain-on={chainOn || undefined} className={cn("relative", SLIDES)} style={{ width: wide }}>
                {/* A faint line down the lanes at each of the ruler's labels. */}
                {labelled.map((mark) => mark.at > 0 && <span key={`grid:${mark.at}`} aria-hidden className="tl-grid pointer-events-none absolute inset-y-0 w-px" style={{ left: px(mark.at) }} />)}
                {lines.map((line, at) => (
                  <div
                    key={line.kind === "row" ? `row:${line.row.id}` : `section:${line.section.name}:${line.folded}`}
                    className={cn("group/lane relative border-b", line.kind === "row" ? fadeIn : "tl-band")}
                    style={{ height: tall[at] }}
                    // A double click on the row's empty space adds a step there.
                    onDoubleClick={line.kind === "row" && onAdd ? (event) => event.target === event.currentTarget && onAdd(line.row, (event.clientX - event.currentTarget.getBoundingClientRect().left - PAD) / (perSecond || 1)) : undefined}
                  >
                    {line.kind === "row" &&
                      line.row.kind === "carried" &&
                      (holders?.get(line.row.id) ?? []).map((stretch, at, all) => {
                        // A holder's name starts where it takes the thing, after the bar of the step that passed it on.
                        const by = stretch.why === undefined ? undefined : timing.times.get(stretch.why);
                        const from = by ? by.end : stretch.from;
                        const long = ((all[at + 1]?.from ?? span) - from) * perSecond;
                        return (
                          long > 24 && (
                            <span key={`${stretch.from}:${stretch.on}`} data-held={stretch.on} className={cn("pointer-events-none absolute inset-y-0 truncate pl-1.5 text-[11px] leading-7 text-muted-foreground", !by && at > 0 && "border-l")} style={{ left: xOf(from), width: long }}>
                              {words.holderOf(stretch.on)}
                            </span>
                          )
                        );
                      })}
                    {line.kind === "row" && followed(line.row)}
                    {line.kind === "row" ? (line.row.kind === "carried" ? line.row.steps.map((step) => bar(step, false)) : barsOf(line.row)) : line.folded && line.section.rows.flatMap((row) => row.steps.map((step) => bar(step, true)))}
                    {/* Under the bars (they sit one layer up), so a bar that meets the playhead stays the one you grab. */}
                    {line.kind === "row" && onAdd && !busy([line.row]) && (
                      <Tool label={`Add a step for ${line.row.name} here`} render={<Button variant="quiet" size="icon-sm" {...AT_PLAYHEAD} onClick={() => onAdd(line.row)} className="absolute top-0 -translate-x-1/2 opacity-0 transition-opacity group-hover/lane:opacity-100 focus-visible:opacity-100" style={{ left: PLAYHEAD_X }} />}>
                        <Plus />
                      </Tool>
                    )}
                  </div>
                ))}
                {ghost?.was.map((was) => {
                  const line = lineOfOwner.get(was.owner);
                  if (line === undefined) return null;
                  const size = lines[line]!.kind === "section" ? THIN : BAR;
                  return <span key={`was:${was.id}`} aria-hidden data-was={was.id} className="bar-was pointer-events-none absolute" style={{ top: tops[line]! + size.top, height: size.height, left: px(was.start), width: widthOf(was.start, was.end) }} />;
                })}
                <Links links={links} phase={phase} playing={player.playing} selected={selected} height={height} chain={chainOn ? chain : undefined} />
                <AnimatePresence>{cursorAt && <KinoraCursor key="kinora" x={cursorAt.x} y={cursorAt.y} held={cursor!.held} flip={cursorAt.flip} />}</AnimatePresence>
                <span aria-hidden {...AT_PLAYHEAD} className="pointer-events-none absolute inset-y-0 z-[3] w-px bg-primary" style={{ left: PLAYHEAD_X }} />
              </div>
            </div>
          </div>
        </ScrollArea>
        {zoomed && (
          <div aria-hidden data-orientation="horizontal" data-scrolling="" className="scrollbar absolute right-0 bottom-0" style={{ left: NAMES }}>
            <div
              style={{ width: `${(width / wide) * 100}%`, transform: `translateX(calc(var(--sx, 0px) * ${width / wide}))` }}
              className="cursor-grab touch-none active:cursor-grabbing"
              onPointerDown={(event) => (event.currentTarget.setPointerCapture(event.pointerId), (thumb.current = { x: event.clientX, from: scroll.current }))}
              onPointerMove={(event) => thumb.current && event.currentTarget.hasPointerCapture(event.pointerId) && scrollTo(thumb.current.from + (event.clientX - thumb.current.x) * (wide / width))}
              onPointerUp={() => (thumb.current = null)}
              onPointerCancel={() => (thumb.current = null)}
            />
          </div>
        )}
      </div>
      <div className="tl-band flex shrink-0 items-center gap-2 border-t pr-1 pl-3 text-[11px] text-muted-foreground" style={{ height: ROW }}>
        {chosen && chosenAt ? (
          <span className="min-w-0 truncate">
            <span className="font-medium text-foreground">{words.nameOf(ownerOf(chosen))}</span>
            {" · "}
            {labels.get(chosen.id)}
            {" · "}
            <span className="font-mono text-[10px] tabular-nums">
              {chosenAt.start.toFixed(2)} s → {chosenAt.end.toFixed(2)} s ({(chosenAt.end - chosenAt.start).toFixed(2)} s)
            </span>
          </span>
        ) : (
          <span className="min-w-0 truncate">Click a step for its times. Pinch, or Ctrl and scroll, to zoom.</span>
        )}
        <span className="ml-auto flex shrink-0 items-center">
          {chainOn && timing.chain.length > 0 && (
            <span className="mr-2 flex items-center gap-1.5 font-mono text-[10px] tabular-nums">
              <span aria-hidden className="h-0.5 w-4 bg-foreground" />
              Critical path · {countOf(timing.chain.length, "step")} · {round(timing.cycle)} s
            </span>
          )}
          {zoomed && (
            <Tool label="Fit the whole cycle" render={<Button variant="quiet" size="icon-sm" onClick={() => (scrollTo(0, 0), zoomTo(1))} />}>
              <Scan />
            </Tool>
          )}
          <Tool label="Zoom out" render={<Button variant="quiet" size="icon-sm" disabled={!zoomed} onClick={() => zoomBy(1 / ZOOM_STEP)} />}>
            <Minus />
          </Tool>
          <Tool label="Zoom in" render={<Button variant="quiet" size="icon-sm" disabled={zoomNow >= most} onClick={() => zoomBy(ZOOM_STEP)} />}>
            <Plus />
          </Tool>
        </span>
      </div>
    </div>
  );
}

/** How round a line between two steps turns, in pixels. */
const TURN = 4;
/** How far left of two bars that start together their line runs, in pixels. */
const ASIDE = 7;
/** Half the height of the bar on a line `tall` px high: where a line that drops onto it meets its edge. A folded heading's bars are slim. */
const halfBar = (tall: number) => (tall === HEAD ? THIN.height : BAR.height) / 2;
/** A place on the middle of a pixel, so a 1 px line down the chart stays sharp. */
const sharp = (x: number) => Math.round(x) + 0.5;

/**
 * The line from one step, at `x1` on the row at `y1`, to the start of the step that waits for it, at
 * `x2` on the row at `y2`, whose bar is `half` px from its middle to its edge: an elbow with small round corners.
 *
 * - after a wait, level out of the first bar's end, straight down or up half way between the two
 *   bars, and level into the second;
 * - with no wait there is no room between the bars, so the line drops straight from the instant both
 *   share onto the second bar's edge;
 * - two steps that start together (`together`) are joined on their left, like a bracket.
 */
function linkPath(x1: number, y1: number, x2: number, y2: number, together: boolean, half: number): string {
  if (y1 === y2) return `M${x1},${y1}H${x2}`;
  const down = Math.sign(y2 - y1);
  const turn = Math.min(TURN, Math.abs(y2 - y1) / 2);
  if (together) {
    const aside = sharp(x1 - ASIDE);
    return `M${x1},${y1}H${aside + turn}Q${aside},${y1} ${aside},${y1 + down * turn}V${y2 - down * turn}Q${aside},${y2} ${aside + turn},${y2}H${x2}`;
  }
  const middle = sharp((x1 + x2) / 2);
  if (x2 - middle >= turn && middle - x1 >= turn) return `M${x1},${y1}H${middle - turn}Q${middle},${y1} ${middle},${y1 + down * turn}V${y2 - down * turn}Q${middle},${y2} ${middle + turn},${y2}H${x2}`;
  return `M${x1},${y1}H${sharp(x2)}V${y2 - down * half}`;
}

/** A line from a step (`before`) to the step that waits for it (`step`), as `linkPath` draws it, and where it leaves the first. */
type LinkShape = { step: string; before: string; d: string; x1: number; y1: number };

/**
 * Where the lines between steps run, for `linkPath`, and the dots where one step starts several. They
 * change only with the steps, the rows and the scale, not as the cycle plays.
 */
function linkShapes(steps: readonly MotionStep[], times: Timing["times"], lineOf: ReadonlyMap<string, number>, middles: readonly number[], tall: readonly number[], xOf: (seconds: number) => number) {
  const starts = new Map<string, number>();
  const shapes = steps.flatMap((step): LinkShape[] => {
    const { start } = step;
    if ("first" in start) return [];
    const before = "after" in start ? start.after : start.with;
    const from = lineOf.get(before);
    const to = lineOf.get(step.id);
    const other = times.get(before);
    if (from === undefined || to === undefined || !other) return [];
    starts.set(before, (starts.get(before) ?? 0) + 1);
    const x1 = xOf("after" in start ? other.end : other.start);
    const x2 = xOf(times.get(step.id)!.start);
    // Half a pixel down, so a level 1 px line stays sharp.
    const [y1, y2] = [middles[from]! + 0.5, middles[to]! + 0.5];
    return [{ step: step.id, before, d: linkPath(x1, y1, x2, y2, "with" in start, halfBar(tall[to]!)), x1, y1 }];
  });
  const dots = [...starts].flatMap(([id, count]) => {
    const first = shapes.find((shape) => shape.before === id);
    return count > 1 && first ? [{ id, x: first.x1, y: first.y1 }] : [];
  });
  return { shapes, dots };
}

/**
 * The lines from each step to the steps that wait for it, with a dot where one step starts several:
 * faint and dashed until the first step is done, darker and solid after. While the cycle plays, dashes in the main colour
 * flow along a line whose first step runs, or whose second step still waits after it: you see what
 * comes next. With the critical path on (`chain`), the lines along it are dark and the others fainter.
 */
function Links({ links, phase, playing, selected, height, chain }: { links: ReturnType<typeof linkShapes>; phase: Phase; playing: boolean; selected: string | null; height: number; chain?: ReadonlySet<string> }) {
  const { running, done } = phase;
  const paths = links.shapes.map(({ step, before, d }) => {
    const waits = !running.has(step) && !done.has(step);
    const onChain = chain?.has(step) && chain.has(before);
    return { key: step, d, done: done.has(before), strong: selected === step || selected === before || onChain, faint: chain !== undefined && !onChain, flows: playing && waits && (running.has(before) || done.has(before)) };
  });
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-[2] overflow-visible" style={{ height }} width="100%" height={height}>
      {paths.map((path) => (
        <path key={path.key} d={path.d} fill="none" strokeWidth={1} strokeDasharray={path.done ? undefined : "3 3"} className={cn("transition-[stroke] duration-200 motion-reduce:transition-none", path.strong ? "stroke-foreground" : path.faint ? "stroke-foreground/20" : path.done ? "tl-link-done" : "tl-link")} />
      ))}
      {paths.map((path) => path.flows && <path key={path.key} d={path.d} fill="none" strokeWidth={2} strokeLinecap="round" className="link-flow" />)}
      {links.dots.map((dot) => (
        <circle key={`dot:${dot.id}`} cx={dot.x} cy={dot.y} r={3} strokeWidth={1} className="fill-background stroke-foreground/50" />
      ))}
    </svg>
  );
}

function RowIcon({ row }: { row: Row }) {
  const Icon = KIND_ICONS[row.kind];
  return <Icon aria-hidden size={11} className="shrink-0 text-muted-foreground" />;
}

/** A small dot in the main colour while something on the row moves. */
function Busy({ on, className }: { on: boolean; className?: string }) {
  return <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full bg-primary transition-opacity", !on && "opacity-0", className)} />;
}
