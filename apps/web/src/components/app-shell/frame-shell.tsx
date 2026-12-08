"use client";

import { AnimatePresence, motion, useAnimate, useReducedMotion } from "motion/react";
import { usePathname } from "next/navigation";
import { type PointerEvent, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { consumeWelcomeHandoff } from "@/components/reveal";
import { PANEL_DEFAULT, PANEL_MAX, PANEL_MIN, useFold } from "./app-shell";
import type { You } from "./profile-menu";
import { Rail } from "./rail";
import { TopBar } from "./top-bar";

export type RailWorkspace = { id: string; name: string };

export function FrameShell({ panel, title, current, you, children }: { panel: ReactNode; title: string; current: RailWorkspace | null; you: You; children: ReactNode }) {
  const { folded, width, setWidth, resetWidth } = useFold();
  const pathname = usePathname();
  // The drawer belongs to the page it was opened on, so moving to another page closes it.
  const [drawerPage, setDrawerPage] = useState<string | null>(null);
  const drawerOpen = drawerPage === pathname;

  const [dragging, setDragging] = useState(false);
  const [hoverY, setHoverY] = useState<number | null>(null);
  const dragStart = useRef<{ x: number; width: number } | null>(null);

  const updateHoverY = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setHoverY(event.clientY - rect.top);
  };

  const onResizeStart = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { x: event.clientX, width };
    updateHoverY(event);
    setDragging(true);
  };

  const onResizeMove = (event: PointerEvent<HTMLDivElement>) => {
    updateHoverY(event);
    if (!dragStart.current) return;
    setWidth(dragStart.current.width + (event.clientX - dragStart.current.x));
  };

  const onResizeEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragStart.current) return;
    dragStart.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const active = dragging || hoverY !== null;
  const edgeHighlight =
    active && hoverY !== null
      ? {
          backgroundImage: `linear-gradient(to bottom, transparent ${hoverY - 100}px, color-mix(in oklab, var(--km-ink) ${dragging ? 85 : 50}%, transparent) ${hoverY}px, transparent ${hoverY + 100}px)`,
        }
      : undefined;

  const [frameScope, animateFrame] = useAnimate<HTMLDivElement>();
  const reduceMotion = useReducedMotion();
  const handoff = useRef<boolean | null>(null);

  // Plays once when arriving from /welcome; everyday page-to-page navigation stays instant.
  // The ref preserves the consumed flag across React StrictMode's dev double-invoke so the shell never stalls at opacity 0.
  useLayoutEffect(() => {
    if (reduceMotion) return;
    if (handoff.current === null) handoff.current = consumeWelcomeHandoff();
    if (!handoff.current) return;
    const element = frameScope.current;
    const controls = animateFrame(element, { opacity: [0, 1], scale: [0.985, 1] }, { duration: 0.36, ease: [0.22, 1, 0.36, 1] });
    return () => {
      controls.stop();
      element.style.opacity = "";
      element.style.transform = "";
    };
  }, [animateFrame, frameScope, reduceMotion]);

  return (
    <>
      <div ref={frameScope} className={`grid h-dvh grid-cols-[52px_minmax(0,1fr)] py-2.5 pr-2.5 max-md:grid-cols-1 max-md:grid-rows-[auto_minmax(0,1fr)] max-md:p-0 ${dragging ? "select-none" : ""}`}>
        <Rail current={current} you={you} />
        <div className="shell flex min-h-0 overflow-hidden">
          <motion.aside
            aria-label="Side panel"
            initial={false}
            animate={{ width: folded ? 0 : width }}
            transition={dragging ? { duration: 0 } : undefined}
            className="shrink-0 overflow-hidden border-r bg-panel max-md:hidden"
          >
            <div className="h-full w-full min-w-[200px]">{panel}</div>
          </motion.aside>
          {!folded && (
            <div className="relative z-20 w-0 shrink-0 max-md:hidden">
              <div
                role="separator"
                tabIndex={0}
                aria-orientation="vertical"
                aria-label="Resize side panel"
                aria-valuemin={PANEL_MIN}
                aria-valuemax={PANEL_MAX}
                aria-valuenow={width}
                title="Drag to resize · Double-click to reset"
                onPointerDown={onResizeStart}
                onPointerMove={onResizeMove}
                onPointerUp={onResizeEnd}
                onPointerCancel={onResizeEnd}
                onPointerLeave={() => {
                  if (!dragging) setHoverY(null);
                }}
                onDoubleClick={resetWidth}
                onKeyDown={(event) => {
                  if (event.key === "ArrowLeft") {
                    event.preventDefault();
                    setWidth(width - 16);
                  } else if (event.key === "ArrowRight") {
                    event.preventDefault();
                    setWidth(width + 16);
                  } else if (event.key === "Home") {
                    event.preventDefault();
                    resetWidth();
                  }
                }}
                className="focus-ring absolute inset-y-0 -left-1.5 w-3 cursor-col-resize"
              >
                <div
                  style={edgeHighlight}
                  className={`pointer-events-none absolute inset-y-0 left-1 w-[2px] transition-opacity duration-150 ${active ? "opacity-100" : "opacity-0"}`}
                />
              </div>
            </div>
          )}
          <main className="relative min-w-0 flex-1 overflow-auto">
            <TopBar title={title} onMenu={() => setDrawerPage(pathname)} />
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
              initial={{ x: -PANEL_DEFAULT - 16 }}
              animate={{ x: 0 }}
              exit={{ x: -PANEL_DEFAULT - 16 }}
              className="float absolute inset-y-2 left-2 w-[288px] overflow-hidden bg-panel"
            >
              <div className="h-full w-full min-w-[200px]">{panel}</div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
