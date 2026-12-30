"use client";

import { MotionConfig } from "motion/react";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, use, useEffect, useState } from "react";
import { CommandSearch } from "@/components/command-search";
import { DesktopRow } from "@/components/desktop/desktop-row";
import type { TabPlace } from "@/components/desktop/use-tabs";
import { GuideCard } from "@/components/guide/guide-card";
import { GuideDialog } from "@/components/guide/guide-dialog";
import { ShotMaker } from "@/components/machine/machine-shots";
import { LooksAtMachine } from "@/components/kinora-sign";
import { ProviderStatusProvider } from "@/components/provider/ai-status";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ShortcutsPanel } from "@/components/shortcuts-panel";
import { remember } from "@/lib/page-cookies";
import { useShortcut } from "@/lib/shortcuts";
import { clampSideWidth, keptSideWidth, SIDE_WIDTH } from "@/lib/side-width";

const ease = [0.37, 0, 0.63, 1] as const;

/** How wide the sidebar is while it is shut: one icon and the air round it. */
export const SIDE_SHUT = 52;
/** How long its width must rest before it is kept, in milliseconds. */
const KEEP_AFTER_MS = 150;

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
};

export const FoldContext = createContext<PanelState>({
  folded: false,
  toggle: () => {},
  width: SIDE_WIDTH.start,
  covers: 0,
  setWidth: () => {},
  resetWidth: () => {},
  openSearch: () => {},
});

/** Side panel fold and width state. Persists while you move between pages. */
export const useFold = () => use(FoldContext);

/** What every app screen shares. Each page draws its own `Frame`, with its own panel. `panelOpen` and `startWidth` are how you left the side panel; it starts away. */
export function AppShell({ panelOpen, startWidth, children }: { panelOpen: boolean; startWidth: number; children: ReactNode }) {
  const [folded, setFolded] = useState(!panelOpen);
  const [width, setRawWidth] = useState(startWidth);
  // Kept once you stop dragging, not at every step of the way.
  useEffect(() => {
    const timer = setTimeout(() => remember("panelWidth", keptSideWidth(width)), KEEP_AFTER_MS);
    return () => clearTimeout(timer);
  }, [width]);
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
        setWidth: (next) => setRawWidth(clampSideWidth(next)),
        resetWidth: () => setRawWidth(SIDE_WIDTH.start),
        openSearch: (newTab) => setSearch({ open: true, newTab }),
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
            <GuideCard />
            <GuideDialog />
            <ShotMaker />
            <LooksAtMachine />
            <Toaster position="bottom-right" />
          </ProviderStatusProvider>
        </TooltipProvider>
      </MotionConfig>
    </FoldContext>
  );
}
