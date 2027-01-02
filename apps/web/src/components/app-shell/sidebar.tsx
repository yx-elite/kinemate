"use client";

import { t } from "@kinemate/words";
import { Folder } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { cn } from "cn";
import { dotsOnHover } from "@/components/action-menu";
import { useIconHover } from "@/components/animated-icon";
import { BrandMark, BrandName } from "@/components/brand-name";
import { GuideRow } from "@/components/guide/guide-row";
import { HomeIcon } from "@/components/icons/home";
import { PlayingCardsFanIcon } from "@/components/icons/playing-cards-fan";
import { PanelLeftCloseIcon } from "@/components/icons/panel-left-close";
import { PanelLeftOpenIcon } from "@/components/icons/panel-left-open";
import { PlusIcon } from "@/components/icons/plus";
import { SearchIcon } from "@/components/icons/search";
import { Keys } from "@/components/keys";
import { SignCorner, signWords, useKinoraSigns, withSign } from "@/components/kinora-sign";
import { type AnimatedIcon, still } from "@/components/still-icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { WorkspaceMenu } from "@/components/workspace-menu";
import type { KinoraSign } from "@kinemate/schema";
import { TAKES_ROOM } from "@/hooks/use-reflow";
import { useThumb } from "@/hooks/use-thumb";
import { designHref, workspaceHref } from "@/lib/hrefs";
import { type ShortcutId, useShortcut } from "@/lib/shortcuts";
import { AiRow } from "./ai-row";
import { SIDE_SHUT, useFold } from "./app-shell";
import { ProfileMenu, type You } from "./profile-menu";
import { UpdateCard } from "./update-card";

/** The workspace the sidebar leads back to in one click: the one you are in, or the one you opened last. */
export type SideWorkspace = { id: string; name: string; path: string };

/** What an icon is, and its shortcut's keys, while the sidebar is shut. Open, the words stand beside it, so it needs no tip. */
export function SideTip({ label, shortcut, always, children }: { label: string; shortcut?: ShortcutId; /** It has something to say when the sidebar is open too. */ always?: boolean; children: ReactElement }) {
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

/** A row that goes to a page: its icon, and its name while the sidebar is open. `sign` is what Kinora does on the machines there. `action`, such as a "..." button, stands at its end and not in the link. */
function SideLink({ href, name, label = name, icon: Icon, current, sign, action }: { href: string; name: string; label?: string; icon: AnimatedIcon; current: boolean; sign?: KinoraSign; action?: ReactNode }) {
  const { ref, hover } = useIconHover();
  return (
    <div className="group relative">
      <SideTip label={withSign(label, sign)} always={sign !== undefined}>
        <Link href={href} aria-label={label} aria-description={sign && signWords(sign)} aria-current={current ? "page" : undefined} className="side-row" {...hover}>
          <span className="sign-cut relative grid size-9 place-items-center">
            <Icon ref={ref} size={17} />
            <SignCorner sign={sign} />
          </span>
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
 * The one sidebar. Shut, a slim row of icons: Search, a new design where that is on (`designs`), Home, the workspace you are in, the AI and you. Open, the same icons
 * stay in place and get their names, and the page's own list stands under them (`panel`), such as a workspace's modules.
 * `over`: the page is a 3D stage, so it opens over the page and not beside it. `within`: the list says where you are.
 * On a phone it is a row along the top, and the list is in a drawer.
 */
export function Sidebar({ ref, current, you, designs, panel, over, within }: { ref: Ref<HTMLElement>; current: SideWorkspace | null; you: You; designs: boolean; panel: ReactNode; over: boolean; within: boolean }) {
  const { folded, toggle, width, openSearch } = useFold();
  const pathname = usePathname();
  useShortcut("sidePanel", toggle);
  const foldLabel = t(folded ? "shell.sidePanel.show" : "shell.sidePanel.hide");
  const FoldIcon = folded ? PanelLeftOpenIcon : PanelLeftCloseIcon;
  const { ref: foldRef, hover: foldHover } = useIconHover();
  const { ref: searchRef, hover: searchHover } = useIconHover();
  const { track, thumb, placed } = useThumb<HTMLDivElement>('[aria-current="page"]', [pathname], "side");
  const here = current && workspaceHref(current.id);
  const signs = useKinoraSigns();
  return (
    <nav
      ref={ref}
      aria-label={t("shell.main")}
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
          <Link href="/" aria-label={t("shell.logo")} className="side-logo focus-ring grid size-9 shrink-0 place-items-center">
            <BrandMark size={26} />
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
        <SideTip label={t("shell.search")} shortcut="search">
          <button type="button" aria-label={t("shell.search")} onClick={() => openSearch()} className="side-row md:mb-0.5" {...searchHover}>
            <SearchIcon ref={searchRef} size={17} />
            <span className="side-words text-muted-foreground!">
              <span className="flex-1">{t("shell.searchBox")}</span>
              <Keys id="search" className="pointer-coarse:hidden" />
            </span>
          </button>
        </SideTip>
        <div ref={track} data-slides={placed ? "" : undefined} className="side-links">
          {thumb}
          {designs && <SideLink href={designHref()} name={t("make.start.page")} icon={PlusIcon} current={pathname === designHref()} />}
          <SideLink href="/" name={t("shell.home")} icon={HomeIcon} current={pathname === "/"} sign={signs(({ workspace }) => workspace !== current?.id)} />
          <SideLink href="/library" name={t("library.title")} icon={PlayingCardsFanIcon} current={pathname === "/library"} />
          {current && here && (
            <WorkspaceMenu workspace={current} leaveOnRemove className={dotsOnHover}>
              {(dots) => <SideLink href={here} name={current.name} label={t("shell.currentWorkspace", { name: current.name })} icon={WorkspaceIcon} current={pathname.startsWith(here)} sign={signs(({ workspace }) => workspace === current.id)} action={dots} />}
            </WorkspaceMenu>
          )}
        </div>
        <aside aria-label={t("shell.sidePanel.name")} inert={folded} aria-hidden={folded} className="side-shows min-h-0 w-[calc(100%+16px)]! flex-1 shrink! self-start -mx-2 max-md:hidden">
          {panel}
        </aside>
        <div className="side-foot flex flex-col gap-0.5 max-md:w-auto max-md:flex-row">
          <div className="side-shows w-[calc(var(--side)-16px)] empty:hidden">
            <UpdateCard />
          </div>
          <GuideRow />
          <AiRow />
          <ProfileMenu you={you} />
        </div>
      </div>
    </nav>
  );
}
