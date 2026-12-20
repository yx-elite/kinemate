"use client";

import { cn } from "cn";
import { useDesktop, useWindowState } from "@/lib/desktop";
import { TabStrip } from "./tab-strip";
import { WindowButtons } from "./window-buttons";

/**
 * The window's top row in the desktop app, which hides the system's title bar: the tabs, an empty
 * part you move the window by, and on Windows the window's buttons. On a Mac the system's three
 * buttons stand at its left, so the row leaves them room, except in full screen, where they hide.
 * In a browser there is no row. Its 40 px are kept free by `data-desktop` in globals.css.
 *
 * `tabs` is for the app's own pages. A page outside the app's frame, such as Welcome, gets the row bare.
 */
export function DesktopRow({ tabs = false }: { tabs?: boolean }) {
  const desktop = useDesktop();
  const state = useWindowState();
  if (!desktop) return null;
  const mac = desktop.platform === "darwin";
  // The first tab starts where the frame under the row starts, or right of the Mac's buttons.
  const lights = mac && !state.fullScreen;
  return (
    <header
      data-desktop-row={desktop.platform}
      data-lights={lights ? "" : undefined}
      className={cn("window-drag fixed inset-x-0 top-0 z-40 flex h-(--desktop-row) items-center pr-2.5 select-none", lights ? "pl-[76px]" : "pl-12 max-md:pl-1")}
      // Windows maximises a window on a double-click on its title bar. A Mac does that itself.
      onDoubleClick={(event) => {
        if (!mac && (event.target === event.currentTarget || (event.target as Element).hasAttribute("data-window-grip"))) void desktop.window.toggleMaximise();
      }}
    >
      {tabs && <TabStrip />}
      {/* The empty rest of the row: you move the window by it. */}
      <div data-window-grip className="min-w-12 flex-1 self-stretch" />
      {!mac && <WindowButtons state={state} onMinimise={() => void desktop.window.minimise()} onToggleMaximise={() => void desktop.window.toggleMaximise()} onClose={() => void desktop.window.close()} />}
    </header>
  );
}
