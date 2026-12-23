"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "cn";
import { useIconHover } from "@/components/animated-icon";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { BrandName } from "@/components/brand-name";
import { SearchIcon } from "@/components/icons/search";
import { Keys } from "@/components/keys";
import type { AnimatedIcon } from "@/components/still-icon";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useThumb } from "@/hooks/use-thumb";
import { useFold } from "./app-shell";

/** A panel row: one icon and one line of words. Rows, the title and the back link all start 16 px in, so their left edges line up. */
export const panelRow =
  "item flex h-8 w-full shrink-0 items-center gap-2.5 px-2 text-left text-[13px] transition-[background-color,box-shadow] aria-[current=page]:font-medium [&_svg]:shrink-0 [&>:first-child]:text-muted-foreground aria-[current=page]:[&>:first-child]:text-foreground";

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
    <div className="flex h-band shrink-0 items-center justify-between gap-2 px-2 [[data-panel-back]~&]:-mt-3 [[data-panel-back]~&]:mb-2 [[data-panel-back]~&]:h-9">
      <h2 title={children} className="min-w-0 flex-1 truncate font-heading text-[15px] leading-6 font-semibold tracking-tight">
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
  if (!action) return <div className="shrink-0 px-2 pt-5 pb-1.5 text-xs font-medium text-muted-foreground">{children}</div>;
  return (
    <div className="flex shrink-0 items-center justify-between gap-2 pt-4 pb-0.5 pl-2 text-xs font-medium text-muted-foreground">
      {children}
      {action}
    </div>
  );
}

/** The search box of a panel: a field you click, which opens the quick search with room for its answers. Its icon stands over the rows' icons. */
export function PanelSearch() {
  const { openSearch } = useFold();
  const { ref, hover } = useIconHover();
  return (
    <button type="button" onClick={openSearch} aria-label="Search" className="field-link mt-1 mb-1.5 flex h-8 w-full shrink-0 items-center gap-2.5 px-2 text-left text-[13px] text-muted-foreground" {...hover}>
      <SearchIcon ref={ref} size={16} />
      <span className="min-w-0 flex-1 truncate">Search…</span>
      <Keys id="search" className="mr-0.5 pointer-coarse:hidden" />
    </button>
  );
}

/**
 * A row that goes to a page. `title` is what it says while you point at it. `end` is what stands at its right, such as a
 * pin, and `action`, such as a "..." button, takes that place while you point at the row. It stands beside the link and not in it.
 */
export function PanelLink({ href, icon: Icon, label, title, current, end, action }: { href: string; icon: AnimatedIcon; label: string; title?: string; current?: boolean; end?: ReactNode; action?: ReactNode }) {
  const { ref, hover } = useIconHover();
  return (
    <PanelActionRow action={action}>
      <Link href={href} title={title} aria-current={current ? "page" : undefined} className={panelRow} {...hover}>
        <Icon ref={ref} size={16} />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {end && <span className={cn("flex shrink-0 items-center gap-1.5", action && "transition-opacity group-focus-within:opacity-0 group-hover:opacity-0 [@media(hover:none)]:pr-7 [@media(hover:none)]:opacity-100!")}>{end}</span>}
      </Link>
    </PanelActionRow>
  );
}

/** A panel row with a button on its right, such as "...", beside the row's link and not in it. */
function PanelActionRow({ action, children }: { action?: ReactNode; children: ReactNode }) {
  if (!action) return children;
  return (
    <div className="group relative flex shrink-0">
      {children}
      <span className="absolute top-1/2 right-1 -translate-y-1/2">{action}</span>
    </div>
  );
}
