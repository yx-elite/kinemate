"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "cn";
import { useIconHover } from "@/components/animated-icon";
import type { AnimatedIcon } from "@/components/still-icon";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useThumb } from "@/hooks/use-thumb";

/** A row of the sidebar's list: one icon and one line of words, right under those of the rows above the list (`side-row`). */
export const panelRow =
  "item flex h-8.5 w-full shrink-0 items-center gap-2.5 px-2.5 text-left text-[13px] transition-[background-color,box-shadow] aria-[current=page]:font-medium [&_svg]:shrink-0 [&>:first-child]:text-muted-foreground aria-[current=page]:[&>:first-child]:text-foreground";

/** A list of the sidebar that scrolls whole. The raised look of the page you are on slides from row to row, also when a page draws the list anew: `name` says which list it is. */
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
 * A list whose top stays put while its rows scroll under it, such as a workspace's modules. The
 * rows fade out at an edge while there is more past it, so they never end in a hard cut above the
 * foot of the sidebar.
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

/** The name of a group of rows. Its button, such as "+", sits on the right where the rows' "..." sit, and `end`, such as a sign, where the rows' own `end` does. */
export function PanelLabel({ children, end, action }: { children: string; end?: ReactNode; action?: ReactNode }) {
  if (!action)
    return (
      <div className="flex shrink-0 items-center gap-2 px-2.5 pt-5 pb-1.5 text-xs font-medium text-muted-foreground">
        <span className="min-w-0 flex-1">{children}</span>
        {end}
      </div>
    );
  return (
    <div className="flex shrink-0 items-center justify-between gap-2 pt-4 pb-0.5 pl-2.5 text-xs font-medium text-muted-foreground">
      {children}
      {action}
    </div>
  );
}

/**
 * A row that goes to a page. `title` is what it says while you point at it. `end` is what stands at its right, such as a
 * pin, and `action`, such as a "..." button, takes that place while you point at the row, reach it with the keyboard or have its menu open. It stands beside the link and not in it.
 */
export function PanelLink({ href, icon: Icon, label, title, current, end, action }: { href: string; icon: AnimatedIcon; label: string; title?: string; current?: boolean; end?: ReactNode; action?: ReactNode }) {
  const { ref, hover } = useIconHover();
  return (
    <PanelActionRow action={action}>
      <Link href={href} data-says={title} aria-current={current ? "page" : undefined} className={panelRow} {...hover}>
        <Icon ref={ref} size={16} />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {end && <span className={cn("flex shrink-0 items-center gap-1.5", action && "transition-opacity group-hover:opacity-0 group-has-[:focus-visible]:opacity-0 group-has-[[data-popup-open]]:opacity-0 [@media(hover:none)]:pr-7 [@media(hover:none)]:opacity-100!")}>{end}</span>}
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
