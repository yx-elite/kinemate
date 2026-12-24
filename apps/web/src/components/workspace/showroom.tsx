"use client";

import type { BrokenModule } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { cn } from "cn";
import { type BoardModule, type BoardWorkspace, DetailsButton, useBoard } from "@/components/board/board";
import { ModuleMarks } from "@/components/board/module-tile";
import { LiveMachine } from "@/components/machine/live-machine";
import { useMachineShots } from "@/components/machine/machine-shots";
import { type ClockHandle, MiniCycle } from "@/components/machine/mini-cycle";
import { Turntable } from "@/components/machine/turntable";
import { useMachine } from "@/components/machine/use-machine";
import { StatusDot } from "@/components/status-dot";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useBox } from "@/hooks/use-box";
import { useDark } from "@/hooks/use-dark";
import { useSettled } from "@/hooks/use-settled";
import { useThumb } from "@/hooks/use-thumb";
import { useWindowKeys } from "@/hooks/use-window-keys";
import { lessMotion } from "@/lib/glide";
import { moduleHref } from "@/lib/hrefs";
import { factsLine, missingText } from "@/lib/module-facts";
import { AddModuleButton } from "./workspace-actions";

/** How long a module stays chosen before its machine is drawn live, so holding an arrow key starts none of them. */
const SETTLE_MS = 260;

/** Whether the keys someone presses now belong to something else, such as a field, a menu or a dialog. */
const busyElsewhere = (target: EventTarget | null) => target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable], [role=menu], [role=dialog], [role=radiogroup], [role=separator]") !== null;

/**
 * One machine at a time, as big as the page, running its cycle, with all the others in a strip at its foot. The left and
 * right arrow keys go through them, and Enter opens the one that shows. Modules that can't be read (`broken`) have no machine, so
 * a short note says how many there are.
 */
