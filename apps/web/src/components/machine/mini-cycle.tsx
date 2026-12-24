"use client";

import { type MotionFile, type MotionStep, timing } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Pause, Play } from "lucide-react";
import { type RefObject, useImperativeHandle, useMemo, useRef } from "react";
import { cn } from "cn";
import { phaseAt } from "@/components/motion/timeline/layout";
import { shortWhy } from "@/components/motion/timeline/step-facts";
import { Button } from "@/components/ui/button";
import { drawn } from "@/lib/drawn";
import { seconds as secondsText } from "@/lib/module-facts";
import { lanePath, lanesOf } from "./lanes";

/** Hears where the cycle stands, in seconds. */
export type ClockHandle = (seconds: number) => void;

/** How long a step's words stay at least, in seconds: a robot's steps are shorter than it takes to read them. */
const READ = 1.2;

type Props = {
  motion: MotionFile;
  ref: RefObject<ClockHandle | null>;
  /** Says over the picture what the machine does right now and how far its cycle is. */
  words?: boolean;
  /** Leaves out how long the whole cycle is, where that stands beside it already. */
  short?: boolean;
  /** Whether the cycle runs, so there is a time to show. Until then the words say only how long it is. */
  runs?: boolean;
  /** With `onPause`, a button before the words stops the cycle and runs it again. */
  paused?: boolean;
  onPause?: (paused: boolean) => void;
  className?: string;
};

/** The place of a cycle that isn't there yet: the same picture with nothing on its rows, so what stands round it keeps its place. */
export function BlankCycle() {
  return (
    <div className="flex flex-col gap-2">
      <p className="flex h-7 items-center text-[13px] text-muted-foreground">{t("machine.noMotion")}</p>
      <div aria-hidden className="mini-cycle">
        {[0, 1, 2, 3, 4].map((lane) => (
          <svg key={lane} />
        ))}
      </div>
    </div>
  );
}

/**
 * A machine's cycle as a small picture of its timeline, in the colours of its rows, with a playhead. `ref` hears the time
 * with every picture and writes it straight into the page, so nothing else on it is drawn again.
 */
export function MiniCycle({ motion, ref, words, short, runs = true, paused, onPause, className }: Props) {
  const step = useRef<HTMLSpanElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const head = useRef<HTMLElement>(null);
  const { times, cycle } = useMemo(() => timing(motion.steps), [motion]);
  const lanes = useMemo(() => lanesOf(motion).map((lane) => ({ ...lane, path: lanePath(lane) })), [motion]);
  const said = useRef(-READ);
  const wordsOf = useMemo(() => {
    const named = new Map([...motion.belts, ...motion.groups].map(({ id, name }) => [id, name]));
    const what = (step: MotionStep) => (step.do === "move" ? step.group : step.do === "run" ? step.belt : step.thing);
    return new Map(motion.steps.map((step) => [step.id, shortWhy(step) ?? named.get(what(step)) ?? ""]));
  }, [motion]);
  useImperativeHandle(ref, () => (seconds) => {
    if (head.current) head.current.style.transform = `translateX(${((seconds / cycle) * 100).toFixed(3)}%)`;
    if (!step.current || !time.current) return;
    // The step that started last is the news. Between two steps the words of the one before stay, so the line never blinks.
    const newest = [...phaseAt(seconds, times).running].reduce<string | undefined>((best, id) => (best === undefined || times.get(id)!.start > times.get(best)!.start ? id : best), undefined);
    if (newest && step.current.textContent !== wordsOf.get(newest) && Math.abs(seconds - said.current) >= READ) {
      step.current.textContent = wordsOf.get(newest)!;
      said.current = seconds;
    }
    const now = secondsText(seconds);
    if (time.current.textContent !== now) time.current.textContent = now;
  }, [times, wordsOf, cycle]);
  const Icon = paused ? Play : Pause;
  const now = (
    <span ref={time} aria-hidden>
      {secondsText(0)}
    </span>
  );
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {words && (
        <div className="flex h-7 items-center gap-1.5 text-[13px]">
          {runs && onPause && (
            <Button variant="quiet" size="icon-sm" aria-label={t(paused ? "machine.cycle.play" : "machine.cycle.pause")} className="-ml-1.5" onClick={() => onPause(!paused)}>
              <Icon className="size-3.5 fill-current" />
            </Button>
          )}
          {runs ? (
            <>
              <span ref={step} aria-hidden className="min-w-0 flex-1 truncate font-medium" />
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {short ? now : drawn("machine.cycle.at", { now, cycle: secondsText(cycle) })}
              </span>
            </>
          ) : (
            <span className="font-medium">{t("machine.cycle.long", { cycle: secondsText(cycle) })}</span>
          )}
        </div>
      )}
      <div role="img" aria-label={t("machine.cycle.picture", { cycle: secondsText(cycle) })} className="mini-cycle">
        {lanes.map(({ id, name, hue, path }) => (
          <svg key={id} data-hue={hue} viewBox="0 0 1000 1" preserveAspectRatio="none">
            <title>{name}</title>
            <path d={path} />
          </svg>
        ))}
        {runs && <i ref={head} />}
      </div>
    </div>
  );
}
