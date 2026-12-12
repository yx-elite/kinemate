"use client";

import type { MotionStep, Timing } from "@kinemate/schema";
import { Check } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { Phase } from "./use-player";
import { round, type wordsFor } from "./words";

/**
 * The cycle as a numbered list, for showing someone the machine: the steps that run now are lit,
 * those done are ticked. Click a step to go to its start.
 */
export function StepList({ order, timing, phase, words, selected, onSelect }: { order: readonly MotionStep[]; timing: Timing; phase: Phase; words: ReturnType<typeof wordsFor>; selected: string | null; onSelect: (step: MotionStep) => void }) {
  return (
    <ScrollArea className="min-h-0 flex-1">
      <ol aria-label="Steps" className="flex flex-col gap-px p-1.5">
        {order.map((step, at) => {
          const { start, end } = timing.times.get(step.id)!;
          const running = phase.running.has(step.id);
          return (
            <li key={step.id}>
              <button
                type="button"
                aria-current={running || undefined}
                aria-pressed={selected === step.id}
                onClick={() => onSelect(step)}
                className="item flex h-7 w-full items-center gap-2 px-2 text-left text-[13px]"
              >
                <span className="w-5 shrink-0 text-right text-muted-foreground tabular-nums">{at + 1}</span>
                <span className="flex size-3.5 shrink-0 items-center justify-center">
                  {phase.done.has(step.id) ? <Check aria-label="done" size={14} className="text-muted-foreground" /> : running && <span aria-label="running" className="size-1.5 rounded-full bg-primary" />}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {words.what(step)}
                  <span className="text-muted-foreground"> · {words.start(step)}</span>
                </span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {round(start)} to {round(end)} s
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </ScrollArea>
  );
}
