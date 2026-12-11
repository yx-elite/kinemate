"use client";

import Link from "next/link";
import type { ComponentProps, ReactNode, Ref } from "react";
import { cn } from "cn";
import { useIconHover } from "@/components/animated-icon";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { Tag } from "@/components/tag";
import type { AnimatedIcon, IconHandle } from "@/components/still-icon";
import { ScrollArea } from "@/components/ui/scroll-area";

/** A panel row. Rows, the title and the back link all start 16 px in, so their left edges line up. */
export const panelRow =
  "item flex h-9 w-full shrink-0 items-center gap-2.5 px-2 text-left text-sm transition-[background-color,box-shadow] aria-[current=page]:font-medium";

/** The panel's column. Every panel starts with this. */
export function PanelBody({ children }: { children: ReactNode }) {
  return (
    <ScrollArea className="h-full w-full min-w-[200px]" viewportClassName="flex flex-col gap-0.5 px-2 pb-3">
      {children}
    </ScrollArea>
  );
}

/** The panel's name. Without a back link above it, it sits in the 56 px top band. */
export function PanelTitle({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <div className="flex h-band shrink-0 items-center justify-between gap-2 px-2 [[data-panel-back]~&]:-mt-3 [[data-panel-back]~&]:mb-3 [[data-panel-back]~&]:h-9">
      <h2 title={children} className="truncate font-heading text-[17px] leading-6 font-semibold tracking-tight">
        {children}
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

export function PanelLabel({ children }: { children: string }) {
  return <div className="shrink-0 px-2 pt-4 pb-1 text-xs font-medium text-muted-foreground">{children}</div>;
}

function Tile({ icon: Icon, iconRef }: { icon: AnimatedIcon; iconRef?: Ref<IconHandle> }) {
  return (
    <span className="tile">
      <Icon ref={iconRef} size={14} />
    </span>
  );
}

export function PanelLink({ href, icon, label, current }: { href: string; icon: AnimatedIcon; label: string; current?: boolean }) {
  const { ref, hover } = useIconHover();
  return (
    <Link href={href} aria-current={current ? "page" : undefined} className={panelRow} {...hover}>
      <Tile icon={icon} iconRef={ref} />
      <span className="truncate">{label}</span>
    </Link>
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
