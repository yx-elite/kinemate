"use client";

import { ChevronRight, Menu } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import { pageColumn } from "@/components/page/page-header";
import { Button } from "@/components/ui/button";
import type { Crumb } from "./frame-shell";

/** Sticky, with frosted glass: the page scrolls under it and stays faintly visible. */
export function TopBar({ crumbs, onMenu }: { crumbs: Crumb[]; onMenu: () => void }) {
  return (
    <header className="glass sticky top-0 z-10">
      <div className={`${pageColumn} flex h-band items-center gap-2`}>
        {/* Pulled out by its padding, so the icon starts on the page's left edge. */}
        <Button variant="quiet" size="icon-sm" aria-label="Open panel" onClick={onMenu} className="-ml-2 md:hidden">
          <Menu />
        </Button>
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground">
          {crumbs.map((crumb, i) => {
            const last = i === crumbs.length - 1;
            return (
              <Fragment key={`${i}-${crumb.label}`}>
                {i > 0 && <ChevronRight className="size-3.5 shrink-0" />}
                {crumb.href && !last ? (
                  <Link href={crumb.href} className="truncate transition-colors hover:text-foreground">
                    {crumb.label}
                  </Link>
                ) : (
                  <span aria-current={last ? "page" : undefined} className={last ? "truncate font-medium text-foreground" : "truncate"}>
                    {crumb.label}
                  </span>
                )}
              </Fragment>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
