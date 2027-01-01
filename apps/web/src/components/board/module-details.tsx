"use client";

import { pinOf, type ModuleCard, type MotionFile } from "@kinemate/schema";
import { t, numberText } from "@kinemate/words";
import { ChevronRight, Copy, Pin, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { type ReactNode, useRef } from "react";
import { cn } from "cn";
import { ActionButton, ActionLink } from "@/components/action-button";
import { BoxIcon } from "@/components/icons/box";
import { RouteIcon } from "@/components/icons/route";
import { useMachineShot } from "@/components/machine/machine-shots";
import { MachineStill } from "@/components/machine/machine-still";
import { CycleList, useShownCycle } from "@/components/machine/cycle-list";
import { BlankCycle, type ClockHandle, MiniCycle } from "@/components/machine/mini-cycle";
import { type MachineNow, useMachine } from "@/components/machine/use-machine";
import { Skel } from "@/components/skel";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CurrentTag } from "@/components/workspace/record-row";
import { ModuleMenu } from "@/components/workspace/module-menu";
import { copyPath } from "@/components/workspace-menu";
import { useDark } from "@/hooks/use-dark";
import { usePins } from "@/hooks/use-pins";
import { useSettled } from "@/hooks/use-settled";
import { modelHref, moduleHref, motionHref, versionsHref } from "@/lib/hrefs";
import { missingText, moduleFolder, moversOf, noMotionText, seconds, sizeText } from "@/lib/module-facts";
import { whenText } from "@/lib/when";
import type { BoardWorkspace } from "./board";

/** The live 3D view loads on demand so opening a workspace board stays free of three.js. */
const LiveMachine = dynamic(() => import("@/components/machine/live-machine").then((found) => found.LiveMachine), { ssr: false });

/** How long a module stays chosen before its machine is drawn live, so going through a list with the arrow keys starts none of them. */
const SETTLE_MS = 220;
/** How many versions and STEP files it lists. The rest are on the module's own pages. */
const NEWEST = 4;

/**
 * Everything about one module beside the list it is in: its machine running its cycle, the ways into it, its numbers, its
 * cycle as a small timeline, where its folder is, and its newest versions and STEP files.
 */
