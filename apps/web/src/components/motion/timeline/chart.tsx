"use client";

import { type Held, type MotionFile, type MotionStep, moveFrom, type Timing } from "@kinemate/schema";
import { cn } from "cn";
import { Check, ChevronRight, Plus } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { Tool } from "@/components/model/stage-tools";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AGENT } from "@/lib/agent";
import { GLIDE } from "@/lib/glide";
import { KIND_ICONS } from "../proposal-view";
import { ApproveButton, approvedOf } from "./approve-check";
import { KinoraCursor } from "./kinora-cursor";
import { NUDGE, type Row, type Section, startAt, tickEvery } from "./layout";
import type { Phase, Player } from "./use-player";
import { round, type wordsFor } from "./words";

/** The height of one row, and of the ruler. */
const ROW = 28;
/** The room between a bar and the step that follows it on the same row, so two steps in a row read as one line with a seam. */
const SEAM = 2;
/** Room left of 0 s and right of the cycle's end, in pixels. */
const PAD = 8;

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
};

export type Ghost = { ids: ReadonlySet<string>; was: readonly { id: string; owner: string; start: number; end: number }[] };
export type Cursor = { step: string; grip: "start" | "end"; held: boolean };

/** How close, in pixels, a dragged bar snaps to the end or start of another step. */
const SNAP = 8;
/** A row that comes into sight when its station unfolds fades in. */
const FADE_IN = "transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none";
/** How far, in pixels, the pointer goes before a press on a bar becomes a drag. */
const DRAG_AFTER = 3;

/**
 * The cycle as a timing chart: a row for each belt and group, under its station, and for each
 * thing the machine carries, with who holds it written along its row; a grey bar for each step, the ruler in seconds, and the playhead. Lines run from a step to the one that waits for
 * it: solid once it is done, dashed before. A folded station shows all its steps on one row. Click
 * a bar to choose its step, or the ruler to move the playhead; drag along the ruler to scrub.
 */
