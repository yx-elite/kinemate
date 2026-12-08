"use client";

import { Mark } from "@kinemate/design";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactElement, useSyncExternalStore } from "react";
import { cn } from "cn";
import { useIconHover } from "@/components/animated-icon";
import type { AnimatedIcon } from "@/components/still-icon";
import { BoxIcon } from "@/components/icons/box";
import { GithubMark } from "@/components/icons/github-mark";
import { HomeIcon } from "@/components/icons/home";
import { PanelLeftCloseIcon } from "@/components/icons/panel-left-close";
import { PanelLeftOpenIcon } from "@/components/icons/panel-left-open";
import { SearchIcon } from "@/components/icons/search";
import { SettingsIcon } from "@/components/icons/settings";
import { AiRailButton } from "@/components/provider/ai-rail-button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { workspaceHref } from "@/lib/hrefs";
import { REPO_URL } from "@/lib/links";
import { useFold } from "./app-shell";
import type { RailWorkspace } from "./frame-shell";

export const railButton =
  "item grid size-9 shrink-0 place-items-center text-muted-foreground transition-[color,background-color,box-shadow] hover:text-foreground aria-[current=page]:text-foreground disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-[17px]";

export function RailTip({ label, children }: { label: string; children: ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side="right">{label}</TooltipContent>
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

const subscribeEmpty = () => () => {};
const isApple = () => /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent);

/** `current` is the workspace opened last, so you can always get back to it in one click. */
export function Rail({ current }: { current: RailWorkspace | null }) {
  const { folded, toggle, openSearch } = useFold();
  const mac = useSyncExternalStore(subscribeEmpty, isApple, () => true);
  const foldLabel = folded ? "Show side panel" : "Hide side panel";
  const FoldIcon = folded ? PanelLeftOpenIcon : PanelLeftCloseIcon;
  const { ref: foldRef, hover: foldHover } = useIconHover();
  const { ref: searchRef, hover: searchHover } = useIconHover();
  return (
    // The logo sits in the same 56 px band as the top bar and the panel title, and the first
    // button lines up with the panel's first row. On a phone the rail is a row along the top.
    <nav aria-label="Main" className="flex flex-col items-center gap-0.5 pb-2.5 max-md:h-12 max-md:flex-row max-md:gap-1 max-md:border-b max-md:pr-1.5 max-md:pl-gutter">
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
      <RailTip label={mac ? "Search (⌘K)" : "Search (Ctrl+K)"}>
        <button type="button" aria-label="Search" onClick={openSearch} className={railButton} {...searchHover}>
          <SearchIcon ref={searchRef} size={17} />
        </button>
      </RailTip>
      <div className="flex-1" />
      <RailTip label="Kinemate on GitHub">
        <a href={REPO_URL} target="_blank" rel="noreferrer" aria-label="Kinemate on GitHub" className={railButton}>
          <GithubMark size={16} />
        </a>
      </RailTip>
      <AiRailButton />
      <RailLink href="/settings" label="Settings" icon={SettingsIcon} />
      <RailTip label={foldLabel}>
        <button type="button" aria-label={foldLabel} aria-expanded={!folded} onClick={toggle} className={cn(railButton, "max-md:hidden")} {...foldHover}>
          <FoldIcon ref={foldRef} size={17} />
        </button>
      </RailTip>
    </nav>
  );
}
