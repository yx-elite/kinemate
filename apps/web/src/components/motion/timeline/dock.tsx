"use client";

import { type MotionFile, type MotionStep, timing as timingOf } from "@kinemate/schema";
import type { PreviewHandle } from "@kinemate/viewer";
import { cn } from "cn";
import { ChevronDown, CirclePause, Pause, Play, Repeat, SkipBack, StepForward } from "lucide-react";
import { type RefObject, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { AGENT } from "@/lib/agent";
import { menuOpen, typing } from "@/components/model/stage-tools";
import { SearchField } from "@/components/search-field";
import { Segmented } from "@/components/segmented";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { useKept } from "@/hooks/use-kept";
import { useKeptWidth } from "@/hooks/use-kept-width";
import { useResizeEdge } from "@/hooks/use-resize-edge";
import { TimelineChart } from "./chart";
import { sectionsOf, stepOrder } from "./layout";
import { StepList } from "./step-list";
import { SPEEDS, usePlayer } from "./use-player";
import { round, wordsFor } from "./words";

/** How tall the open dock may be, in pixels. */
const HEIGHT = { least: 132, start: 248, most: 560 };

type Props = {
  view: RefObject<PreviewHandle | null>;
  motion: MotionFile;
  /** Whether `motion` is Kinora's newest draft, not the saved motion. */
  draft: boolean;
  /** Saves the draft as the module's motion, in the window that builds; undefined elsewhere. */
  onAccept?: () => void;
  accepting: boolean;
  /** Where each group stands as drawn, in mm, once the 3D view knows: it puts each group under its nearest station. */
  middles?: ReadonlyMap<string, readonly [number, number, number]>;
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
 * list. Drag its top edge to make it taller, or fold it to its bar. Space plays and pauses, and the
 * arrow keys go to the step before or after, anywhere on the page but in a text field.
 */
export function TimelineDock({ view, motion, draft, onAccept, accepting, middles, onMark, phone, onHeight }: Props) {
  const timing = useMemo(() => timingOf(motion.steps), [motion]);
  const order = useMemo(() => stepOrder(motion.steps, timing.times), [motion, timing]);
  const words = useMemo(() => wordsFor(motion, motion.steps), [motion]);
  const player = usePlayer(view, timing, order);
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
    const owner = step.do === "move" ? motion.groups.find((group) => group.id === step.group) : motion.belts.find((belt) => belt.id === step.belt);
    onMark(owner?.parts ?? []);
    player.seek(timing.times.get(step.id)!.start);
  };
  // A new cycle leaves nothing chosen.
  const [motionWas, setMotionWas] = useState(motion);
  if (motionWas !== motion) {
    setMotionWas(motion);
    setSelected(null);
  }
  useEffect(() => () => onMark([]), [onMark]);

  const press = useEffectEvent((event: KeyboardEvent) => {
    // A focused button takes Space for itself, and a scrolling list the arrows.
    if (typing(event.target) || menuOpen() || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target instanceof HTMLButtonElement && event.key === " ") return;
    if (event.key === " ") player.toggle();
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
  useEffect(() => {
    const box = root.current!;
    const watch = new ResizeObserver(() => onHeight(box.offsetHeight));
    watch.observe(box);
    return () => {
      watch.disconnect();
      onHeight(0);
    };
  }, [onHeight]);
  const clock = useRef<HTMLSpanElement>(null);
  useEffect(() => player.onFrame((seconds) => clock.current && (clock.current.textContent = seconds.toFixed(2))), [player]);

  const { playing, settings, change } = player;
  return (
    <section ref={root} aria-label="Timeline" style={shut ? undefined : { height: phone ? undefined : height }} className={cn("menu pointer-events-auto relative flex flex-col overflow-hidden p-0", phone && !shut && "max-h-[45dvh]", dragging && "select-none")}>
      {!phone && !shut && <div {...edge} className="focus-ring absolute inset-x-3 top-0 z-10 h-2 cursor-row-resize touch-none" />}
      <div className="flex h-11 shrink-0 items-center gap-1 px-1.5">
        {!phone && (
          <Button variant="quiet" size="icon-sm" aria-label="To the start" onClick={() => player.seek(0)}>
            <SkipBack />
          </Button>
        )}
        <Button variant="quiet" size="icon-sm" aria-label={playing ? "Pause" : "Play"} disabled={timing.cycle === 0} onClick={player.toggle}>
          {playing ? <Pause /> : <Play />}
        </Button>
        {!phone && (
          <>
            <Button variant="quiet" size="icon-sm" aria-label="Go round again" aria-pressed={settings.loop} onClick={() => change({ loop: !settings.loop })}>
              <Repeat />
            </Button>
            <Segmented size="sm" label="Speed" value={settings.speed} onChange={(speed) => change({ speed })} choices={SPEEDS.map((value) => ({ value, label: `${value}×` }))} />
          </>
        )}
        <span className="px-1.5 text-[13px] whitespace-nowrap text-muted-foreground tabular-nums" aria-label="Time in the cycle">
          <span ref={clock} className="text-foreground">
            0.00
          </span>{" "}
          / {round(timing.cycle)} s
        </span>
        <Button variant="quiet" size="icon-sm" aria-label="Next step" title="Play the next step" disabled={order.length === 0} onClick={player.nextStep}>
          <StepForward />
        </Button>
        {!phone && (
          <Button variant="quiet" size="icon-sm" aria-label="Pause after each step" aria-pressed={settings.pauseEach} onClick={() => change({ pauseEach: !settings.pauseEach })}>
            <CirclePause />
          </Button>
        )}
        <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
          {draft && (
            <>
              <Tag className="max-md:hidden">{AGENT}&rsquo;s draft</Tag>
              {onAccept && (
                <Button size="sm" disabled={accepting} onClick={onAccept} title="Save every belt, group and step Kinora found as this module's motion">
                  Accept all
                </Button>
              )}
            </>
          )}
          {!phone && <SearchField label="Find a part" value={find} onChange={setFind} className="w-40 @max-[900px]/stage:hidden" />}
          <span className="px-1.5 text-[13px] whitespace-nowrap" aria-label="Cycle time">
            Cycle <span className="font-medium tabular-nums">{round(timing.cycle)} s</span>
          </span>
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
          <Button variant="quiet" size="icon-sm" aria-label={shut ? "Unfold the timeline" : "Fold the timeline"} aria-expanded={!shut} onClick={() => keepShut(shut ? "open" : "shut")}>
            <ChevronDown className={cn("transition-transform", shut && "rotate-180")} />
          </Button>
        </div>
      </div>
      {!shut &&
        (list ? (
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
            onFold={(name) => setFolded((now) => new Set(now.has(name) ? [...now].filter((other) => other !== name) : [...now, name]))}
          />
        ))}
    </section>
  );
}
