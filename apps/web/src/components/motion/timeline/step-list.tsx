"use client";

import type { MotionFile, MotionStep, Timing } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { Check } from "lucide-react";
import { memo, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useSavedChoices } from "@/components/saved-choices";
import { ScrollArea } from "@/components/ui/scroll-area";
import { lessMotion } from "@/lib/glide";
import { KIND_ICONS } from "../proposal-view";
import { SIZES } from "./lane";
import { kindOf } from "./step-facts";
import type { Phase } from "./use-player";
import { round, type wordsFor } from "./words";

type Props = { motion: MotionFile; order: readonly MotionStep[]; timing: Timing; phase: Phase; playing: boolean; words: ReturnType<typeof wordsFor>; selected: string | null; onSelect: (step: MotionStep) => void; /** On a phone its lines are taller, for a finger. */ phone: boolean };

/** How tall a line is on a phone, in pixels. */
const FINGER = 36;
/** The room round the list, in pixels. */
const ROUND = 6;

/**
 * The cycle as a numbered list, for showing someone the machine: the steps that run now are lit,
 * those done are ticked. Click a step to go to its start. While the cycle plays, the list goes along with the step that
 * runs, until you scroll away yourself, and a step chosen elsewhere comes into sight.
 */
export function StepList({ motion, order, timing, phase, playing, words, selected, onSelect, phone }: Props) {
  const { row } = SIZES[useSavedChoices().choices.textSize];
  const tall = phone ? FINGER : row;
  const kinds = useMemo(() => new Map(order.map((step) => [step.id, kindOf(motion, step)])), [motion, order]);
  const [box, setBox] = useState<HTMLElement | null>(null);
  /** Whether the list goes along with the step that runs: not once you scrolled away yourself, until that step is in sight again. */
  const follows = useRef(true);
  useEffect(() => {
    if (!box) return;
    const away = () => void (follows.current = false);
    box.addEventListener("wheel", away, { passive: true });
    box.addEventListener("touchmove", away, { passive: true });
    return () => {
      box.removeEventListener("wheel", away);
      box.removeEventListener("touchmove", away);
    };
  }, [box]);
  /** Brings a step into sight, by its place in the list. One that runs (`along`) only while the list goes along. */
  const reveal = useEffectEvent((at: number, along: boolean) => {
    if (!box || at < 0) return;
    const place = ROUND + at * tall;
    if (place >= box.scrollTop - 1 && place + tall <= box.scrollTop + box.clientHeight + 1) return void (follows.current = true);
    if (along && !follows.current) return;
    const top = Math.max(0, place - box.clientHeight * 0.3);
    // Too far to follow by eye, such as when the list opens: it is there at once.
    const far = Math.abs(top - box.scrollTop) > 3 * box.clientHeight || lessMotion();
    box.scrollTo({ top, behavior: far ? "instant" : "smooth" });
  });
  const chosenAt = selected === null ? -1 : order.findIndex((step) => step.id === selected);
  useEffect(() => reveal(chosenAt, false), [box, chosenAt]);
  useEffect(() => void (follows.current = true), [playing]);
  /** The last step that began. */
  const lastAt = order.findLastIndex((step) => phase.running.has(step.id) || phase.done.has(step.id));
  useEffect(() => {
    if (playing) reveal(lastAt, true);
  }, [playing, lastAt]);
  return (
    <ScrollArea viewportRef={setBox} className="min-h-0 flex-1 border-t">
      {/* One ear for all its buttons, so a line never draws again only because this list did. */}
      <ol
        aria-label={t("timeline.list.name")}
        style={{ padding: ROUND }}
        onClick={(event) => {
          const id = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-step]")?.dataset.step : undefined;
          const step = order.find((found) => found.id === id);
          if (step) onSelect(step);
        }}
      >
        {order.map((step, at) => (
          <Line
            key={step.id}
            at={at}
            tall={tall}
            step={step}
            kind={kinds.get(step.id)!}
            words={words}
            time={timing.times.get(step.id)!}
            state={phase.running.has(step.id) ? "running" : phase.done.has(step.id) ? "done" : undefined}
            chosen={selected === step.id}
          />
        ))}
      </ol>
    </ScrollArea>
  );
}

type LineProps = { at: number; tall: number; step: MotionStep; kind: keyof typeof KIND_ICONS; words: Props["words"]; time: { start: number; end: number }; state?: "running" | "done"; chosen: boolean };

/** One step of the list. It draws again only when it starts, ends or is chosen, and one out of sight is not even laid out. */
const Line = memo(function Line({ at, tall, step, kind, words, time: { start, end }, state, chosen }: LineProps) {
  const Icon = KIND_ICONS[kind];
  return (
    <li style={{ height: tall, contentVisibility: "auto", containIntrinsicSize: `auto ${tall}px` }} className="p-px">
      <button type="button" data-step={step.id} aria-current={state === "running" || undefined} aria-pressed={chosen} className="item tl-chosen flex h-full w-full items-center gap-2 px-2 text-left text-(length:--fs-row)">
        <span className="w-7 shrink-0 text-right text-(length:--fs-note) text-muted-foreground tabular-nums">{at + 1}</span>
        <span className="flex size-3 shrink-0 items-center justify-center">
          {state === "done" ? <Check aria-label={t("timeline.list.done")} size={12} className="text-muted-foreground" /> : state === "running" && <span aria-label={t("timeline.list.running")} className="size-1.5 rounded-full bg-live" />}
        </span>
        <Icon aria-hidden size={12} className="shrink-0 text-foreground" />
        <span className={cn("min-w-0 flex-1 truncate", state === "done" && "text-muted-foreground")}>
          {words.what(step)}
          <span className="text-muted-foreground"> · {words.start(step)}</span>
        </span>
        <span className="shrink-0 text-(length:--fs-note) text-muted-foreground tabular-nums">
          {t("common.times.to", { from: round(start), to: round(end) })}
        </span>
      </button>
    </li>
  );
});
