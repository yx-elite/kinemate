"use client";

import type { ModuleSummary, OpenedWorkspace } from "@kinemate/schema";
import { cn } from "cn";
import Link from "next/link";
import { type FocusEvent, type MouseEvent, type ReactNode, type RefObject, useLayoutEffect, useRef } from "react";
import { useIconHover } from "@/components/animated-icon";
import type { AnimatedIcon } from "@/components/still-icon";
import { useFold } from "@/components/app-shell/app-shell";
import { MODULE_PAGES, type ModulePage } from "@/components/app-shell/nav";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { PanelLeftOpenIcon } from "@/components/icons/panel-left-open";
import { Button, buttonVariants } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useThumb } from "@/hooks/use-thumb";
import { GLIDE } from "@/lib/glide";
import { usePhone } from "@/hooks/use-phone";
import { modulePageHref, STAGE_PAGES, type Viewing, viewingOf, workspaceHref } from "@/lib/hrefs";
import { Tool } from "./stage-tools";
import { type SwitchProps, VersionSwitch } from "./version-switch";

/**
 * The bar along the top of a 3D stage, in three parts. Left: the button that opens the side panel,
 * back to the workspace, the module's name and the switch that says which version or STEP file the
 * stage shows (`shown`). It is a card of its own, or, while the parts are open at the left
 * (`docked`, how wide they are), it stands on top of them as their first row. Middle: the module's
 * pages. Right: `children`, such as who builds. All keep to the free part between the panels
 * (`left` and `right`, how wide each side is), and glide along as a side opens. The left and the
 * middle fade out while the side panel is open, because the panel holds the same: the switch then
 * stands in a small bar beside the panel, so it always shows. On a phone it stands alone at the left
 * of the row. Only its controls take clicks, so you can still turn the model between them.
 */
export function StageNav({
  workspace,
  module,
  shown,
  current,
  edit,
  left = 0,
  right = 0,
  docked = null,
  free = Infinity,
  children,
}: {
  workspace: Pick<OpenedWorkspace, "id" | "name">;
  module: Pick<ModuleSummary, "id" | "name">;
  /** What the stage shows and can show instead: its pages keep showing a saved version or another STEP file. */
  shown: Omit<SwitchProps, "workspaceId" | "moduleId" | "page">;
  current: ModulePage;
  /** What changes the module, such as undo and redo, after its name. */
  edit?: ReactNode;
  /** How much of the left is taken: the panels there, and the app's side panel while it is open. */
  left?: number;
  /** How much of the right the panels there take. */
  right?: number;
  docked?: number | null;
  /** How wide the free part is. In a narrow one the pages show only their icons. */
  free?: number;
  children: ReactNode;
}) {
  const { folded, toggle, width: panelWidth } = useFold();
  const { ref: panelIcon, hover: panelHover } = useIconHover();
  const { ref: backIcon, hover: backHover } = useIconHover();
  const phone = usePhone();
  const viewing = viewingOf(shown.version?.id, shown.revision, shown.on);
  const choose = (lone?: boolean) => <VersionSwitch name={module.name} workspaceId={workspace.id} moduleId={module.id} page={current} {...shown} lone={lone} />;
  /** Whether the pages, the name's bar and what stands at the right fit beside each other with the pages' words. */
  const bare = free < (docked === null ? 1000 : 720);
  const row = useRef<HTMLDivElement>(null);
  useRowGlide(row, `${left} ${right} ${docked !== null} ${bare}`);
  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      <div ref={row} style={phone ? undefined : { marginLeft: left, marginRight: right }} className="absolute inset-x-3 top-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(max-content,1fr)] items-center gap-3 *:pointer-events-auto max-md:grid-cols-1">
        {/* The name's bar: first in the row, or on top of the parts, 6 px in from their edges and no wider than they are. */}
        <div style={docked === null ? undefined : { width: docked - 8, marginLeft: -left - 6, marginTop: -6 }} className={cn("min-w-0 justify-self-start max-md:hidden", docked !== null && "self-start")}>
          <WithPanelShut shown={folded} className={cn("menu flex max-w-full min-w-0 items-center p-1", docked === null ? "gap-0.5" : "name-docked")}>
            <Tool label="Show side panel" side="bottom" render={<Button variant="quiet" size="icon-sm" onClick={toggle} {...panelHover} />}>
              <PanelLeftOpenIcon ref={panelIcon} size={16} />
            </Tool>
            <Tool label={`Back to ${workspace.name}`} side="bottom" render={<Link href={workspaceHref(workspace.id)} className={buttonVariants({ variant: "quiet", size: "icon-sm" })} {...backHover} />}>
              <ArrowLeftIcon ref={backIcon} size={16} />
            </Tool>
            {docked === null && <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />}
            {/* The module's name opens what the stage shows: its versions and STEP files. In a narrow bar it gives way, down to a few letters. */}
            {choose()}
            {edit && (
              <>
                {docked === null && <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />}
                {edit}
              </>
            )}
          </WithPanelShut>
        </div>
        {/* Away, the pages take no room, so what stands at the right keeps to the free part. */}
        <div className={cn("grid justify-center", !folded && "w-0")}>
          <WithPanelShut shown={folded}>
            <PageLinks workspaceId={workspace.id} moduleId={module.id} current={current} viewing={viewing} bare={bare} />
          </WithPanelShut>
        </div>
        <div className="flex items-center justify-between gap-2 md:justify-self-end">
          {phone ? choose(true) : <span />}
          {children}
        </div>
      </div>
      {/* While the side panel is open the name's bar steps aside, so the switch, undo and redo keep a small bar of their own beside the panel. */}
      <div
        inert={folded}
        aria-hidden={folded}
        style={{ transform: docked !== null ? `translate(${panelWidth + 6}px, 6px)` : `translate(${left + 12}px, 12px)` }}
        className={cn("menu flow pointer-events-auto absolute top-0 left-0 flex items-center gap-0.5 p-1 max-md:hidden", docked !== null && "name-docked", folded && "invisible opacity-0")}
      >
        {choose()}
        {edit && (
          <>
            <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />
            {edit}
          </>
        )}
      </div>
    </div>
  );
}

