"use client";

import { ChevronRight, Menu } from "lucide-react";
import { usePathname } from "next/navigation";
import { Fragment } from "react";
import { crumbsFor } from "./nav";

/** Sticky, with frosted glass: the page scrolls under it and stays faintly visible. */
export function TopBar({ onMenu }: { onMenu: () => void }) {
  const crumbs = crumbsFor(usePathname());
  return (
    <header className="sticky top-0 z-10 flex h-14 items-center gap-2.5 border-b border-transparent glass px-[max(2.4vw,16px)]">
      <button
        type="button"
        aria-label="Open panel"
        onClick={onMenu}
        className="grid size-8 place-items-center rounded-lg hover:bg-muted md:hidden [&_svg]:size-4"
      >
        <Menu />
      </button>
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground">
        {crumbs.map((crumb, i) => (
          <Fragment key={crumb}>
            {i > 0 && <ChevronRight className="size-3.5 shrink-0" />}
            <span className={i === crumbs.length - 1 ? "truncate font-medium text-foreground" : "truncate"}>{crumb}</span>
          </Fragment>
        ))}
      </nav>
    </header>
  );
}
