"use client";

import { applyChanges, type MotionStep, timing as timingOf } from "@kinemate/schema";
import type { PreviewHandle } from "@kinemate/viewer";
import { cn } from "cn";
import { ChevronDown, CirclePause, Pause, Play, Repeat, SkipBack, StepForward } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { type RefObject, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AGENT } from "@/lib/agent";
import { menuOpen, Tool, typing } from "@/components/model/stage-tools";
import { SearchField } from "@/components/search-field";
import { Segmented } from "@/components/segmented";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useKept } from "@/hooks/use-kept";
import { useKeptWidth } from "@/hooks/use-kept-width";
import { useResizeEdge } from "@/hooks/use-resize-edge";
import { GLIDE } from "@/lib/glide";
import { TimelineChart } from "./chart";
import type { MotionState } from "../use-motion";
import { CycleTime } from "./cycle-time";
import { NUDGE, nudged, sectionsOf, stepOrder } from "./layout";
import { StepCard } from "./step-card";
import { StepList } from "./step-list";
import { SPEEDS, usePlayer } from "./use-player";
import { round, wordsFor } from "./words";

/** How tall the open dock may be, in pixels. */
const HEIGHT = { least: 132, start: 264, most: 560 };
/** How tall its bar is, which is all that shows of a folded dock. */
const BAR = 44;

type Props = {
  view: RefObject<PreviewHandle | null>;
  /** The motion that plays, a draft or saved, and the one path to change it. Shows only with a motion. */
  state: MotionState;
  /** Whether this window builds: it accepts a draft and changes the motion. */
  canEdit: boolean;
  /** Where the chosen step's card goes, on the stage's right. */
  cardPlace: HTMLElement | null;
  /** Where each group stands as drawn, in mm, once the 3D view knows: it puts each group under its nearest station. */
  middles?: ReadonlyMap<string, readonly [number, number, number]>;
  /** Opens the chat with Kinora with these words in its box, to ask about the chosen step. */
  onAsk: (about: string) => void;
  /** Counts the clicks beside the machine: each one leaves no step chosen. */
  clears: number;
  /** Marks the parts of the chosen step's group or belt in 3D. */
  onMark: (paths: readonly string[]) => void;
  /** On a phone the dock holds the step list only. */
  phone: boolean;
  /** Hears how tall the dock stands, so the 3D view and the cards keep above it. */
  onHeight: (pixels: number) => void;
};

/**
 * The dock under the 3D view on the Motion page: play, pause, go round again, how fast, the time,
 * Next step and Pause after each step, the cycle time, and the cycle as a timeline or a numbered
 * list. Drag its top edge to make it taller, or fold it to its bar: it glides shut, and what stands
 * above it hears the new height at once, so everything moves together. Space plays and pauses, and
 * the arrow keys go to the step before or after, anywhere on the page but in a text field.
 */
