"use client";

import { pinOf, type ModuleCard } from "@kinemate/schema";
import { ChevronRight, Copy, Pin, X } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { ActionButton, ActionLink } from "@/components/action-button";
import { BoxIcon } from "@/components/icons/box";
import { SparklesIcon } from "@/components/icons/sparkles";
import { LiveMachine } from "@/components/machine/live-machine";
import { useMachineShots } from "@/components/machine/machine-shots";
import { type ClockHandle, MiniCycle } from "@/components/machine/mini-cycle";
import { Turntable } from "@/components/machine/turntable";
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
import { modelHref, moduleHref, motionHref, versionsHref } from "@/lib/hrefs";
import { count, countOf, moduleFolder, moversOf, seconds, sizeText } from "@/lib/module-facts";
import { whenText } from "@/lib/when";
import type { BoardWorkspace } from "./board";

/** How long a module stays chosen before its machine is drawn live, so going through a list with the arrow keys starts none of them. */
const SETTLE_MS = 220;
/** How many versions and STEP files it lists. The rest are on the module's own pages. */
const NEWEST = 4;

/**
 * Everything about one module beside the list it is in: its machine running its cycle, the ways into it, its numbers, its
 * cycle as a small timeline, where its folder is, and its newest versions and STEP files. `bare` leaves out the machine
 * and its cycle, where they show big already.
 */
