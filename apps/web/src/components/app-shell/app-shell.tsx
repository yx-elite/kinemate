"use client";

import { MotionConfig } from "motion/react";
import { createContext, type ReactNode, use, useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

const ease = [0.37, 0, 0.63, 1] as const;

type Fold = { folded: boolean; toggle: () => void };
const FoldContext = createContext<Fold>({ folded: false, toggle: () => {} });

/** Whether the side panel is folded away. It stays the same while you move between pages. */
export const useFold = () => use(FoldContext);

/** What every app screen shares. Each page draws its own `Frame`, with its own panel and breadcrumbs. */
export function AppShell({ children }: { children: ReactNode }) {
  const [folded, setFolded] = useState(false);
  return (
    <FoldContext value={{ folded, toggle: () => setFolded(!folded) }}>
      <MotionConfig reducedMotion="user" transition={{ duration: 0.25, ease }}>
        <TooltipProvider delay={400}>
          {children}
          <Toaster position="bottom-right" />
        </TooltipProvider>
      </MotionConfig>
    </FoldContext>
  );
}
