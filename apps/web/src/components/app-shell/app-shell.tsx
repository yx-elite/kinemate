"use client";

import { MotionConfig } from "motion/react";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, use, useLayoutEffect, useState } from "react";
import { CommandSearch } from "@/components/command-search";
import { DesktopRow } from "@/components/desktop/desktop-row";
import type { TabPlace } from "@/components/desktop/use-tabs";
import { ShotMaker } from "@/components/machine/machine-shots";
import { ProviderStatusProvider } from "@/components/provider/ai-status";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ShortcutsPanel } from "@/components/shortcuts-panel";
import { remember } from "@/lib/page-cookies";
import { useShortcut } from "@/lib/shortcuts";

const ease = [0.37, 0, 0.63, 1] as const;

/** How wide the sidebar is while it is shut: one icon and the air round it. */
export const SIDE_SHUT = 52;
export const PANEL_DEFAULT = 240;
export const PANEL_MIN = 200;
export const PANEL_MAX = 420;

type PanelState = {
  folded: boolean;
  toggle: () => void;
  width: number;
  /** How much of a 3D stage the open sidebar covers, in pixels. Zero while it is shut, and beside a page that gives way. */
  covers: number;
  setWidth: (width: number) => void;
  resetWidth: () => void;
  /** Opens Search, or with `newTab` its list of modules, to open one in a new tab there. */
  openSearch: (newTab?: TabPlace) => void;
  /** Tells the frame whether the page is a 3D stage now: see `useFrameStage`. */
  setStage: (on: boolean) => void;
};

const clampWidth = (width: number) => Math.min(PANEL_MAX, Math.max(PANEL_MIN, Math.round(width)));

export const FoldContext = createContext<PanelState>({
  folded: false,
  toggle: () => {},
  width: PANEL_DEFAULT,
  covers: 0,
  setWidth: () => {},
  resetWidth: () => {},
  openSearch: () => {},
  setStage: () => {},
});

/** Side panel fold and width state. Persists while you move between pages. */
export const useFold = () => use(FoldContext);

/**
 * For a page that is a 3D stage only at times, such as a workspace in its Showroom: the side panel glides away while it is
 * `on`, and back after. The page tells `Frame` too, so the first HTML is right.
 */
export function useFrameStage(on: boolean) {
  const { setStage } = useFold();
  useLayoutEffect(() => setStage(on), [on]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** What every app screen shares. Each page draws its own `Frame`, with its own panel. `panelOpen` is how you left the side panel; it starts away. */
export function AppShell({ panelOpen, children }: { panelOpen: boolean; children: ReactNode }) {
  const [folded, setFolded] = useState(!panelOpen);
  const [width, setRawWidth] = useState(PANEL_DEFAULT);
  const [search, setSearch] = useState<{ open: boolean; newTab?: TabPlace }>({ open: false });
  const router = useRouter();
  useShortcut("settings", () => router.push("/settings"));
  return (
    <FoldContext
      value={{
        folded,
        toggle: () => {
          remember("panel", folded ? "open" : "shut");
          setFolded(!folded);
        },
        width,
        covers: 0,
        setWidth: (next) => setRawWidth(clampWidth(next)),
        resetWidth: () => setRawWidth(PANEL_DEFAULT),
        openSearch: (newTab) => setSearch({ open: true, newTab }),
        setStage: () => {},
      }}
    >
      <MotionConfig reducedMotion="user" transition={{ duration: 0.25, ease }}>
        <TooltipProvider delay={400}>
          <ProviderStatusProvider>
            {/* The desktop app's top row with its tabs. It lives here, above the pages, so its raised tab slides while the page under it swaps. */}
            <DesktopRow tabs />
            {children}
            {/* It keeps what it is for until it has faded out. */}
            <CommandSearch open={search.open} newTab={search.newTab} onOpenChange={(open) => setSearch((was) => (open ? { open } : { ...was, open }))} />
            <ShortcutsPanel />
            <ShotMaker />
            <Toaster position="bottom-right" />
          </ProviderStatusProvider>
        </TooltipProvider>
      </MotionConfig>
    </FoldContext>
  );
}
