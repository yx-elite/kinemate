"use client";

import type { ModuleSummary, OpenedWorkspace } from "@kinemate/schema";
import { cn } from "cn";
import Link from "next/link";
import type { FocusEvent, MouseEvent, ReactNode } from "react";
import { useIconHover } from "@/components/animated-icon";
import type { AnimatedIcon } from "@/components/still-icon";
import { useFold } from "@/components/app-shell/app-shell";
import { MODULE_PAGES, type ModulePage } from "@/components/app-shell/nav";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { PanelLeftOpenIcon } from "@/components/icons/panel-left-open";
import { MODULE_HREFS } from "@/components/panels/module-panel";
import { Tag } from "@/components/tag";
import { Button, buttonVariants } from "@/components/ui/button";
import { useThumb } from "@/hooks/use-thumb";
import { GLIDE } from "@/lib/glide";
import { workspaceHref } from "@/lib/hrefs";
import { Tool } from "./stage-tools";

/**
 * The bar along the top of a 3D stage, in three parts. Left, in one solid bar so it reads over any
 * model: the button that opens the side panel, back to the workspace, the module's name and the
 * `revision` on the stage. Middle: the module's pages.
 * Right: `children`, such as who builds. The left and the middle fade out while the side panel is
 * open, because the panel holds the same. Only its controls take clicks, so you can still turn the
 * model between them.
 */
export function StageNav({
  workspace,
  module,
  revision,
  current,
  edit,
  children,
}: {
  workspace: Pick<OpenedWorkspace, "id" | "name">;
  module: Pick<ModuleSummary, "id" | "name">;
  revision: string | null;
  current: ModulePage;
  /** What changes the module, such as undo and redo, after its name. */
  edit?: ReactNode;
  children: ReactNode;
}) {
  const { folded, toggle, width: panelWidth } = useFold();
  const { ref: panelIcon, hover: panelHover } = useIconHover();
  const { ref: backIcon, hover: backHover } = useIconHover();
  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 *:pointer-events-auto max-md:grid-cols-1">
      <WithPanelShut shown={folded} className="menu flex max-w-full min-w-0 items-center gap-0.5 justify-self-start p-1">
        <Tool label="Show side panel" side="bottom" render={<Button variant="quiet" size="icon-sm" onClick={toggle} {...panelHover} />}>
          <PanelLeftOpenIcon ref={panelIcon} size={16} />
        </Tool>
        <Tool label={`Back to ${workspace.name}`} side="bottom" render={<Link href={workspaceHref(workspace.id)} className={buttonVariants({ variant: "quiet", size: "icon-sm" })} {...backHover} />}>
          <ArrowLeftIcon ref={backIcon} size={16} />
        </Tool>
        <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />
        <p title={module.name} className="truncate pl-1 font-heading text-[15px] leading-7 font-semibold tracking-tight last:pr-2">
          {module.name}
        </p>
        {revision && <Tag className="mr-1 ml-1.5 shrink-0">{revision}</Tag>}
        {edit && (
          <>
            <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />
            {edit}
          </>
        )}
      </WithPanelShut>
      <WithPanelShut shown={folded}>
        <PageLinks workspaceId={workspace.id} moduleId={module.id} current={current} />
      </WithPanelShut>
      <div className="justify-self-end">{children}</div>
      {/* While the side panel is open the name's bar steps aside, so undo and redo keep a small bar of their own beside the panel. */}
      {edit && (
        <div
          inert={folded}
          aria-hidden={folded}
          style={{ transform: `translateX(${panelWidth}px)` }}
          className={cn("menu absolute top-0 left-0 flex items-center gap-0.5 p-1 transition-[opacity,transform,visibility] max-md:hidden", GLIDE, folded && "invisible opacity-0")}
        >
          {edit}
        </div>
      )}
    </div>
  );
}

/** The module's pages, with the raised look sliding to the one you open, as in every set of choices. */
function PageLinks({ workspaceId, moduleId, current }: { workspaceId: string; moduleId: string; current: ModulePage }) {
  const { track, thumb, placed } = useThumb<HTMLElement>('[aria-current="page"]', [current]);
  return (
    <nav ref={track} aria-label="Module pages" className="menu relative isolate flex items-center gap-0.5 p-1">
      {thumb}
      {MODULE_PAGES.map(({ page, label, icon }) => (
        <PageLink key={page} href={MODULE_HREFS[page](workspaceId, moduleId)} current={page === current} icon={icon} flat={placed}>
          {label}
        </PageLink>
      ))}
    </nav>
  );
}

/** One module page in the bar. Its icon plays while you point at the link or it has focus. */
function PageLink({ href, current, icon: Icon, flat, children }: { href: string; current: boolean; icon: AnimatedIcon; flat: boolean; children: ReactNode }) {
  const { ref, hover } = useIconHover<MouseEvent<HTMLAnchorElement>, FocusEvent<HTMLAnchorElement>>();
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn("item flex h-7 items-center gap-2 px-2.5 text-[13px] transition-[background-color,box-shadow] aria-[current=page]:font-medium", flat && "segment-flat")}
      {...hover}
    >
      <Icon ref={ref} size={14} />
      {children}
    </Link>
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

