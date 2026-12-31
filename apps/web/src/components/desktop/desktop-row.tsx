"use client";

import { cn } from "cn";
import { useDesktop, useWindowState } from "@/lib/desktop";
import { TabStrip } from "./tab-strip";

/**
 * The window's top row in the desktop app, which hides the system's title bar: the tabs, and an empty
 * part you move the window by. The system draws the window's buttons itself. On a Mac they stand at its
 * left, so the row leaves them room, except in full screen, where they hide. On Windows they stand at
 * its right, and the row ends where they start (`window-row`).
 * In a browser there is no row. Its 40 px are kept free by `data-desktop` in desktop.css.
 *
 * `tabs` is for the app's own pages. A page outside the app's frame, such as Welcome, gets the row bare.
 */
export function DesktopRow({ tabs = false }: { tabs?: boolean }) {
  const desktop = useDesktop();
  const state = useWindowState();
  if (!desktop) return null;
  // The first tab starts where the frame under the row starts, or right of the Mac's buttons.
  const lights = desktop.platform === "darwin" && !state.fullScreen;
  return (
    <header
      data-desktop-row={desktop.platform}
      data-lights={lights ? "" : undefined}
      className={cn("window-drag window-row fixed inset-x-0 top-0 z-40 flex h-(--desktop-row) items-center pr-2.5 select-none", lights ? "pl-[76px]" : "pl-12 max-md:pl-1")}
    >
      {tabs && <TabStrip />}
      {/* The empty rest of the row: you move the window by it, and a double-click on it is the system's own. */}
      <div className="min-w-12 flex-1 self-stretch" />
    </header>
  );
}