export function Showroom({ workspace, modules, broken, views }: { workspace: BoardWorkspace; modules: BoardModule[]; broken: BrokenModule[]; views: ReactNode }) {
  const router = useRouter();
  const { chosen, choose } = useBoard();
  const at = modules.findIndex(({ module }) => module.id === chosen?.module.id);
  const go = (by: number) => {
    const next = modules[at + by];
    if (next) choose(next);
  };
  useWindowKeys((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || busyElsewhere(event.target)) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      go(event.key === "ArrowLeft" ? -1 : 1);
    }
    // Enter on a button or a link is that one's own.
    if (event.key === "Enter" && chosen && !(event.target as HTMLElement).closest("a, button")) router.push(moduleHref(workspace.id, chosen.module.id));
  });
  const foot = useRef<HTMLDivElement>(null);
  const footBox = useBox(foot);

  if (!chosen) return null;
  return (
    <div data-turns="" className="studio-stage @container absolute inset-0 overflow-hidden max-md:relative max-md:h-[calc(100dvh-48px-var(--spacing-band))]">
      <Machine key={chosen.module.id} thing={chosen} foot={foot} covered={footBox?.height ?? 0} />
      <div className="absolute inset-x-0 top-0 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4 md:px-6 md:pt-5">
        <div className="flex h-(--control) min-w-0 items-center gap-3">
          <h1 className="truncate font-heading text-base font-semibold tracking-tight">{workspace.name}</h1>
          {broken.length > 0 && (
            <span title={broken.map((module) => t("workspace.broken.why", module)).join("\n")} className="flex shrink-0 text-xs text-bad">
              <StatusDot state="bad">{t("workspace.broken.modules", { count: broken.length })}</StatusDot>
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {views}
          <DetailsButton thing={chosen} />
          <AddModuleButton workspaceId={workspace.id} />
        </div>
      </div>
      <div ref={foot} className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col px-3 pb-3 md:px-5 md:pb-5">
        <Strip modules={modules} at={at} onChoose={(thing) => choose(thing)} go={go} />
      </div>
    </div>
  );
}

/** The machine that shows, with its name and its cycle over its foot. */
function Machine({ thing: { workspace, module }, foot, covered }: { thing: BoardModule; foot: RefObject<HTMLElement | null>; covered: number }) {
  const machine = useMachine(workspace.id, module);
  const shots = useMachineShots(workspace.id, module, { turns: false });
  const dark = useDark();
  const clock = useRef<ClockHandle>(null);
  const [paused, setPaused] = useState(false);
  const [runs, setRuns] = useState(false);
  const settled = useSettled(SETTLE_MS);
  const words = useRef<HTMLDivElement>(null);
  const wordsBox = useBox(words);
  // The machine stands over the strip, and its feet may reach between the name and the cycle.
  const bottom = covered + Math.round((wordsBox?.height ?? 0) * 0.55);
  const missing = !module.revision || (machine && !machine.shown) ? missingText(module.revision) : null;
  return (
    <>
      {foot.current && settled && machine?.shown ? (
        <LiveMachine workspaceId={workspace.id} moduleId={module.id} revision={machine.shown} look={machine.look} motion={machine.motion} shots={shots} dark={dark} paused={paused} onLive={setRuns} covered={{ bottom }} onTime={(seconds) => clock.current?.(seconds)} label={t("machine.running", { module: module.name })} className="absolute inset-0 [&>.turntable]:top-14" />
      ) : (
        shots && <Turntable shots={shots} turns={false} style={{ top: 56, bottom }} />
      )}
      {missing && <p className="absolute inset-x-0 top-[38%] text-center text-sm text-muted-foreground">{missing}</p>}
      <div ref={words} style={{ bottom: covered }} className="arrive pointer-events-none absolute inset-x-0 flex flex-wrap items-end justify-between gap-x-8 gap-y-3 px-4 pb-4 md:px-6 md:pb-5">
        <div className="min-w-0">
          <h2 title={module.name} className="truncate font-heading text-[clamp(24px,4.4cqw,46px)] leading-[1.15] font-semibold tracking-[-0.03em]">
            <Link href={moduleHref(workspace.id, module.id)} className="pointer-events-auto">
              {module.name}
            </Link>
          </h2>
          <p className="mt-1 text-sm text-muted-foreground tabular-nums">{factsLine(module)}</p>
        </div>
        {machine?.motion && <MiniCycle words motion={machine.motion} ref={clock} runs={runs} paused={paused} onPause={setPaused} className="pointer-events-auto w-72 max-w-full @max-2xl:hidden" />}
      </div>
    </>
  );
}

/** Every module of the workspace in a row, small. The raised one is the one that shows, and it stays in sight. */
function Strip({ modules, at, onChoose, go }: { modules: BoardModule[]; at: number; onChoose: (thing: BoardModule) => void; go: (by: number) => void }) {
  const { track, thumb, placed } = useThumb<HTMLDivElement>("[data-checked]", [at, modules.length]);
  useEffect(() => {
    const box = track.current;
    const item = box?.querySelector<HTMLElement>("[data-checked]");
    const view = box?.closest<HTMLElement>("[data-strip]");
    if (!item || !view) return;
    view.scrollTo({ left: item.offsetLeft - (view.clientWidth - item.offsetWidth) / 2, behavior: lessMotion() ? "instant" : "smooth" });
  }, [at, track]);
  return (
    <div className="live-note pointer-events-auto flex items-center gap-0.5 p-1.5">
      <Button variant="quiet" size="icon-sm" aria-label={t("workspace.moduleBefore")} disabled={at <= 0} onClick={() => go(-1)} className="shrink-0">
        <ChevronLeft />
      </Button>
      <ScrollArea className="min-w-0 flex-1" viewport={<div data-strip="" />} viewportClassName="strip-fade">
        <div ref={track} role="group" aria-label={t("workspace.modules")} className="relative isolate mx-auto flex w-max gap-1 px-4">
          {thumb}
          {modules.map((thing, index) => (
            <button
              key={thing.module.id}
              type="button"
              title={thing.module.name}
              data-turns=""
              data-checked={index === at ? "" : undefined}
              aria-current={index === at ? "true" : undefined}
              onClick={() => onChoose(thing)}
              className={cn("item flex w-28 flex-col items-center gap-1 px-2 pt-1.5 pb-2 text-[11px] text-muted-foreground data-checked:font-semibold data-checked:text-foreground max-md:w-20", placed && "segment-flat")}
            >
              <MiniMachine thing={thing} />
              <span className="flex w-full items-center justify-center gap-1">
                <span className="min-w-0 truncate">{thing.module.name}</span>
                <ModuleMarks thing={thing} size="size-3.5" />
              </span>
            </button>
          ))}
        </div>
      </ScrollArea>
      <Button variant="quiet" size="icon-sm" aria-label={t("workspace.moduleAfter")} disabled={at >= modules.length - 1} onClick={() => go(1)} className="shrink-0">
        <ChevronRight />
      </Button>
    </div>
  );
}

/** A machine with no studio of its own: the strip's frost is its ground. */
function MiniMachine({ thing: { workspace, module } }: { thing: BoardModule }) {
  const shots = useMachineShots(workspace.id, module);
  return <span aria-hidden className="relative block h-14 w-full max-md:h-10">{shots && <Turntable shots={shots} />}</span>;
}