export function ModuleDetails({ workspace, module, bare = false, onClose }: { workspace: BoardWorkspace; module: ModuleCard; bare?: boolean; onClose: () => void }) {
  const machine = useMachine(workspace.id, module);
  const clock = useRef<ClockHandle>(null);
  const ready = module.revision !== null && machine?.shown !== null && machine !== null;
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-band shrink-0 items-center gap-2 pr-2.5 pl-4">
        <h2 title={module.name} className="min-w-0 flex-1 truncate font-heading text-[15px] font-semibold tracking-tight">
          {module.name}
        </h2>
        <span className="flex items-center gap-0.5">
          <PinButton pin={pinOf(workspace.id, module.id)} name={module.name} />
          <ModuleMenu workspace={workspace} module={module} />
          <Tooltip>
            <TooltipTrigger render={<Button variant="quiet" size="icon-sm" aria-label="Hide details" onClick={onClose} />}>
              <X />
            </TooltipTrigger>
            <TooltipContent>Hide details</TooltipContent>
          </Tooltip>
        </span>
      </div>
      <ScrollArea fade className="flex-1" viewportClassName="px-4 pb-6">
        {!bare && <Live workspace={workspace} module={module} machine={machine} onTime={(at) => clock.current?.(at)} />}
        <div className="arrive flex flex-col">
          <div className={cn("grid grid-cols-2 gap-2", !bare && "mt-3.5")}>
            {ready ? (
              <ActionLink icon={BoxIcon} href={modelHref(workspace.id, module.id)}>
                Open in 3D
              </ActionLink>
            ) : (
              <ActionLink icon={BoxIcon} href={moduleHref(workspace.id, module.id)}>
                Open module
              </ActionLink>
            )}
            {module.cycle === null ? (
              // A button that can't be pressed says nothing to the pointer, so the box round it says why.
              <span title="No motion yet" className="flex *:flex-1">
                <ActionButton icon={SparklesIcon} variant="raised" disabled>
                  Motion
                </ActionButton>
              </span>
            ) : (
              <ActionLink icon={SparklesIcon} variant="raised" href={motionHref(workspace.id, module.id)}>
                Motion
              </ActionLink>
            )}
          </div>
          <Facts module={module} machine={machine} />
          {!bare && machine?.motion && (
            <Part title="Cycle" detail={`${seconds(module.cycle ?? 0)} · ${countOf(machine.motion.steps.length, "step")}`}>
              <MiniCycle motion={machine.motion} ref={clock} />
            </Part>
          )}
          <Part title="Location">
            <Location workspace={workspace} moduleId={module.id} />
          </Part>
          {machine && machine.versions.versions.length > 0 && (
            <Part title="Versions" detail={<AllLink href={versionsHref(workspace.id, module.id)} all={machine.versions.versions.length} />}>
              <ul aria-label="Newest versions">
                {machine.versions.versions.slice(0, bare ? 6 : NEWEST).map(({ id, note, savedAt }) => (
                  <Line key={id} id={id} title={note ?? "No note"} faint={!note} at={savedAt} tag={id === machine.versions.live && <CurrentTag />} />
                ))}
              </ul>
            </Part>
          )}
          {machine && machine.revisions.length > 0 && (
            <Part title="STEP files" detail={<AllLink href={moduleHref(workspace.id, module.id)} all={machine.revisions.length} />}>
              <ul aria-label="Newest STEP files">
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
function Live({ workspace, module, machine, onTime }: { workspace: BoardWorkspace; module: ModuleCard; machine: MachineNow | null | undefined; onTime: (seconds: number) => void }) {
  const shots = useMachineShots(workspace.id, module);
  const dark = useDark();
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, []);
  const words = module.revision ? (machine && !machine.shown ? `${module.revision} isn't processed yet` : null) : "No STEP file yet";
  return (
    <Link href={moduleHref(workspace.id, module.id)} aria-label={`Open ${module.name}`} data-turns="" data-empty={words ? "" : undefined} className="studio focus-ring aspect-[16/9.6] [--studio-corner:12px]">
      {words && <span className="absolute inset-0 grid place-items-center text-[13px] text-muted-foreground">{words}</span>}
      {!words && shots && !(settled && machine?.shown) && <Turntable shots={shots} />}
      {settled && machine?.shown && <LiveMachine workspaceId={workspace.id} moduleId={module.id} revision={machine.shown} look={machine.look} motion={machine.motion} shots={shots} dark={dark} onTime={onTime} className="absolute inset-0" />}
    </Link>
  );
}

/** The numbers of the machine, one to a line. Grey shapes keep their place until they are read. */
function Facts({ module, machine }: { module: ModuleCard; machine: MachineNow | null | undefined }) {
  const parts = machine?.shown?.parts;
  const unknown = machine === undefined ? undefined : "–";
  const facts = [
    { name: "Parts", value: module.parts === null ? "–" : count(module.parts) },
    { name: "Size", value: parts?.size ? sizeText(parts.size) : unknown },
    ...(module.cycle === null ? [] : [{ name: "Moving groups", value: machine?.motion ? count(moversOf(machine.motion)) : unknown }]),
  ];
  return (
    <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px]">
      {facts.map(({ name, value }) => (
        <div key={name} className="contents">
          <dt className="text-muted-foreground">{name}</dt>
          <dd title={value} className="truncate text-right font-medium tabular-nums">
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
      All {all}
      <ChevronRight aria-hidden className="size-3.5" />
    </Link>
  );
}

/** One version or STEP file: its number, what it is, and when it was made. */
function Line({ id, title, faint, at, tag }: { id: string; title: string; faint?: boolean; at: string; tag?: ReactNode }) {
  return (
    <li className="flex h-7.5 items-center gap-2.5 text-[13px]">
      <span className="w-9 shrink-0 text-muted-foreground tabular-nums">{id}</span>
      <span title={title} className={cn("min-w-0 truncate", faint && "text-muted-foreground")}>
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
      <code title={path} className="flex min-w-0 flex-1 font-mono text-[11.5px]">
        <span className="min-w-6 truncate text-muted-foreground">{start}</span>
        <span className="max-w-[78%] shrink-0 truncate">{end}</span>
      </code>
      <Button variant="quiet" size="icon-sm" aria-label="Copy folder path" onClick={() => copyPath(path)}>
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
      <TooltipTrigger render={<Button variant="quiet" size="icon-sm" aria-label={`${pinned ? "Unpin" : "Pin"} ${name}`} onClick={() => toggle(pin)} className={cn(pinned && "text-foreground [&_svg]:fill-current")} />}>
        <Pin />
      </TooltipTrigger>
      <TooltipContent>{pinned ? "Unpin" : "Pin to the top"}</TooltipContent>
    </Tooltip>
  );
}
