"use client";

import { Mark } from "@kinemate/design";
import { Folder } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { cn } from "cn";
import { dotsOnHover } from "@/components/action-menu";
import { useIconHover } from "@/components/animated-icon";
import { BrandName } from "@/components/brand-name";
import { HomeIcon } from "@/components/icons/home";
import { PanelLeftCloseIcon } from "@/components/icons/panel-left-close";
import { PanelLeftOpenIcon } from "@/components/icons/panel-left-open";
import { SearchIcon } from "@/components/icons/search";
import { Keys } from "@/components/keys";
import { type AnimatedIcon, still } from "@/components/still-icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { WorkspaceMenu } from "@/components/workspace-menu";
import { TAKES_ROOM } from "@/hooks/use-reflow";
import { useThumb } from "@/hooks/use-thumb";
import { workspaceHref } from "@/lib/hrefs";
import { type ShortcutId, useShortcut } from "@/lib/shortcuts";
import { AiRow } from "./ai-row";
import { SIDE_SHUT, useFold } from "./app-shell";
import { ProfileMenu, type You } from "./profile-menu";
import { UpdateCard } from "./update-card";

/** The workspace the sidebar leads back to in one click: the one you are in, or the one you opened last. */
export type SideWorkspace = { id: string; name: string; path: string };

/** What an icon is, and its shortcut's keys, while the sidebar is shut. Open, the words stand beside it, so it needs no tip. */
export function SideTip({ label, shortcut, always, children }: { label: string; shortcut?: ShortcutId; /** It has no words beside it when the sidebar is open either. */ always?: boolean; children: ReactElement }) {
  const { folded } = useFold();
  return (
    <Tooltip disabled={!folded && !always}>
      <TooltipTrigger render={children} />
      <TooltipContent side="right">
        {label}
        {shortcut && <Keys id={shortcut} />}
      </TooltipContent>
    </Tooltip>
  );
}

const WorkspaceIcon = still(Folder);

/** A row that goes to a page: its icon, and its name while the sidebar is open. `action`, such as a "..." button, stands at its end and not in the link. */
function SideLink({ href, name, label = name, icon: Icon, current, action }: { href: string; name: string; label?: string; icon: AnimatedIcon; current: boolean; action?: ReactNode }) {
  const { ref, hover } = useIconHover();
  return (
    <div className="group relative">
      <SideTip label={label}>
        <Link href={href} aria-label={label} aria-current={current ? "page" : undefined} className="side-row" {...hover}>
          <Icon ref={ref} size={17} />
          <span className={cn("side-words", action && "pr-9!")}>
            <span className="min-w-0 truncate">{name}</span>
          </span>
        </Link>
      </SideTip>
      {action && <span className="side-shows absolute top-1/2 right-1 -translate-y-1/2">{action}</span>}
    </div>
  );
}

/**
 * The one sidebar. Shut, a slim row of icons: Search, Home, the workspace you are in, the AI and you. Open, the same icons
 * stay in place and get their names, and the page's own list stands under them (`panel`), such as a workspace's modules.
 * `over`: the page is a 3D stage, so it opens over the page and not beside it. `within`: the list says where you are.
 * On a phone it is a row along the top, and the list is in a drawer.
 */
export function Sidebar({ ref, current, you, panel, over, within }: { ref: Ref<HTMLElement>; current: SideWorkspace | null; you: You; panel: ReactNode; over: boolean; within: boolean }) {
  const { folded, toggle, width, openSearch } = useFold();
  const pathname = usePathname();
  useShortcut("sidePanel", toggle);
  const foldLabel = folded ? "Show side panel" : "Hide side panel";
  const FoldIcon = folded ? PanelLeftOpenIcon : PanelLeftCloseIcon;
  const { ref: foldRef, hover: foldHover } = useIconHover();
  const { ref: searchRef, hover: searchHover } = useIconHover();
  const { track, thumb, placed } = useThumb<HTMLDivElement>('[aria-current="page"]', [pathname], "side");
  const here = current && workspaceHref(current.id);
  return (
    <nav
      ref={ref}
      aria-label="Main"
      data-open={folded ? undefined : ""}
      data-over={over ? "" : undefined}
      data-within={within ? "" : undefined}
      {...(!over && TAKES_ROOM)}
      style={{ "--side": `${width}px`, width: folded || over ? SIDE_SHUT : width } as CSSProperties}
      className="side max-md:w-auto! max-md:border-b max-md:pr-1.5 max-md:pl-gutter"
    >
      {over && <span aria-hidden className="side-ground" />}
      <div className="side-column pb-0.5 max-md:h-12">
        {/* The logo stands in the same 56 px band as a page's top bar. */}
        <div className="relative flex h-band shrink-0 items-center max-md:mr-2 max-md:h-auto max-md:w-auto">
          <Link href="/" aria-label="Kinemate home" className="side-logo focus-ring grid size-9 shrink-0 place-items-center">
            <Mark theme="light" size={26} decorative className="dark:hidden" />
            <Mark theme="dark" size={26} decorative className="hidden dark:block" />
          </Link>
          <span aria-hidden className="side-words pl-1 text-[15px]">
            <BrandName />
          </span>
          <SideTip label={foldLabel} shortcut="sidePanel" always>
            <button type="button" data-fold="" aria-label={foldLabel} aria-expanded={!folded} onClick={toggle} className="side-fold" {...foldHover}>
              <FoldIcon ref={foldRef} size={folded ? 17 : 16} />
            </button>
          </SideTip>
        </div>
        <SideTip label="Search" shortcut="search">
          <button type="button" aria-label="Search" onClick={() => openSearch()} className="side-search" {...searchHover}>
            <SearchIcon ref={searchRef} size={17} />
            <span className="side-words text-muted-foreground!">
              <span className="flex-1">Search…</span>
              <Keys id="search" className="pointer-coarse:hidden" />
            </span>
          </button>
        </SideTip>
        <div ref={track} data-slides={placed ? "" : undefined} className="side-links relative isolate flex flex-col gap-0.5 max-md:mr-auto max-md:flex-row">
          {thumb}
          <SideLink href="/" name="Home" icon={HomeIcon} current={pathname === "/"} />
          {current && here && (
            <WorkspaceMenu workspace={current} leaveOnRemove className={dotsOnHover}>
              {(dots) => <SideLink href={here} name={current.name} label={`Current workspace: ${current.name}`} icon={WorkspaceIcon} current={pathname.startsWith(here)} action={dots} />}
            </WorkspaceMenu>
          )}
        </div>
        <aside aria-label="Side panel" inert={folded} aria-hidden={folded} className="side-shows min-h-0 w-[calc(100%+16px)]! flex-1 shrink! self-start -mx-2 max-md:hidden">
          {panel}
        </aside>
        <div className="side-foot flex flex-col gap-0.5 max-md:w-auto max-md:flex-row">
          <div className="side-shows w-[calc(var(--side)-16px)] empty:hidden">
            <UpdateCard />
          </div>
          <AiRow />
          <ProfileMenu you={you} />
        </div>
      </div>
    </nav>
  );
}
