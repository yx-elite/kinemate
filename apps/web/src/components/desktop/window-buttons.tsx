"use client";

import { t } from "@kinemate/words";
import { cn } from "cn";
import type { WindowState } from "@/lib/desktop";

type Props = { state: WindowState; onMinimise: () => void; onToggleMaximise: () => void; onClose: () => void };

// Each button also takes clicks above itself, up to the window's top edge, and the close button to the
// window's corner: a pointer thrown into the corner closes, as on every Windows window.
const button = "item window-hold relative grid h-7 w-9 shrink-0 place-items-center text-muted-foreground after:absolute after:inset-x-0 after:-top-1.5 after:bottom-0";
const quiet = "hover:text-foreground";

/**
 * The window's minimise, maximise and close buttons on Windows, where the app has no title bar of the
 * system's. On a Mac the system draws its own three buttons. The icons are drawn on whole pixels, so
 * their 1 px lines are sharp on a plain monitor.
 */
export function WindowButtons({ state, onMinimise, onToggleMaximise, onClose }: Props) {
  return (
    <div className="flex shrink-0 gap-0.5">
      <button type="button" aria-label={t("tabs.window.minimise")} onClick={onMinimise} className={cn(button, quiet)}>
        <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" shapeRendering="crispEdges">
          <path d="M0 5.5h10" stroke="currentColor" />
        </svg>
      </button>
      <button type="button" aria-label={t(state.maximised ? "tabs.window.restore" : "tabs.window.maximise")} onClick={onToggleMaximise} className={cn(button, quiet)}>
        <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" fill="none" shapeRendering="crispEdges">
          {state.maximised ? <path d="M0.5 2.5h7v7h-7zM2.5 2.5v-2h7v7h-2" stroke="currentColor" /> : <path d="M0.5 0.5h9v9h-9z" stroke="currentColor" />}
        </svg>
      </button>
      <button type="button" aria-label={t("common.close")} onClick={onClose} className={cn(button, "window-close after:-right-2.5")}>
        <svg aria-hidden width="10" height="10" viewBox="0 0 10 10">
          <path d="M0.5 0.5l9 9M9.5 0.5l-9 9" stroke="currentColor" strokeWidth="1.1" />
        </svg>
      </button>
    </div>
  );
}