export function TimelineDock({ view, state, canEdit, cardPlace, middles, onAsk, clears, onMark, phone, onHeight }: Props) {
  const saved = state.motion!;
  const base = useMemo(() => timingOf(saved.steps), [saved]);
  /** The step as you drag its bar, shown on the timeline before it is saved. */
  const [preview, setPreview] = useState<MotionStep | null>(null);
  const motion = useMemo(() => (preview ? applyChanges(saved, [{ change: "step", step: preview }]) : saved), [saved, preview]);
  const timing = useMemo(() => (preview ? timingOf(motion.steps) : base), [motion, preview, base]);
  const order = useMemo(() => stepOrder(saved.steps, base.times), [saved, base]);
  const words = useMemo(() => wordsFor(saved, saved.steps), [saved]);
  const player = usePlayer(view, base, order);
  const changeStep = (step: MotionStep) => state.change([{ change: "step", step }]);
  const [find, setFind] = useState("");
  const sections = useMemo(() => {
    const all = sectionsOf(motion, timing.times, middles);
    const text = find.trim().toLowerCase();
    if (!text) return all;
    const parts = new Map([...motion.belts, ...motion.groups].map((thing) => [thing.id, thing.parts]));
    const fits = (id: string, name: string) => name.toLowerCase().includes(text) || (parts.get(id) ?? []).some((path) => path.toLowerCase().includes(text));
    return all.map((section) => ({ ...section, rows: section.rows.filter((row) => fits(row.id, row.name)) })).filter((section) => section.rows.length > 0);
  }, [motion, timing, middles, find]);
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [shutKept, keepShut] = useKept("km-timeline");
  const shut = shutKept === "shut";
  const [listKept, keepList] = useKept("km-timeline-view");
  const list = phone || listKept === "steps";
  const [height, setHeight] = useKeptWidth("km-timeline-height", HEIGHT);
  const { dragging, edge } = useResizeEdge({ label: "Resize the timeline", side: "top", width: height, least: HEIGHT.least, most: HEIGHT.most, onWidth: setHeight, onReset: () => setHeight(HEIGHT.start) });

  const choose = (step: MotionStep) => {
    setSelected(step.id);
    const owner = step.do === "move" ? saved.groups.find((group) => group.id === step.group) : saved.belts.find((belt) => belt.id === step.belt);
    onMark(owner?.parts ?? []);
    player.seek(base.times.get(step.id)!.start);
  };
  const close = () => {
    setSelected(null);
    onMark([]);
  };
  // Another proposal's cycle leaves nothing chosen; an edit keeps the step chosen.
  const [proposalWas, setProposalWas] = useState(saved.fromProposal);
  if (proposalWas !== saved.fromProposal) {
    setProposalWas(saved.fromProposal);
    setSelected(null);
  }
  // A click beside the machine leaves no step chosen. The stage clears the marks itself.
  const [clearsSeen, setClearsSeen] = useState(clears);
  if (clearsSeen !== clears) {
    setClearsSeen(clears);
    setSelected(null);
  }
  const chosen = saved.steps.find((step) => step.id === selected);
  useEffect(() => () => onMark([]), [onMark]);

  const press = useEffectEvent((event: KeyboardEvent) => {
    // A focused button takes Space for itself, and a scrolling list the arrows.
    if (typing(event.target) || menuOpen() || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target instanceof HTMLButtonElement && event.key === " ") return;
    const way = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (event.shiftKey && way && chosen && state.canChange) changeStep({ ...chosen, start: nudged(chosen.start, way * NUDGE), by: "you" });
    else if (event.shiftKey) return;
    else if (event.key === " ") player.toggle();
    else if (event.key === "ArrowRight") player.goBeside(1);
    else if (event.key === "ArrowLeft") player.goBeside(-1);
    else return;
    event.preventDefault();
  });
  useEffect(() => {
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);

  const root = useRef<HTMLElement>(null);
  // The height it glides to is told at once, not each frame of the glide. A phone's dock is as tall as its list.
  useEffect(() => {
    if (!phone) return onHeight(shut ? BAR : height);
    const box = root.current!;
    const watch = new ResizeObserver(() => onHeight(box.offsetHeight));
    watch.observe(box);
    return () => watch.disconnect();
  }, [phone, shut, height, onHeight]);
  useEffect(() => () => onHeight(0), [onHeight]);
  const clock = useRef<HTMLSpanElement>(null);
  useEffect(() => player.onFrame((seconds) => clock.current && (clock.current.textContent = seconds.toFixed(2))), [player]);

  const { playing, settings, change } = player;
  return (
    <section
      ref={root}
      aria-label="Timeline"
      style={phone ? undefined : { height: shut ? BAR : height }}
      className={cn("menu pointer-events-auto relative flex flex-col overflow-hidden p-0", phone ? !shut && "max-h-[45dvh]" : !dragging && ["transition-[height]", GLIDE], dragging && "select-none")}
    >
      {!phone && !shut && <div {...edge} className="focus-ring absolute inset-x-3 top-0 z-10 h-2 cursor-row-resize touch-none" />}
      <div className="flex h-11 shrink-0 items-center gap-1 px-1.5">
        {!phone && (
          <Tool label="To the start" render={<Button variant="quiet" size="icon-sm" onClick={() => player.seek(0)} />}>
            <SkipBack />
          </Tool>
        )}
        <Tool label={playing ? "Pause" : "Play"} keys={["Space", "Space"]} render={<Button variant="quiet" size="icon-sm" disabled={timing.cycle === 0} onClick={player.toggle} />}>
          {playing ? <Pause /> : <Play />}
        </Tool>
        {!phone && (
          <>
            <Tool label="Go round again" render={<Button variant="quiet" size="icon-sm" aria-pressed={settings.loop} onClick={() => change({ loop: !settings.loop })} />}>
              <Repeat />
            </Tool>
            <Segmented size="sm" label="Speed" value={settings.speed} onChange={(speed) => change({ speed })} choices={SPEEDS.map((value) => ({ value, label: `${value}×` }))} />
          </>
        )}
        <span className="px-1.5 text-[13px] whitespace-nowrap text-muted-foreground tabular-nums" aria-label="Time in the cycle">
          <span ref={clock} className="text-foreground">
            0.00
          </span>{" "}
          / {round(timing.cycle)} s
        </span>
        <Tool label="Next step" render={<Button variant="quiet" size="icon-sm" disabled={order.length === 0} onClick={player.nextStep} />}>
          <StepForward />
        </Tool>
        {!phone && (
          <Tool label="Pause after each step" render={<Button variant="quiet" size="icon-sm" aria-pressed={settings.pauseEach} onClick={() => change({ pauseEach: !settings.pauseEach })} />}>
            <CirclePause />
          </Tool>
        )}
        <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
          {state.draft && (
            <>
              <Tag className="max-md:hidden">{AGENT}&rsquo;s draft</Tag>
              {canEdit && (
                <Tooltip>
                  <TooltipTrigger render={<Button size="sm" disabled={state.accepting} onClick={() => void state.accept()} />}>Accept all</TooltipTrigger>
                  <TooltipContent side="top">Save everything {AGENT} found</TooltipContent>
                </Tooltip>
              )}
            </>
          )}
          {!phone && <SearchField label="Find a part" value={find} onChange={setFind} className="w-40 @max-[900px]/stage:hidden" />}
          <CycleTime cycle={timing.cycle} target={saved.target} onTarget={state.canChange ? (target) => state.change([{ change: "target", target }]) : undefined} />
          {!phone && !shut && (
            <Segmented
              size="sm"
              label="Show the cycle as"
              value={list ? "steps" : "timeline"}
              onChange={(next) => keepList(next)}
              choices={[
                { value: "timeline", label: "Timeline" },
                { value: "steps", label: "Steps" },
              ]}
            />
          )}
          <Tool label={shut ? "Unfold the timeline" : "Fold the timeline"} render={<Button variant="quiet" size="icon-sm" aria-expanded={!shut} onClick={() => keepShut(shut ? "open" : "shut")} />}>
            <ChevronDown className={cn("transition-transform", GLIDE, shut && "rotate-180")} />
          </Tool>
        </div>
      </div>
      {/* On a computer the cycle stays under a folded dock, cut off by it, so folding only glides its height. */}
      {(!phone || !shut) && (
        <div inert={shut} style={phone ? undefined : { height: height - BAR }} className={cn("flex min-h-0 shrink-0 flex-col transition-opacity", GLIDE, phone && "flex-1", shut && "opacity-0")}>
        {list ? (
          <StepList order={order} timing={timing} phase={player.phase} words={words} selected={selected} onSelect={choose} />
        ) : (
          <TimelineChart
            motion={motion}
            timing={timing}
            sections={sections}
            phase={player.phase}
            player={player}
            words={words}
            selected={selected}
            onSelect={choose}
            folded={folded}
            base={base}
            onDrag={
              state.canChange
                ? (step, done) => {
                    setPreview(done ? null : step);
                    if (done) changeStep(step);
                  }
                : undefined
            }
            onFold={(name) => setFolded((now) => new Set(now.has(name) ? [...now].filter((other) => other !== name) : [...now, name]))}
          />
        )}
        </div>
      )}
      {cardPlace &&
        createPortal(
          <AnimatePresence>
            {chosen && !phone && (
              <StepCard
                key="step"
                motion={saved}
                timing={base}
                step={chosen}
                words={words}
                onChange={state.canChange ? changeStep : undefined}
                onAsk={canEdit ? onAsk : undefined}
                onClose={close}
                readOnlyWhy={state.canChange ? undefined : state.draft ? (canEdit ? "Accept all to change this step." : `Only the builder can accept ${AGENT}\u2019s draft.`) : "Only the builder can change the motion."}
              />
            )}
          </AnimatePresence>,
          cardPlace,
        )}
    </section>
  );
}
