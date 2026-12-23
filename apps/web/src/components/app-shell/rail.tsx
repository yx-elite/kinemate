"use client";

import { Mark } from "@kinemate/design";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactElement } from "react";
import { cn } from "cn";
import { useIconHover } from "@/components/animated-icon";
import type { AnimatedIcon } from "@/components/still-icon";
import { BoxIcon } from "@/components/icons/box";
import { HomeIcon } from "@/components/icons/home";
import { PanelLeftCloseIcon } from "@/components/icons/panel-left-close";
import { PanelLeftOpenIcon } from "@/components/icons/panel-left-open";
import { SearchIcon } from "@/components/icons/search";
import { AiRailButton } from "@/components/provider/ai-rail-button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useThumb } from "@/hooks/use-thumb";
import { workspaceHref } from "@/lib/hrefs";
import { Keys } from "@/components/keys";
import { type ShortcutId, useShortcut } from "@/lib/shortcuts";
import { useFold } from "./app-shell";
import type { RailWorkspace } from "./frame-shell";
import { ProfileMenu, type You } from "./profile-menu";

export const railButton =
  "item grid size-9 shrink-0 place-items-center text-muted-foreground transition-[color,background-color,box-shadow] hover:text-foreground aria-[current=page]:text-foreground disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-[17px]";

/** A rail button's tooltip: its name, and the keys of its shortcut if it has one. */
export function RailTip({ label, shortcut, children }: { label: string; shortcut?: ShortcutId; children: ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side="right">
        {label}
        {shortcut && <Keys id={shortcut} />}
      </TooltipContent>
    </Tooltip>
  );
}

function RailLink({ href, label, icon: Icon }: { href: string; label: string; icon: AnimatedIcon }) {
  const pathname = usePathname();
  const { ref, hover } = useIconHover();
  const current = href === "/" ? pathname === "/" : pathname.startsWith(href);
  return (
    <RailTip label={label}>
      <Link href={href} aria-label={label} aria-current={current ? "page" : undefined} className={railButton} {...hover}>
        <Icon ref={ref} size={17} />
      </Link>
    </RailTip>
  );
}

/** `current` is the workspace opened last, so you can always get back to it in one click. `you` opens your menu at the bottom. */
export function Rail({ current, you }: { current: RailWorkspace | null; you: You }) {
  const { folded, toggle, openSearch } = useFold();
  useShortcut("sidePanel", toggle);
  const foldLabel = folded ? "Show side panel" : "Hide side panel";
  const FoldIcon = folded ? PanelLeftOpenIcon : PanelLeftCloseIcon;
  const { ref: foldRef, hover: foldHover } = useIconHover();
  const { ref: searchRef, hover: searchHover } = useIconHover();
  const { track, thumb, placed } = useThumb<HTMLElement>('[aria-current="page"]', [usePathname()], "rail");
  return (
    // The logo sits in the same 56 px band as the top bar and the panel title, and the first
    // button lines up with the panel's first row. On a phone the rail is a row along the top.
    <nav ref={track} data-slides={placed ? "" : undefined} aria-label="Main" className="relative isolate flex flex-col items-center gap-0.5 pb-2.5 max-md:h-12 max-md:flex-row max-md:gap-1 max-md:border-b max-md:pr-1.5 max-md:pl-gutter">
      {thumb}
      <Link href="/" aria-label="Kinemate home" className="grid h-band shrink-0 place-items-center max-md:mr-2 max-md:h-auto">
        <Mark theme="light" size={26} decorative className="dark:hidden" />
        <Mark theme="dark" size={26} decorative className="hidden dark:block" />
      </Link>
      <RailLink href="/" label="Home" icon={HomeIcon} />
      {current ? (
        <RailLink href={workspaceHref(current.id)} label={`Current workspace: ${current.name}`} icon={BoxIcon} />
      ) : (
        <RailTip label="No workspace open">
          <button type="button" aria-label="No workspace open" disabled className={railButton}>
            <BoxIcon size={17} />
          </button>
        </RailTip>
      )}
      <RailTip label="Search" shortcut="search">
        <button type="button" aria-label="Search" onClick={openSearch} className={railButton} {...searchHover}>
          <SearchIcon ref={searchRef} size={17} />
        </button>
      </RailTip>
      <div className="flex-1" />
      <AiRailButton />
      <ProfileMenu you={you} />
      <RailTip label={foldLabel} shortcut="sidePanel">
        <button type="button" aria-label={foldLabel} aria-expanded={!folded} onClick={toggle} className={cn(railButton, "max-md:hidden")} {...foldHover}>
          <FoldIcon ref={foldRef} size={17} />
        </button>
      </RailTip>
    </nav>
  );
}