export function ModuleDetails({ workspace, module, onClose }: { workspace: BoardWorkspace; module: ModuleCard; onClose: () => void }) {
  const machine = useMachine(workspace.id, module);
  const { shown, linked, ...cycles } = useShownCycle(machine?.motion ?? null);
  const several = cycles.cycles.length > 1;
  const clock = useRef<ClockHandle>(null);
  const ready = module.revision !== null && machine?.shown !== null && machine !== null;
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-band shrink-0 items-center gap-2 pr-2.5 pl-4">
        <h2 data-says={module.name} className="min-w-0 flex-1 truncate font-heading text-[15px] font-semibold tracking-tight">
          {module.name}
        </h2>
        <span className="flex items-center gap-0.5">
          <PinButton pin={pinOf(workspace.id, module.id)} name={module.name} />
          <ModuleMenu workspace={workspace} module={module} />
          <Tooltip>
            <TooltipTrigger render={<Button variant="quiet" size="icon-sm" aria-label={t("workspace.details.hide")} onClick={onClose} />}>
              <X />
            </TooltipTrigger>
            <TooltipContent>{t("workspace.details.hide")}</TooltipContent>
          </Tooltip>
        </span>
      </div>
      <ScrollArea fade className="flex-1" viewportClassName="px-4 pb-6">
        <Live workspace={workspace} module={module} machine={machine} motion={shown} onTime={(at) => clock.current?.(at)} />
        <div className="arrive flex flex-col">
          <div className={"mt-3.5 grid grid-cols-2 gap-2"}>
            {ready ? (
              <ActionLink icon={BoxIcon} href={modelHref(workspace.id, module.id)}>
                {t("workspace.openIn3d")}
              </ActionLink>
            ) : (
              <ActionLink icon={BoxIcon} href={moduleHref(workspace.id, module.id)}>
                {t("workspace.details.openModule")}
              </ActionLink>
            )}
            {module.cycle === null ? (
              // A button that can't be pressed says nothing to the pointer, so the box round it says why.
              <span data-says={noMotionText(module)} className="flex *:flex-1">
                <ActionButton icon={RouteIcon} variant="raised" disabled>
                  {t("pages.motion")}
                </ActionButton>
              </span>
            ) : (
              <ActionLink icon={RouteIcon} variant="raised" href={motionHref(workspace.id, module.id, linked)}>
                {t("pages.motion")}
              </ActionLink>
            )}
          </div>
          <Facts module={module} machine={machine} />
          {machine?.motion && (
            <Part title={t(several ? "timeline.cycles.name" : "workspace.details.cycle")} detail={shown && [...(several ? [] : [seconds(module.cycle ?? 0)]), t("counts.steps", { count: shown.steps.length })].join(" · ")}>
              <CycleList {...cycles} className="-mx-2 mb-1" />
              {shown ? <MiniCycle motion={shown} ref={clock} /> : <BlankCycle />}
            </Part>
          )}
          <Part title={t("workspace.details.location")}>
            <Location workspace={workspace} moduleId={module.id} />
          </Part>
          {machine && machine.versions.versions.length > 0 && (
            <Part title={t("workspace.details.versions")} detail={<AllLink href={versionsHref(workspace.id, module.id)} all={machine.versions.versions.length} />}>
              <ul aria-label={t("workspace.details.newestVersions")}>
                {machine.versions.versions.slice(0, NEWEST).map(({ id, note, savedAt }) => (
                  <Line key={id} id={id} title={note ?? t("versions.noNote")} faint={!note} at={savedAt} tag={id === machine.versions.live && <CurrentTag />} />
                ))}
              </ul>
            </Part>
          )}
          {machine && machine.revisions.length > 0 && (
            <Part title={t("workspace.details.stepFiles")} detail={<AllLink href={moduleHref(workspace.id, module.id)} all={machine.revisions.length} />}>
              <ul aria-label={t("workspace.details.newestStepFiles")}>
                {machine.revisions.slice(0, NEWEST).map(({ id, fileName, importedAt }) => (
                  <Line key={id} id={id} title={fileName} at={importedAt} />
                ))}
              </ul>
            </Part>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

/** The machine in its studio, running its cycle. Its picture stands there until the live one is drawn. */
function Live({ workspace, module, machine, motion, onTime }: { workspace: BoardWorkspace; module: ModuleCard; machine: MachineNow | null | undefined; motion: MotionFile | null; onTime: (seconds: number) => void }) {
  const shot = useMachineShot(workspace.id, module);
  const dark = useDark();
  const settled = useSettled(SETTLE_MS);
  const words = !module.revision || (machine && !machine.shown) ? missingText(module.revision) : null;
  return (
    <Link href={moduleHref(workspace.id, module.id)} aria-label={t("workspace.details.open", { module: module.name })} data-empty={words ? "" : undefined} className="studio focus-ring aspect-[16/9.6] [--studio-corner:12px]">
      {words && <span className="absolute inset-0 grid place-items-center text-[13px] text-muted-foreground">{words}</span>}
      {!words && shot && !(settled && machine?.shown) && <MachineStill shot={shot} />}
      {settled && machine?.shown && <LiveMachine workspaceId={workspace.id} moduleId={module.id} revision={machine.shown} look={machine.look} motion={motion} shot={shot} dark={dark} onTime={onTime} className="absolute inset-0" />}
    </Link>
  );
}

/** The numbers of the machine, one to a line. Grey shapes keep their place until they are read. */
function Facts({ module, machine }: { module: ModuleCard; machine: MachineNow | null | undefined }) {
  const parts = machine?.shown?.parts;
  const unknown = machine === undefined ? undefined : "–";
  const facts = [
    { name: t("machine.facts.parts"), value: module.parts === null ? "–" : numberText(module.parts) },
    { name: t("machine.facts.size"), value: parts?.size ? sizeText(parts.size) : unknown },
    ...(module.cycle === null ? [] : [{ name: t("machine.facts.movingGroups"), value: machine?.motion ? numberText(moversOf(machine.motion)) : unknown }]),
  ];
  return (
    <dl className="mt-4 flex flex-col gap-2 text-[13px]">
      {facts.map(({ name, value }) => (
        <div key={name} className="flex gap-4">
          <dt className="shrink-0 text-muted-foreground">{name}</dt>
          <dd data-says={value} className="min-w-0 flex-1 truncate text-right font-medium tabular-nums">
            {value ?? <Skel at={0} className="ml-auto inline-block h-3 w-16" />}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Part({ title, detail, children }: { title: string; detail?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-5 flex flex-col gap-1.5">
      <div className="flex min-h-5 items-center justify-between gap-3">
        <h3 className="text-xs font-semibold">{title}</h3>
        {detail && <span className="text-xs text-muted-foreground tabular-nums">{detail}</span>}
      </div>
      {children}
    </section>
  );
}

function AllLink({ href, all }: { href: string; all: number }) {
  return (
    <Link href={href} className="link flex items-center gap-0.5 transition-colors hover:text-foreground">
      {t("workspace.details.all", { all })}
      <ChevronRight aria-hidden className="size-3.5" />
    </Link>
  );
}

/** One version or STEP file: its number, what it is, and when it was made. */
function Line({ id, title, faint, at, tag }: { id: string; title: string; faint?: boolean; at: string; tag?: ReactNode }) {
  return (
    <li className="flex h-7.5 items-center gap-2.5 text-[13px]">
      <span className="w-9 shrink-0 text-muted-foreground tabular-nums">{id}</span>
      <span data-says={title} className={cn("min-w-0 truncate", faint && "text-muted-foreground")}>
        {title}
      </span>
      {tag}
      <span className="ml-auto shrink-0 pl-2 text-xs text-muted-foreground tabular-nums">{whenText(at)}</span>
    </li>
  );
}

/** Where the module's folder is, cut in the middle so its own name always shows, with a button that copies the whole path. */
function Location({ workspace, moduleId }: { workspace: BoardWorkspace; moduleId: string }) {
  const { path, start, end } = moduleFolder(workspace, moduleId);
  return (
    <div className="track flex h-8 items-center gap-1 pr-0.5 pl-2.5">
      <code data-says={path} className="flex min-w-0 flex-1 font-mono text-[11.5px]">
        <span className="min-w-6 truncate text-muted-foreground">{start}</span>
        <span className="max-w-[78%] shrink-0 truncate">{end}</span>
      </code>
      <Button variant="quiet" size="icon-sm" aria-label={t("workspace.copyPath")} onClick={() => copyPath(path)}>
        <Copy className="size-3.5" />
      </Button>
    </div>
  );
}

/** Pins a workspace or a module to the top of its list, and takes it off again. The pin is filled while it is there. */
function PinButton({ pin, name }: { pin: string; name: string }) {
  const { isPinned, toggle } = usePins();
  const pinned = isPinned(pin);
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="quiet" size="icon-sm" aria-label={t(pinned ? "workspace.details.unpinOne" : "workspace.details.pinOne", { module: name })} onClick={() => toggle(pin)} className={cn(pinned && "text-foreground [&_svg]:fill-current")} />}>
        <Pin />
      </TooltipTrigger>
      <TooltipContent>{t(pinned ? "workspace.details.unpin" : "workspace.details.pin")}</TooltipContent>
    </Tooltip>
  );
}
