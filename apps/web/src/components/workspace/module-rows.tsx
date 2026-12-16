"use client";

import { type BrokenModule, type CardBuilder, CardBuilders, type ModuleSummary } from "@kinemate/schema";
import { ChevronRight, List } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { ASK_EVERY } from "@/components/builder-state";
import { BuilderFaces, OpenHint } from "@/components/home/workspace-grid";
import { LayoutGridIcon } from "@/components/icons/layout-grid";
import { Segmented } from "@/components/segmented";
import { Skel } from "@/components/skel";
import { StatusDot } from "@/components/status-dot";
import { still } from "@/components/still-icon";
import { Tag } from "@/components/tag";
import { useCardHover } from "@/hooks/use-card-hover";
import { useKept } from "@/hooks/use-kept";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { api } from "@/lib/api";
import { moduleHref } from "@/lib/hrefs";
import { whenText } from "@/lib/when";
import { dotsOnHover } from "@/components/action-menu";
import { ModuleMenu } from "./module-menu";
import { useModuleShots } from "./module-shots";
import { AddModuleButton } from "./workspace-actions";

type Workspace = { id: string; path: string };
type Props = { workspace: Workspace; modules: ModuleSummary[]; broken: BrokenModule[] };

const VIEWS = [
  { value: "grid", label: "Grid", icon: LayoutGridIcon },
  { value: "list", label: "List", icon: still(List) },
] as const;
type View = (typeof VIEWS)[number]["value"];

/**
 * The modules of a workspace, as cards or as a list. How you left it is kept in this browser, as it
 * only changes how the page is laid out. A module whose module.json can't be read is shown too.
 */
export function ModuleRows({ workspace, modules, broken }: Props) {
  const [kept, keep] = useKept("km-module-view");
  const view: View = kept === "list" ? "list" : "grid";
  return (
    <section aria-labelledby="modules-title" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <h2 id="modules-title" className="flex items-center gap-2 text-sm font-semibold">
          Modules <span className="font-mono text-xs font-normal text-muted-foreground">{modules.length + broken.length}</span>
        </h2>
        <Segmented label="Show modules as" value={view} onChange={keep} choices={VIEWS} />
      </div>
      {view === "grid" ? <ModuleGrid workspace={workspace} modules={modules} broken={broken} /> : <ModuleList workspace={workspace} modules={modules} broken={broken} />}
    </section>
  );
}

/** The module's STEP file, such as "STEP rev02". */
const stepText = (module: ModuleSummary) => (module.latestRevision ? `STEP ${module.latestRevision}` : "No STEP yet");

/** The name screen readers hear for a module's link. */
const linkName = (module: ModuleSummary) => `${module.name}, ${stepText(module)}`;

/** When the module last changed. The server's clock and language may differ from the browser's, so the browser's words win. */
function Updated({ module, className }: { module: ModuleSummary; className?: string }) {
  return (
    <span suppressHydrationWarning className={className}>
      Updated {whenText(module.updatedAt)}
    </span>
  );
}

function Problem() {
  return (
    <StatusDot state="bad" className="text-bad">
      Can&apos;t read module.json
    </StatusDot>
  );
}

/** Three cards in a row on a wide page, as on Home. */
const cardGrid = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-stack";

function ModuleGrid({ workspace, modules, broken }: Props) {
  const { shotOf, maker } = useModuleShots(workspace.id, modules);
  const [builders, setBuilders] = useState<CardBuilder[]>([]);
  // Who builds what, the same answer the Home cards read. A failed read keeps the faces shown.
  useReadWhileShown(() => api.get("workspaces", CardBuilders).then((all) => setBuilders(all[workspace.id] ?? []), () => undefined), ASK_EVERY);
  return (
    <>
      <ul className={cardGrid}>
        {modules.map((module) => (
          <li key={module.id} className="flex">
            <ModuleCard workspace={workspace} module={module} shot={shotOf(module)} builders={builders.filter((builder) => builder.moduleId === module.id)} />
          </li>
        ))}
        {broken.map((module) => (
          <li key={module.folder} className="flex">
            <article className="tray flex w-full flex-col">
              <div className="sheet flex flex-1 flex-col overflow-hidden">
                <Picture shot={null} />
                <div className="flex flex-1 flex-col px-3.5 pt-3">
                  <h3 className="truncate text-[15px] leading-snug font-semibold">{module.folder}</h3>
                  <p className="mt-1.5 mb-3.5 line-clamp-1 text-xs text-muted-foreground" title={module.problem}>
                    {module.problem}
                  </p>
                  <div className="mt-auto flex h-11 items-center border-t text-[13px]">
                    <Problem />
                  </div>
                </div>
              </div>
            </article>
          </li>
        ))}
      </ul>
      {maker}
    </>
  );
}

