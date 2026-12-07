"use client";

import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { type ReactNode, useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Panel } from "./panel";
import { Rail } from "./rail";
import { TopBar } from "./top-bar";

const PANEL_WIDTH = 248;
const ease = [0.37, 0, 0.63, 1] as const;

/** The frame around every app screen: the rail, then one rounded shell with the panel and the page. */
export function AppShell({ children }: { children: ReactNode }) {
  const [folded, setFolded] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.25, ease }}>
      <TooltipProvider delay={400}>
        <div className="grid h-dvh grid-cols-[52px_minmax(0,1fr)] py-2.5 pr-2.5 max-md:grid-cols-1 max-md:grid-rows-[auto_minmax(0,1fr)] max-md:p-0">
          <Rail folded={folded} onFold={() => setFolded(!folded)} />
          <div className="flex min-h-0 overflow-hidden rounded-2xl border bg-shell max-md:rounded-none max-md:border-0">
            <motion.aside
              aria-label="Side panel"
              initial={false}
              animate={{ width: folded ? 0 : PANEL_WIDTH }}
              className="shrink-0 overflow-hidden border-r bg-panel max-md:hidden"
            >
              <Panel />
            </motion.aside>
            <main className="relative min-w-0 flex-1 overflow-auto">
              <TopBar onMenu={() => setDrawerOpen(true)} />
              {children}
            </main>
          </div>
        </div>

        <AnimatePresence>
          {drawerOpen && (
            <motion.div className="fixed inset-0 z-30 md:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <button type="button" aria-label="Close panel" className="absolute inset-0 bg-carbon/40" onClick={() => setDrawerOpen(false)} />
              <motion.aside
                aria-label="Side panel"
                initial={{ x: -PANEL_WIDTH }}
                animate={{ x: 0 }}
                exit={{ x: -PANEL_WIDTH }}
                className="absolute inset-y-0 left-0 border-r bg-panel"
              >
                <Panel onNavigate={() => setDrawerOpen(false)} />
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>
      </TooltipProvider>
    </MotionConfig>
  );
}