export function TimelineChart({ motion, timing, sections, phase, player, words, selected, onSelect, folded, onFold, onDrag, base, onApprove, onAdd, onMenu, held: holders, ghost, cursor, least = 0 }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const lanes = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // The scale holds while you drag: a shorter cycle never zooms the bars out from under the pointer.
  const span = Math.max(timing.cycle, base.cycle, motion.target ?? 0, least) || 1;
  const perSecond = Math.max(0, width - 2 * PAD) / span;
  const xOf = (seconds: number) => PAD + seconds * perSecond;

  useEffect(() => {
    const box = lanes.current!;
    const watch = new ResizeObserver(() => setWidth(box.clientWidth));
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  // The chart itself shows at once, as every tab does: only rows that come later fade in.
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const fadeIn = shown && FADE_IN;
  // The playhead moves each frame without React: one style the line, the chip and the hatching all read.
  const clock = useRef<HTMLSpanElement>(null);
  useEffect(
    () =>
      player.onFrame((seconds) => {
        root.current?.style.setProperty("--x", `${PAD + seconds * perSecond}px`);
        if (clock.current) clock.current.textContent = `${seconds.toFixed(2)} s`;
      }),
    [player, perSecond],
  );

  const lines: Line[] = sections.flatMap((section): Line[] => (folded.has(section.name) ? [{ kind: "section", section, folded: true }] : [{ kind: "section", section, folded: false }, ...section.rows.map((row): Line => ({ kind: "row", row }))]));
  /** Where each step's bar is drawn: its line, for the lines between steps. */
  const lineOf = new Map<string, number>();
  /** The line of each belt's or group's row, for where a step stood before Kinora's change. */
  const lineOfOwner = new Map<string, number>();
  lines.forEach((line, at) => {
    const rows = line.kind === "row" ? [line.row] : line.folded ? line.section.rows : [];
    for (const row of rows) {
      lineOfOwner.set(row.id, at);
      for (const step of row.steps) lineOf.set(step.id, at);
    }
  });
  /** Where Kinora's cursor points now, on the bar it acts on, or nowhere while that bar doesn't show. */
  const cursorAt = (() => {
    const line = cursor && lineOf.get(cursor.step);
    const time = cursor && timing.times.get(cursor.step);
    if (!cursor || line === undefined || line === null || !time) return null;
    const x = cursor.grip === "end" ? xOf(time.end) - 4 : xOf(time.start) + 10;
    // Near the right edge its name goes on the left, so it stays in sight.
    return { x, y: line * ROW + ROW / 2, flip: x > width - 80 };
  })();
  const chain = new Set(timing.chain);
  const busy = (rows: readonly Row[]) => rows.some((row) => row.steps.some((step) => phase.running.has(step.id)));

  const scrub = (event: PointerEvent<HTMLElement>) => {
    const box = lanes.current!.getBoundingClientRect();
    player.seek(Math.min(span, Math.max(0, (event.clientX - box.left - PAD) / (perSecond || 1))));
  };
  const every = tickEvery(perSecond);
  // No marks until the ruler has a width.
  const ticks = perSecond ? Array.from({ length: Math.floor(span / every + 1e-9) + 1 }, (_, at) => at * every) : [];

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

  const bar = (step: MotionStep, thin: boolean) => {
    const { start, end } = timing.times.get(step.id)!;
    const grabbable = onDrag && !thin;
    const left = xOf(start);
    const long = Math.max(4, (end - start) * perSecond - SEAM);
    const name = `${words.what(step)}, ${round(end - start)} s, ${words.start(step)}${step.approved ? ", approved" : ""}${ghost?.ids.has(step.id) ? `, as ${AGENT} would change it` : ""}`;
    const from = step.do === "move" ? moveFrom(motion, timing.times, step.id) : undefined;
    return (
      <button
        key={step.id}
        type="button"
        aria-label={name}
        title={name}
        aria-pressed={selected === step.id}
        data-running={phase.running.has(step.id) || undefined}
        data-chain={chain.has(step.id) || undefined}
        onClick={() => onSelect(step)}
        onContextMenu={onMenu && ((event) => (event.preventDefault(), onMenu({ step }, { x: event.clientX, y: event.clientY })))}
        onPointerDown={grabbable ? (event) => grab(event, step) : undefined}
        style={{ left, width: long }}
        data-ghost={ghost?.ids.has(step.id) || undefined}
        className={cn(ghost?.ids.has(step.id) ? "bar-ghost" : "bar", "absolute z-[1] flex items-center overflow-hidden text-left", thin ? "top-[9px] h-2.5" : "top-[3px] h-[22px]", grabbable && "cursor-grab touch-none active:cursor-grabbing")}
      >
        <span aria-hidden className="bar-done absolute inset-y-0 left-0" style={{ width: `clamp(0px, calc(var(--x, 0px) - ${left}px), ${long}px)` }} />
        {!thin && long > 28 && <span className="relative truncate px-2 text-xs leading-none font-medium">{words.label(step, from)}</span>}
        {!thin && step.approved && long > 44 && <Check aria-hidden size={11} strokeWidth={2.5} className="relative mr-1.5 ml-auto shrink-0 opacity-60" />}
        {grabbable && <span data-edge="" aria-hidden className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize" />}
      </button>
    );
  };

  const groupCount = sections.reduce((count, section) => count + section.rows.length, 0);
  return (
    <div ref={root} className="flex min-h-0 flex-1 flex-col text-[13px]">
      <div className="grid h-6 shrink-0 grid-cols-[13rem_1fr] border-b">
        <span className="truncate px-3 leading-6 text-muted-foreground">
          {groupCount} {groupCount === 1 ? "moving group" : "moving groups"}
        </span>
        <div ref={lanes} role="group" aria-label="Ruler" title="Click or drag to move the playhead" className="relative cursor-ew-resize touch-none overflow-hidden select-none" onPointerDown={(event) => (event.currentTarget.setPointerCapture(event.pointerId), scrub(event))} onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && scrub(event)}>
          {ticks.map((tick) => (
            <span key={tick} className="absolute top-0 h-6 border-l pl-1 text-[11px] leading-6 text-muted-foreground tabular-nums" style={{ left: xOf(tick) }}>
              {round(tick)} s
            </span>
          ))}
          {motion.target !== undefined && (
            <span className="absolute top-0 h-6 border-l border-foreground/40 pl-1 text-[11px] leading-6 text-muted-foreground" style={{ left: xOf(motion.target) }}>
              Target {round(motion.target)} s
            </span>
          )}
          <span ref={clock} className="tag-slim absolute top-[3px] -translate-x-1/2 tabular-nums" style={{ left: "clamp(32px, var(--x, 8px), calc(100% - 32px))" }} />
        </div>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="relative grid grid-cols-[13rem_1fr]">
          <ul aria-label="Rows" className="flex flex-col">
            {lines.map((line) =>
              line.kind === "section" ? (
                <li key={`section:${line.section.name}`} className="flex border-b" style={{ height: ROW }}>
                  <button type="button" aria-expanded={!line.folded} onClick={() => onFold(line.section.name)} className="item flex min-w-0 flex-1 items-center gap-1.5 px-2 font-medium">
                    <ChevronRight aria-hidden size={14} className={cn("shrink-0 text-muted-foreground transition-transform", GLIDE, !line.folded && "rotate-90")} />
                    <span className="truncate">{line.section.name}</span>
                    <span className="ml-auto shrink-0 text-[11px] text-muted-foreground tabular-nums">{line.section.rows.length}</span>
                    <Busy on={busy(line.section.rows)} />
                  </button>
                </li>
              ) : (
                <li key={`row:${line.row.id}`} className={cn("flex items-center gap-1.5 pr-2 pl-7", fadeIn)} style={{ height: ROW }} onContextMenu={onMenu && ((event) => (event.preventDefault(), onMenu({ row: line.row }, { x: event.clientX, y: event.clientY })))}>
                  <RowIcon row={line.row} />
                  <span className="truncate">{line.row.name}</span>
                  <Busy on={busy([line.row])} className="ml-auto" />
                  {onApprove && line.row.steps.length > 0 && <ApproveButton name={line.row.name} state={approvedOf(line.row.steps)} by={line.row.steps.find((step) => step.approved)?.approved?.by} onToggle={() => onApprove(line.row)} />}
                </li>
              ),
            )}
          </ul>
          <div role="group" aria-label="Steps on the timeline" className="relative">
            {lines.map((line) => (
              <div
                key={line.kind === "row" ? `row:${line.row.id}` : `section:${line.section.name}:${line.folded}`}
                className={cn("group/lane relative", line.kind === "row" && fadeIn, line.kind === "section" && "border-b")}
                style={{ height: ROW }}
                // A double click on the row's empty space adds a step there.
                onDoubleClick={line.kind === "row" && onAdd ? (event) => event.target === event.currentTarget && onAdd(line.row, (event.clientX - event.currentTarget.getBoundingClientRect().left - PAD) / (perSecond || 1)) : undefined}
              >
                {line.kind === "row" &&
                  line.row.kind === "carried" &&
                  (holders?.get(line.row.id) ?? []).map((stretch, at, all) => {
                    // A holder's name starts where it takes the thing, after the bar of the step that passed it on.
                    const by = stretch.why === undefined ? undefined : timing.times.get(stretch.why);
                    const from = by ? by.end : stretch.from;
                    const wide = ((all[at + 1]?.from ?? span) - from) * perSecond;
                    return (
                      wide > 24 && (
                        <span key={`${stretch.from}:${stretch.on}`} data-held={stretch.on} className={cn("pointer-events-none absolute inset-y-0 truncate pl-1.5 text-[11px] leading-7 text-muted-foreground", !by && at > 0 && "border-l")} style={{ left: xOf(from), width: wide }}>
                          {words.holderOf(stretch.on)}
                        </span>
                      )
                    );
                  })}
                {line.kind === "row" ? line.row.steps.map((step) => bar(step, false)) : line.folded && line.section.rows.flatMap((row) => row.steps.map((step) => bar(step, true)))}
                {/* Under the bars (they sit one layer up), so a bar that meets the playhead stays the one you grab. */}
                {line.kind === "row" && onAdd && !line.row.steps.some((step) => phase.running.has(step.id)) && (
                  <Tool label={`Add a step for ${line.row.name} here`} render={<Button variant="quiet" size="icon-sm" onClick={() => onAdd(line.row)} className="absolute top-0 -translate-x-1/2 opacity-0 transition-opacity group-hover/lane:opacity-100 focus-visible:opacity-100" style={{ left: "var(--x, 8px)" }} />}>
                    <Plus />
                  </Tool>
                )}
              </div>
            ))}
            {ghost?.was.map((was) => {
              const line = lineOfOwner.get(was.owner);
              if (line === undefined) return null;
              return <span key={`was:${was.id}`} aria-hidden data-was={was.id} className="bar-was pointer-events-none absolute h-[22px]" style={{ top: line * ROW + 3, left: xOf(was.start), width: Math.max(4, (was.end - was.start) * perSecond - SEAM) }} />;
            })}
            <Links motion={motion} timing={timing} lineOf={lineOf} xOf={xOf} phase={phase} playing={player.playing} selected={selected} height={lines.length * ROW} />
            <AnimatePresence>{cursorAt && <KinoraCursor key="kinora" x={cursorAt.x} y={cursorAt.y} held={cursor!.held} flip={cursorAt.flip} />}</AnimatePresence>
            <span aria-hidden className="pointer-events-none absolute inset-y-0 z-[2] w-px bg-primary" style={{ left: "var(--x, 8px)" }} />
          </div>
        </div>
      </ScrollArea>
    </div>
  );
}

/** How round a line between two steps turns, in pixels, where it has the room. */
const TURN = 12;
/** How far a line swings out of a bar, in pixels, to turn where the next bar leaves it no room. */
const SWING = 20;
/** How far left of two bars that start together their line runs, in pixels. */
const ASIDE = 7;

/**
 * The line from one step, at `x1` on the row at `y1`, to the start of the step that waits for it, at
 * `x2` on the row at `y2`. It always leaves its bar level and comes into the next one level, with a
 * round turn at both ends, so both ends look alike:
 *
 * - after a wait, level out of the first bar's end, straight down or up half way between the two
 *   bars, and level into the second;
 * - with no wait there is no room between the bars, so the line swings out of the first bar's end,
 *   turns back onto the instant both share, runs straight, and swings into the second from its left;
 * - two steps that start together (`together`) are joined on their left, like a bracket.
 */
function linkPath(x1: number, y1: number, x2: number, y2: number, together: boolean): string {
  if (y1 === y2) return `M${x1},${y1}H${x2}`;
  const down = Math.sign(y2 - y1);
  const turn = Math.min(TURN, Math.abs(y2 - y1) / 2);
  if (together) {
    const aside = x1 - ASIDE;
    return `M${x1},${y1}Q${aside},${y1} ${aside},${y1 + down * turn}V${y2 - down * turn}Q${aside},${y2} ${x1},${y2}H${x2}`;
  }
  const middle = (x1 + x2) / 2;
  if (middle - x1 >= turn) return `M${x1},${y1}H${middle - turn}Q${middle},${y1} ${middle},${y1 + down * turn}V${y2 - down * turn}Q${middle},${y2} ${middle + turn},${y2}H${x2}`;
  return `M${x1},${y1}C${x1 + SWING},${y1} ${middle},${y1} ${middle},${y1 + down * turn}V${y2 - down * turn}C${middle},${y2} ${x2 - SWING},${y2} ${x2},${y2}`;
}

/**
 * The lines from each step to the steps that wait for it, with a dot where one step starts several:
 * faint until the first step is done, darker after. While the cycle plays, dashes in the main colour
 * flow along a line whose first step runs, or whose second step still waits after it: you see what
 * comes next.
 */
function Links({ motion, timing, lineOf, xOf, phase, playing, selected, height }: { motion: MotionFile; timing: Timing; lineOf: ReadonlyMap<string, number>; xOf: (seconds: number) => number; phase: Phase; playing: boolean; selected: string | null; height: number }) {
  const { running, done } = phase;
  const starts = new Map<string, number>();
  const paths = motion.steps.flatMap((step) => {
    const { start } = step;
    if ("first" in start) return [];
    const before = "after" in start ? start.after : start.with;
    const from = lineOf.get(before);
    const to = lineOf.get(step.id);
    const other = timing.times.get(before);
    if (from === undefined || to === undefined || !other) return [];
    starts.set(before, (starts.get(before) ?? 0) + 1);
    const x1 = xOf("after" in start ? other.end : other.start);
    const x2 = xOf(timing.times.get(step.id)!.start);
    const [y1, y2] = [from * ROW + ROW / 2, to * ROW + ROW / 2];
    const waits = !running.has(step.id) && !done.has(step.id);
    const flows = playing && waits && (running.has(before) || done.has(before));
    return [{ key: step.id, d: linkPath(x1, y1, x2, y2, "with" in start), done: done.has(before), strong: selected === step.id || selected === before, flows, x1, y1, before }];
  });
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-[2] overflow-visible" style={{ height }} width="100%" height={height}>
      {paths.map((path) => (
        <path key={path.key} d={path.d} fill="none" strokeWidth={1} strokeLinecap="round" className={cn("transition-[stroke] duration-200 motion-reduce:transition-none", path.strong ? "stroke-foreground" : path.done ? "stroke-foreground/60" : "stroke-foreground/25")} />
      ))}
      {paths.map((path) => path.flows && <path key={path.key} d={path.d} fill="none" strokeWidth={2} strokeLinecap="round" className="link-flow" />)}
      {[...starts].map(([id, count]) => {
        const first = paths.find((path) => path.before === id);
        return count > 1 && first ? <circle key={`dot:${id}`} cx={first.x1} cy={first.y1} r={3} strokeWidth={1} className="fill-background stroke-foreground/50" /> : null;
      })}
    </svg>
  );
}

function RowIcon({ row }: { row: Row }) {
  const Icon = KIND_ICONS[row.kind];
  return <Icon aria-hidden size={14} className="shrink-0 text-muted-foreground" />;
}

/** A small dot in the main colour while something on the row moves. */
function Busy({ on, className }: { on: boolean; className?: string }) {
  return <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full bg-primary transition-opacity", !on && "opacity-0", className)} />;
}
