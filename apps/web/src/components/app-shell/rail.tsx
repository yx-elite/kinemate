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
import { SettingsIcon } from "@/components/icons/settings";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { workspaceHref } from "@/lib/hrefs";
import { useFold } from "./app-shell";
import type { RailWorkspace } from "./frame-shell";

const railButton =
  "grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-[current=page]:bg-surface dark:aria-[current=page]:bg-muted aria-[current=page]:text-foreground aria-[current=page]:ring-1 aria-[current=page]:ring-border disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-[17px]";

function RailTip({ label, children }: { label: string; children: ReactElement }) {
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

/** `current` is the workspace opened last, so you can always get back to it in one click. */
export function Rail({ current }: { current: RailWorkspace | null }) {
  const { folded, toggle } = useFold();
  const foldLabel = folded ? "Show side panel" : "Hide side panel";
  const FoldIcon = folded ? PanelLeftOpenIcon : PanelLeftCloseIcon;
  const { ref: foldRef, hover: foldHover } = useIconHover();
  return (
    <nav aria-label="Main" className="flex flex-col items-center gap-1.5 py-2 max-md:flex-row max-md:gap-1 max-md:border-b max-md:px-3 max-md:py-1.5">
      <Link href="/" aria-label="Kinemate home" className="mt-1 mb-3.5 max-md:my-0 max-md:mr-2">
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
      <div className="flex-1" />
      <RailLink href="/settings" label="Settings" icon={SettingsIcon} />
      <RailTip label={foldLabel}>
        <button type="button" aria-label={foldLabel} aria-expanded={!folded} onClick={toggle} className={cn(railButton, "max-md:hidden")} {...foldHover}>
          <FoldIcon ref={foldRef} size={17} />
        </button>
      </RailTip>
    </nav>
  );
}
