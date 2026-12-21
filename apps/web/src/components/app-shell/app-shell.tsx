"use client";

import { MotionConfig } from "motion/react";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, use, useState } from "react";
import { CommandSearch } from "@/components/command-search";
import { DesktopRow } from "@/components/desktop/desktop-row";
import { ProviderStatusProvider } from "@/components/provider/ai-status";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ShortcutsPanel } from "@/components/shortcuts-panel";
import { useShortcut } from "@/lib/shortcuts";

const ease = [0.37, 0, 0.63, 1] as const;

export const PANEL_DEFAULT = 288;
export const PANEL_MIN = 200;
export const PANEL_MAX = 420;

type PanelState = {
  folded: boolean;
  toggle: () => void;
  width: number;
  setWidth: (width: number) => void;
  resetWidth: () => void;
  openSearch: () => void;
};

const clampWidth = (width: number) => Math.min(PANEL_MAX, Math.max(PANEL_MIN, Math.round(width)));

export const FoldContext = createContext<PanelState>({
  folded: false,
  toggle: () => {},
  width: PANEL_DEFAULT,
  setWidth: () => {},
  resetWidth: () => {},
  openSearch: () => {},
});

/** Side panel fold and width state. Persists while you move between pages. */
export const useFold = () => use(FoldContext);

/** What every app screen shares. Each page draws its own `Frame`, with its own panel. */
export function AppShell({ children }: { children: ReactNode }) {
  const [folded, setFolded] = useState(false);
  const [width, setRawWidth] = useState(PANEL_DEFAULT);
  const [searchOpen, setSearchOpen] = useState(false);
  const router = useRouter();
  useShortcut("settings", () => router.push("/settings"));
  return (
    <FoldContext
      value={{
        folded,
        toggle: () => setFolded((prev) => !prev),
        width,
        setWidth: (next) => setRawWidth(clampWidth(next)),
        resetWidth: () => setRawWidth(PANEL_DEFAULT),
        openSearch: () => setSearchOpen(true),
      }}
    >
      <MotionConfig reducedMotion="user" transition={{ duration: 0.25, ease }}>
        <TooltipProvider delay={400}>
          <ProviderStatusProvider>
            {/* The desktop app's top row with its tabs. It lives here, above the pages, so its raised tab slides while the page under it swaps. */}
            <DesktopRow tabs />
            {children}
            <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} />
            <ShortcutsPanel />
            <Toaster position="bottom-right" />
          </ProviderStatusProvider>
        </TooltipProvider>
      </MotionConfig>
    </FoldContext>
  );
}
