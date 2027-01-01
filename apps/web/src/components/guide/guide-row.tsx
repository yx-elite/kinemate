"use client";

import { type Guide, GUIDE_LESSONS, type GuideStep } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { SideTip } from "@/components/app-shell/sidebar";
import { CARD_TITLE } from "@/components/model/stage-card";
import { useSavedChoices } from "@/components/saved-choices";
import { NewWorkspaceDialog } from "@/components/new-workspace-dialog";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { usePhone } from "@/hooks/use-phone";
import { dialogOpen } from "@/lib/shortcuts";
import { askToStartGuide } from "./guide-dialog";
import { isReady, stepHref, stepNow, stepsOf } from "./guide-steps";

const LOOK_EVERY_MS = 300;

/** The guide at the foot of the sidebar: a small ring that fills as you go. A click opens the list of its steps and lessons. Gone once you hide it. */
export function GuideRow() {
  const { choices, choose } = useSavedChoices();
  const { guide } = choices;
  const phone = usePhone();
  const [open, setOpen] = useState(false);
  const steps = guide ? stepsOf(guide) : [];
  const done = steps.filter((step) => guide?.done.includes(step)).length;
  const ready = guide !== null && isReady(guide);
  const lessons = (guide?.done.length ?? 0) - done;
  // The last step opens the list by itself, as it says that you are ready, and so does a lesson you finished, for the next one.
  const was = useRef({ ready, lessons });
  useEffect(() => {
    const news = (ready && !was.current.ready) || lessons > was.current.lessons;
    was.current = { ready, lessons };
    if (!news) return;
    // The window it ended on goes first.
    const timer = setInterval(() => {
      if (dialogOpen()) return;
      clearInterval(timer);
      setOpen(true);
    }, LOOK_EVERY_MS);
    return () => clearInterval(timer);
  }, [ready, lessons]);
  if (!guide || guide.hidden) return null;
  const label = `${t("guide.name")} · ${t("guide.progress", { done, all: steps.length })}`;
  const hide = () => void choose({ guide: { ...guide, hidden: true } });
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <SideTip label={label}>
        <PopoverTrigger render={<button type="button" aria-label={label} className="side-row" />}>
          <span className="grid size-9 place-items-center">
            <Ring value={done / steps.length} />
          </span>
          <span className="side-words">
            <span className="min-w-0 flex-1 truncate">{t("guide.name")}</span>
            {!ready && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{t("guide.progress", { done, all: steps.length })}</span>}
          </span>
        </PopoverTrigger>
      </SideTip>
      <PopoverContent side={phone ? "bottom" : "right"} align="end" sideOffset={8} aria-label={t("guide.name")}>
        <GuideList guide={guide} ready={ready} close={() => setOpen(false)} onHide={hide} />
      </PopoverContent>
    </Popover>
  );
}

function GuideList({ guide, ready, close, onHide }: { guide: Guide; ready: boolean; close: () => void; onHide: () => void }) {
  const steps = stepsOf(guide);
  const rows = (rows: readonly GuideStep[]) => rows.map((step) => <StepRow key={step} guide={guide} step={step} onPick={close} />);
  return (
    <>
      <div className="flex items-baseline justify-between px-2 pt-2">
        <h2 className={CARD_TITLE}>{t(ready ? "guide.done.title" : "guide.name")}</h2>
        {!ready && <span className="text-xs text-muted-foreground tabular-nums">{t("guide.progress", { done: steps.filter((step) => guide.done.includes(step)).length, all: steps.length })}</span>}
      </div>
      <p className="px-2 pb-1.5 text-xs text-muted-foreground">{t(ready ? "guide.done.text" : "guide.about")}</p>
      {/* Steps you did all of have nothing left to show. */}
      {!ready && <ol>{rows(steps)}</ol>}
      <h3 id="guide-lessons" className="px-2 pt-2.5 pb-1 text-xs font-medium text-muted-foreground">
        {t("guide.lessons")}
      </h3>
      <ul aria-labelledby="guide-lessons">{rows(GUIDE_LESSONS)}</ul>
      {ready && (
        <div className="px-1 pt-2 pb-1">
          <NewWorkspaceDialog trigger={<Button className="w-full">{t("home.newWorkspace")}</Button>} />
        </div>
      )}
      <div className="mt-1 flex justify-between gap-2 px-0.5 pb-0.5">
        <Button variant="link" size="sm" className="px-1.5" onClick={onHide}>
          {t("guide.hide")}
        </Button>
        <Button
          variant="link"
          size="sm"
          className="px-1.5"
          onClick={() => {
            close();
            askToStartGuide();
          }}
        >
          {t("guide.startOver")}
        </Button>
      </div>
    </>
  );
}

/** One step or lesson of the list. A click goes where it begins, and the guide goes on with it. A step you did is only a way there; a lesson can be done again. */
function StepRow({ guide, step, onPick }: { guide: Guide; step: GuideStep; onPick: () => void }) {
  const { choose } = useSavedChoices();
  const done = guide.done.includes(step);
  const again = !done || !stepsOf(guide).includes(step);
  return (
    <li>
      <Link
        href={stepHref(guide, step)}
        aria-current={step === stepNow(guide) ? "step" : undefined}
        onClick={() => {
          onPick();
          if (again) void choose({ guide: { ...guide, now: step } });
        }}
        className={cn("item flex h-7 items-center gap-2 px-2 text-[13px]", done && "text-muted-foreground")}
      >
        <span aria-hidden className={cn("grid size-3.5 shrink-0 place-items-center rounded-full", done ? "bg-muted-foreground text-popover" : "border border-muted-foreground")}>
          {done && <Check size={9} strokeWidth={3} />}
        </span>
        {t(`guide.names.${step}`)}
      </Link>
    </li>
  );
}

/** How far the guide is: a ring that fills. */
const Ring = ({ value }: { value: number }) => (
  <svg aria-hidden viewBox="0 0 17 17" className="size-[17px] -rotate-90">
    <circle cx="8.5" cy="8.5" r="7" fill="none" strokeWidth="1.8" className="stroke-foreground/20" />
    <circle cx="8.5" cy="8.5" r="7" fill="none" strokeWidth="1.8" stroke="currentColor" strokeLinecap="round" pathLength={1} strokeDasharray={`${value} 2`} opacity={value > 0 ? 1 : 0} />
  </svg>
);