/** The row's parts glide from where they stood as the panels beside it open, fold or go elsewhere (`key`), on the graphics chip alone. */
function useRowGlide(row: RefObject<HTMLElement | null>, key: string) {
  const was = useRef<{ key: string; from: number[] } | null>(null);
  useLayoutEffect(() => {
    const parts = [...(row.current?.children ?? [])] as HTMLElement[];
    // The pages keep their middle when they lose their words, or their room.
    const at = (part: HTMLElement, index: number) => part.offsetLeft + (index === 1 ? part.offsetWidth / 2 : 0);
    const note = () => (was.current = { key, from: parts.map(at) });
    const before = was.current;
    const now = note();
    window.addEventListener("resize", note);
    if (before && before.key !== key && !("resizing" in document.documentElement.dataset) && !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      parts.forEach((part, index) => {
        const by = (before.from[index] ?? now.from[index]) - now.from[index];
        if (Math.abs(by) > 1) part.animate([{ transform: `translateX(${by}px)` }, { transform: "translateX(0)" }], { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)", composite: "add" });
      });
    return () => window.removeEventListener("resize", note);
  }, [row, key]);
}

/** The Overview and the stage's own pages. The rest, such as Versions, are in the side panel. */
const BAR_PAGES = MODULE_PAGES.filter(({ page }) => page === "overview" || STAGE_PAGES.includes(page));

/** The module's pages, with the raised look sliding to the one you open, as in every set of choices. */
function PageLinks({ workspaceId, moduleId, current, viewing, bare }: { workspaceId: string; moduleId: string; current: ModulePage; viewing: Viewing; bare: boolean }) {
  const { track, thumb, placed } = useThumb<HTMLElement>('[aria-current="page"]', [current]);
  return (
    <nav ref={track} aria-label="Module pages" className="menu relative isolate flex items-center gap-0.5 p-1">
      {thumb}
      {BAR_PAGES.map(({ page, label, icon }) => (
        <PageLink key={page} href={modulePageHref(page, workspaceId, moduleId, viewing)} current={page === current} icon={icon} flat={placed} bare={bare}>
          {label}
        </PageLink>
      ))}
    </nav>
  );
}

/**
 * One module page in the bar. Its icon plays while you point at the link or it has focus. A narrower
 * window shows only the icons, so the module's name and its switch keep their room: then pointing
 * at one names it.
 */
function PageLink({ href, current, icon: Icon, flat, bare, children }: { href: string; current: boolean; icon: AnimatedIcon; flat: boolean; bare: boolean; children: ReactNode }) {
  const { ref, hover } = useIconHover<MouseEvent<HTMLAnchorElement>, FocusEvent<HTMLAnchorElement>>();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            href={href}
            aria-current={current ? "page" : undefined}
            className={cn("item flex h-7 items-center gap-2 px-2.5 text-[13px] transition-[background-color,box-shadow] aria-[current=page]:font-medium", flat && "segment-flat")}
            {...hover}
          />
        }
      >
        <Icon ref={ref} size={14} />
        <span className={cn("max-xl:sr-only", bare && "sr-only")}>{children}</span>
      </TooltipTrigger>
      <TooltipContent side="bottom" className={cn(!bare && "xl:hidden")}>
        {children}
      </TooltipContent>
    </Tooltip>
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

