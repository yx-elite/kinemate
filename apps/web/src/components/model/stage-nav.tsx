"use client";

import type { ModuleSummary, OpenedWorkspace } from "@kinemate/schema";
import { cn } from "cn";
import Link from "next/link";
import type { ReactElement, ReactNode } from "react";
import { useFold } from "@/components/app-shell/app-shell";
import { MODULE_PAGES, type ModulePage } from "@/components/app-shell/nav";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { PanelLeftOpenIcon } from "@/components/icons/panel-left-open";
import { MODULE_HREFS } from "@/components/panels/module-panel";
import { Tag } from "@/components/tag";
import { Button, buttonVariants } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { GLIDE } from "@/lib/glide";
import { workspaceHref } from "@/lib/hrefs";

type StageModule = Pick<ModuleSummary, "id" | "name" | "latestRevision">;

/**
 * The bar along the top of a 3D stage, in three parts. Left, in one solid bar so it reads over any
 * model: the button that opens the side panel, back to the workspace, and the module's name and
 * newest revision. Middle: the module's pages.
 * Right: `children`, such as who builds. The left and the middle fade out while the side panel is
 * open, because the panel holds the same. Only its controls take clicks, so you can still turn the
 * model between them.
 */
export function StageNav({ workspace, module, current, children }: { workspace: Pick<OpenedWorkspace, "id" | "name">; module: StageModule; current: ModulePage; children: ReactNode }) {
  const { folded, toggle } = useFold();
  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 *:pointer-events-auto max-md:grid-cols-1">
      <WithPanelShut shown={folded} className="menu flex max-w-full min-w-0 items-center gap-0.5 justify-self-start p-1">
        <BarIcon label="Show side panel" render={<Button variant="quiet" size="icon-sm" onClick={toggle} />}>
          <PanelLeftOpenIcon size={16} />
        </BarIcon>
        <BarIcon label={`Back to ${workspace.name}`} render={<Link href={workspaceHref(workspace.id)} className={buttonVariants({ variant: "quiet", size: "icon-sm" })} />}>
          <ArrowLeftIcon size={16} />
        </BarIcon>
        <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />
        <p title={module.name} className="truncate pl-1 font-heading text-[15px] leading-7 font-semibold tracking-tight last:pr-2">
          {module.name}
        </p>
        {module.latestRevision && <Tag className="mr-1 ml-1.5 shrink-0">{module.latestRevision}</Tag>}
      </WithPanelShut>
      <WithPanelShut shown={folded}>
        <nav aria-label="Module pages" className="menu flex items-center gap-0.5 p-1">
          {MODULE_PAGES.map(({ page, label, icon: Icon }) => (
            <Link
              key={page}
              href={MODULE_HREFS[page](workspace.id, module.id)}
              aria-current={page === current ? "page" : undefined}
              className="item flex h-7 items-center gap-2 px-2.5 text-[13px] transition-[background-color,box-shadow] aria-[current=page]:font-medium"
            >
              <Icon size={14} />
              {label}
            </Link>
          ))}
        </nav>
      </WithPanelShut>
      <div className="justify-self-end">{children}</div>
    </div>
  );
}

/** A part of the bar that shows only while the side panel is shut. It fades and steps aside as the panel opens, and is gone for the keyboard and screen readers too. */
function WithPanelShut({ shown, className, children }: { shown: boolean; className?: string; children: ReactNode }) {
  return (
    <div inert={!shown} aria-hidden={!shown} className={cn("transition-[opacity,transform,visibility] max-md:hidden", GLIDE, !shown && "invisible -translate-x-3 opacity-0", className)}>
      {children}
    </div>
  );
}

/** A quiet icon button in the bar, named by its tooltip. */
function BarIcon({ label, render, children }: { label: string; render: ReactElement; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger aria-label={label} render={render}>
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}
