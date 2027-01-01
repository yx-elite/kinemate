"use client";

import { t } from "@kinemate/words";
import { Menu } from "lucide-react";
import { pageColumn } from "@/components/page/page-header";
import { Button } from "@/components/ui/button";

/** Mobile-only sticky bar: holds the side-panel trigger, where the page has a list to show in it, and the current screen name. */
export function TopBar({ title, onMenu }: { title: string; onMenu: () => void }) {
  return (
    <header className="glass sticky top-0 z-10 md:hidden">
      <div className={`${pageColumn} flex h-band items-center gap-2`}>
        {/* Pulled out by its padding, so the icon starts on the page's left edge. */}
        <Button variant="quiet" size="icon-sm" aria-label={t("shell.sidePanel.open")} onClick={onMenu} className="side-open -ml-1.5">
          <Menu />
        </Button>
        <span className="truncate text-[13px] font-medium text-foreground">{title}</span>
      </div>
    </header>
  );
}
