"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps, ReactNode, Ref } from "react";
import { cn } from "cn";
import { useIconHover } from "@/components/animated-icon";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { BrandName } from "@/components/brand-name";
import { Tag } from "@/components/tag";
import type { AnimatedIcon, IconHandle } from "@/components/still-icon";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useThumb } from "@/hooks/use-thumb";

/** A panel row. Rows, the title and the back link all start 16 px in, so their left edges line up. */
export const panelRow =
  "item flex h-9 w-full shrink-0 items-center gap-2.5 px-2 text-left text-sm transition-[background-color,box-shadow] aria-[current=page]:font-medium";

/** The panel's column. Every panel starts with this. The raised look of the page you are on slides from row to row, also when a page draws the panel anew: `name` says which panel it is. */
export function PanelBody({ name, children }: { name: string; children: ReactNode }) {
  const pathname = usePathname();
  const { track, thumb, placed } = useThumb<HTMLDivElement>('[aria-current="page"]', [pathname], `panel-${name}`);
  return (
    <ScrollArea className="h-full w-full min-w-[200px]">
      <div ref={track} data-slides={placed ? "" : undefined} className="relative isolate flex flex-col gap-0.5 px-2 pb-3">
        {thumb}
        {children}
      </div>
    </ScrollArea>
  );
}

/**
 * A panel whose top stays put while its list scrolls under it, such as a workspace's modules. The
 * list fades out at an edge while there is more past it, so it never ends in a hard cut above the
 * usage box.
 */
export function PanelSplit({ top, children }: { top: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full w-full min-w-[200px] flex-col">
      <div className="flex shrink-0 flex-col gap-0.5 px-2">{top}</div>
      <ScrollArea fade className="flex-1" viewportClassName="flex flex-col gap-0.5 px-2 pb-3">
        {children}
      </ScrollArea>
    </div>
  );
}

/** The panel's name. Without a back link above it, it sits in the 56 px top band. */
export function PanelTitle({ children, action, brand }: { children: string; action?: ReactNode; /** The title is the app's own name, in the logo's font. */ brand?: boolean }) {
  return (
    <div className="flex h-band shrink-0 items-center justify-between gap-2 px-2 [[data-panel-back]~&]:-mt-3 [[data-panel-back]~&]:mb-3 [[data-panel-back]~&]:h-9">
      <h2 title={children} className="truncate font-heading text-[17px] leading-6 font-semibold tracking-tight">
        {brand ? <BrandName /> : children}
      </h2>
      {action}
    </div>
  );
}

/** The quiet link back to the screen one level up. It sits in the 56 px top band. */
export function PanelBack({ href, children }: { href: string; children: string }) {
  const { ref, hover } = useIconHover();
  return (
    <Link href={href} data-panel-back className="flex h-band min-w-0 shrink-0 items-center gap-1.5 self-start px-2 text-[13px] text-muted-foreground transition-colors hover:text-foreground" {...hover}>
      <ArrowLeftIcon ref={ref} size={14} />
      <span className="truncate">{children}</span>
    </Link>
  );
}

/** The name of a group of rows. Its button, such as "+", sits on the right where the rows' "..." sit. */
export function PanelLabel({ children, action }: { children: string; action?: ReactNode }) {
  if (!action) return <div className="shrink-0 px-2 pt-4 pb-1 text-xs font-medium text-muted-foreground">{children}</div>;
  return (
    <div className="flex shrink-0 items-center justify-between gap-2 pt-3 pl-2 text-xs font-medium text-muted-foreground">
      {children}
      {action}
    </div>
  );
}

function Tile({ icon: Icon, iconRef }: { icon: AnimatedIcon; iconRef?: Ref<IconHandle> }) {
  return (
    <span className="tile">
      <Icon ref={iconRef} size={14} />
    </span>
  );
}

/** A row that goes to a page. `action`, such as a "..." button, sits on its right, beside the link and not in it. */
export function PanelLink({ href, icon, label, current, action }: { href: string; icon: AnimatedIcon; label: string; current?: boolean; action?: ReactNode }) {
  const { ref, hover } = useIconHover();
  return (
    <PanelActionRow action={action}>
      <Link href={href} aria-current={current ? "page" : undefined} className={cn(panelRow, action && "pr-9")} {...hover}>
        <Tile icon={icon} iconRef={ref} />
        <span className="truncate">{label}</span>
      </Link>
    </PanelActionRow>
  );
}

/** A panel row with a button on its right, such as "...", beside the row's link and not in it. Give the link `pr-9`. */
export function PanelActionRow({ action, children }: { action?: ReactNode; children: ReactNode }) {
  if (!action) return children;
  return (
    <div className="group relative flex shrink-0">
      {children}
      <span className="absolute top-1/2 right-1 -translate-y-1/2">{action}</span>
    </div>
  );
}

/** A row that does something instead of going somewhere, such as opening a dialog. */
export function PanelButton({ icon, label, onMouseEnter, onMouseLeave, onFocus, onBlur, ...props }: ComponentProps<"button"> & { icon: AnimatedIcon; label: string }) {
  const { ref, hover } = useIconHover({ onMouseEnter, onMouseLeave, onFocus, onBlur });
  return (
    <button type="button" {...props} {...hover} className={panelRow}>
      <Tile icon={icon} iconRef={ref} />
      <span className="truncate">{label}</span>
    </button>
  );
}

/** A page that comes in a later milestone: its name, greyed out, with the milestone that brings it. */
export function PanelSoon({ icon, label, tag }: { icon: AnimatedIcon; label: string; tag: string }) {
  return (
    <div aria-disabled className={cn(panelRow, "pointer-events-none text-muted-foreground")}>
      <Tile icon={icon} />
      <span className="truncate">{label}</span>
      <Tag className="ml-auto">{tag}</Tag>
    </div>
  );
}