/** A module's card, made like a workspace card on Home, with a still of its machine on top. */
function ModuleCard({ workspace, module, shot, builders }: { workspace: Workspace; module: ModuleSummary; shot: string | null | undefined; builders: CardBuilder[] }) {
  return (
    <ModuleMenu workspace={workspace} module={module} className="relative z-[2] -my-1.5 -mr-1.5 shrink-0">
      {(dots, menuOpen) => <ModuleCardBody workspace={workspace} module={module} shot={shot} builders={builders} dots={dots} menuOpen={menuOpen} />}
    </ModuleMenu>
  );
}

function ModuleCardBody({ workspace, module, shot, builders, dots, menuOpen }: { workspace: Workspace; module: ModuleSummary; shot: string | null | undefined; builders: CardBuilder[]; dots: ReactNode; menuOpen: boolean }) {
  const { hovered, arrowRef, props } = useCardHover(menuOpen);
  return (
    <motion.article {...props}>
      <Link href={moduleHref(workspace.id, module.id)} aria-label={linkName(module)} className="absolute inset-0 z-[1] outline-none" />
      <div className="sheet flex flex-1 flex-col overflow-hidden">
        <Picture shot={shot} />
        <div className="relative flex flex-1 flex-col px-3.5 pt-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="truncate text-[15px] leading-snug font-semibold">{module.name}</h3>
            {dots}
          </div>
          <Updated module={module} className="mt-1.5 mb-3.5 text-xs text-muted-foreground" />
          <div className="mt-auto flex h-11 items-center justify-between gap-2 border-t text-[13px]">
            <Tag className="h-5 shrink-0 px-2 font-sans text-[11.5px] font-medium">{stepText(module)}</Tag>
            <span className="flex shrink-0 items-center">
              <BuilderFaces workspaceId={workspace.id} builders={builders} cardHovered={false} />
              <OpenHint shown={hovered} arrowRef={arrowRef} />
            </span>
          </div>
        </div>
      </div>
    </motion.article>
  );
}

/**
 * A still of the module's machine on the stage's grey. A grey shape stands in while it is taken,
 * and the stage stays empty for a module with no machine yet.
 */
function Picture({ shot }: { shot: string | null | undefined }) {
  return (
    <div aria-hidden className="stage-floor relative aspect-[16/9] overflow-hidden border-b">
      {shot === undefined && <Skel at={0} className="absolute inset-0 size-full" />}
      {shot && <motion.img src={shot} alt="" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }} className="size-full object-cover" />}
    </div>
  );
}

/** The list: one row each, with the module's folder under its name, its STEP file, when it changed, and an arrow. */
function ModuleList({ workspace, modules, broken }: Props) {
  const cells = "grid grid-cols-[minmax(0,1fr)_8rem_9rem_28px_16px] items-center gap-4 px-4 max-sm:grid-cols-[minmax(0,1fr)_28px_16px]";
  return (
    <div className="tray">
      <ul className="sheet divide-y divide-border/50 overflow-hidden">
        {modules.map((module) => (
          <ModuleMenu key={module.id} workspace={workspace} module={module} className={`relative z-[2] ${dotsOnHover}`}>
            {(dots) => (
              <li className={`group relative ${cells} py-3 transition-colors hover:bg-muted`}>
                <Link href={moduleHref(workspace.id, module.id)} aria-label={linkName(module)} className="absolute inset-0 z-[1] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring" />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{module.name}</span>
                  <span className="truncate font-mono text-xs text-muted-foreground">modules/{module.id}</span>
                </span>
                <StatusDot state={module.latestRevision ? "ok" : "empty"} className="text-[13px] text-muted-foreground max-sm:hidden">
                  {stepText(module)}
                </StatusDot>
                <Updated module={module} className="truncate text-right text-[13px] whitespace-nowrap text-muted-foreground max-sm:hidden" />
                {dots}
                <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
              </li>
            )}
          </ModuleMenu>
        ))}
        {broken.map((module) => (
          <li key={module.folder} className={`${cells} py-3`}>
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-medium">{module.folder}</span>
              <span className="text-xs break-words text-muted-foreground">{module.problem}</span>
            </span>
            <span className="text-[13px] max-sm:hidden">
              <Problem />
            </span>
            <span className="max-sm:hidden" />
            <span />
            <span />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function NoModules({ workspaceId }: { workspaceId: string }) {
  return (
    <section className="slot flex flex-col items-center gap-4 px-card py-14 text-center">
      <div className="flex flex-col gap-1.5">
        <h2 className="font-heading text-lg font-semibold tracking-tight">No modules yet</h2>
        <p className="max-w-[46ch] text-sm text-muted-foreground">
          A module is one section of the machine, such as Infeed or Gripper. Add one, then import its STEP file on its page.
        </p>
      </div>
      <AddModuleButton workspaceId={workspaceId} />
    </section>
  );
}
