"use client";

import { AnimatePresence, motion } from "motion/react";
import { usePathname } from "next/navigation";
import { type ReactNode, useState } from "react";
import { useFold } from "./app-shell";
import { Rail } from "./rail";
import { TopBar } from "./top-bar";

export type Crumb = { label: string; href?: string };
export type RailWorkspace = { id: string; name: string };

const PANEL_WIDTH = 248;

export function FrameShell({ panel, crumbs, current, children }: { panel: ReactNode; crumbs: Crumb[]; current: RailWorkspace | null; children: ReactNode }) {
  const { folded } = useFold();
  const pathname = usePathname();
  // The drawer belongs to the page it was opened on, so moving to another page closes it.
  const [drawerPage, setDrawerPage] = useState<string | null>(null);
  const drawerOpen = drawerPage === pathname;

  return (
    <>
      <div className="grid h-dvh grid-cols-[52px_minmax(0,1fr)] py-2.5 pr-2.5 max-md:grid-cols-1 max-md:grid-rows-[auto_minmax(0,1fr)] max-md:p-0">
        <Rail current={current} />
        <div className="flex min-h-0 overflow-hidden rounded-2xl border bg-shell max-md:rounded-none max-md:border-0">
          <motion.aside
            aria-label="Side panel"
            initial={false}
            animate={{ width: folded ? 0 : PANEL_WIDTH }}
            className="shrink-0 overflow-hidden border-r bg-panel max-md:hidden"
          >
            {panel}
          </motion.aside>
          <main className="relative min-w-0 flex-1 overflow-auto">
            <TopBar crumbs={crumbs} onMenu={() => setDrawerPage(pathname)} />
            {children}
          </main>
        </div>
      </div>

      <AnimatePresence>
        {drawerOpen && (
          <motion.div className="fixed inset-0 z-30 md:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <button type="button" aria-label="Close panel" className="absolute inset-0 bg-carbon/40" onClick={() => setDrawerPage(null)} />
            <motion.aside
              aria-label="Side panel"
              initial={{ x: -PANEL_WIDTH }}
              animate={{ x: 0 }}
              exit={{ x: -PANEL_WIDTH }}
              className="absolute inset-y-0 left-0 border-r bg-panel"
            >
              {panel}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
