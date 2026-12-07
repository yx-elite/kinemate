"use client";

import Link from "next/link";
import type { ComponentProps, ReactNode, Ref } from "react";
import { cn } from "cn";
import { useIconHover } from "@/components/animated-icon";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { SoonTag } from "@/components/soon-tag";
import type { AnimatedIcon, IconHandle } from "@/components/still-icon";

export const panelRow =
  "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted aria-[current=page]:bg-surface dark:aria-[current=page]:bg-muted aria-[current=page]:font-medium aria-[current=page]:ring-1 aria-[current=page]:ring-border";

/** The panel's column. Every panel starts with this. */
export function PanelBody({ children }: { children: ReactNode }) {
  return <div className="flex h-full w-[248px] flex-col gap-0.5 overflow-y-auto px-2.5 py-3.5">{children}</div>;
}

export function PanelTitle({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-2 px-1.5 pb-3">
      <h2 title={children} className="truncate font-heading text-[17px] font-semibold tracking-tight">
        {children}
      </h2>
      {action}
    </div>
  );
}

/** The quiet link above the title, back to the screen one level up. */
export function PanelBack({ href, children }: { href: string; children: string }) {
  const { ref, hover } = useIconHover();
  return (
    <Link href={href} className="inline-flex min-w-0 items-center gap-1.5 self-start rounded-lg px-1.5 pt-0.5 pb-2.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground" {...hover}>
      <ArrowLeftIcon ref={ref} size={14} />
      <span className="truncate">{children}</span>
    </Link>
  );
}

export function PanelLabel({ children }: { children: string }) {
  return <div className="px-2 pt-3.5 pb-1 text-xs font-medium text-muted-foreground">{children}</div>;
}

// Lime marks the page you are on. Every other row gets a plain tile.
function Tile({ icon: Icon, iconRef, live }: { icon: AnimatedIcon; iconRef?: Ref<IconHandle>; live?: boolean }) {
  return (
    <span className={cn("grid size-[26px] shrink-0 place-items-center rounded-lg bg-muted [&_svg]:size-[15px]", live && "bg-carbon text-lime")}>
      <Icon ref={iconRef} size={15} />
    </span>
  );
}

export function PanelLink({ href, icon, label, current }: { href: string; icon: AnimatedIcon; label: string; current?: boolean }) {
  const { ref, hover } = useIconHover();
  return (
    <Link href={href} aria-current={current ? "page" : undefined} className={panelRow} {...hover}>
      <Tile icon={icon} iconRef={ref} live={current} />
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
      <SoonTag className="ml-auto">{tag}</SoonTag>
    </div>
  );
}
