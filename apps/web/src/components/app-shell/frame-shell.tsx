"use client";

import { AnimatePresence, motion, useAnimate, useReducedMotion } from "motion/react";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { cn } from "cn";
import { IssueUrl } from "@/components/error-details";
import { consumeWelcomeHandoff } from "@/components/reveal";
import { ScrollArea } from "@/components/ui/scroll-area";
import { TAKES_ROOM } from "@/hooks/use-reflow";
import { useResizeEdge } from "@/hooks/use-resize-edge";
import { GLIDE } from "@/lib/glide";
import { remember } from "@/lib/page-cookies";
import { FoldContext, PANEL_DEFAULT, PANEL_MAX, PANEL_MIN, useFold } from "./app-shell";
import type { You } from "./profile-menu";
import { Rail } from "./rail";
import { TopBar } from "./top-bar";
import { UpdateCard } from "./update-card";
import { UsageTracker } from "./usage-tracker";

export type RailWorkspace = { id: string; name: string };

/** Whether the page before this one showed the side panel. Null on the first page after a load, so a reload never plays a slide. */
let shownBefore: boolean | null = null;

/**
 * The rail, then the shell with the panel and the page. On a `stage` page, such as the 3D model, the
 * page gets the whole shell. Coming from another page by a link, the panel slides away, and going
 * back it slides in again. You can open it on the stage: it lies over the page instead of pushing
 * it aside, so the 3D model never moves. A reload shows it as you left it, with no motion. A page can become a
 * stage and stop being one while it shows (`useFrameStage`), and the panel glides the same way.
 * On a `menu` page, such as the settings, the panel is the way from page to page, so it always comes open.
 */
export function FrameShell({ panel, title, current, you, stage, menu = false, children }: { panel: ReactNode; title: string; current: RailWorkspace | null; you: You; stage?: { panelOpen: boolean }; menu?: boolean; children: ReactNode }) {
  const fold = useFold();
  const { width, setWidth, resetWidth } = fold;
  const [before] = useState(shownBefore);
  const [onStage, setStage] = useState(stage !== undefined);
  /** Whether the panel showed just before this page came, or before it became a stage or stopped being one. A new one plays the glide. */
  const [came, setCame] = useState({ shown: before });
  // A link into a stage page, such as "Open in 3D", always gives the whole stage. Only a reload
  // brings the panel back as you left it.
  const [laidOver, setLaidOver] = useState(before === null && (stage?.panelOpen ?? false));
  useEffect(() => {
    if (onStage && before !== null) remember("stagePanel", "shut");
  }, [onStage, before]);
  const [menuAway, setMenuAway] = useState(false);
  const folded = onStage ? !laidOver : menu ? menuAway : fold.folded;
  useEffect(() => {
    shownBefore = !folded;
  }, [folded]);
  const state = {
    ...fold,
    folded,
    // On a stage page, every panel button opens and closes the laid-over panel.
    ...(onStage && {
      toggle: () => {
        remember("stagePanel", laidOver ? "shut" : "open");
        setLaidOver(!laidOver);
      },
    }),
    ...(menu && { toggle: () => setMenuAway(!menuAway) }),
    setStage: (on: boolean) => {
      if (on === onStage) return;
      setCame({ shown: !folded });
      setStage(on);
      setLaidOver(false);
    },
  };
  const pathname = usePathname();
  // The drawer belongs to the page it was opened on, so moving to another page closes it.
  const [drawerPage, setDrawerPage] = useState<string | null>(null);
  const drawerOpen = drawerPage === pathname;

  const { dragging, edge } = useResizeEdge({ label: "Resize side panel", width, least: PANEL_MIN, most: PANEL_MAX, onWidth: setWidth, onReset: resetWidth });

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

  const aside = useRef<HTMLElement>(null);
  const main = useRef<HTMLElement>(null);
  // The page before showed the panel and this one doesn't, or the other way round, or this page just became a stage or
  // stopped being one: the panel glides there from where it was, and the page beside it moves along. Only `translate`
  // moves, the same property the folded panel is hidden with, so the graphics chip does it all.
  const glideThere = useEffectEvent(() => {
    const [panel, page] = [aside.current, main.current];
    if (came.shown === null || came.shown === !folded || reduceMotion || !panel || !page) return;
    const { transitionTimingFunction: easing } = getComputedStyle(panel);
    const glide = (element: HTMLElement, from: string, to: string) => element.animate({ translate: [from, to] }, { duration: 300, easing });
    const playing = folded ? [glide(panel, "0", "-100%")] : [glide(panel, "-100%", "0"), glide(page, `-${panel.offsetWidth}px`, "0")];
    return () => playing.forEach((moving) => moving.cancel());
  });
  useLayoutEffect(() => glideThere(), [came]);

  return (
    <IssueUrl value={you.issueUrl}>
    <FoldContext value={state}>
      {/* In the desktop app the window's top row stands above the frame, and the frame starts right under it. */}
      <div ref={frameScope} className={`grid h-[calc(100dvh-var(--desktop-row,0px))] grid-cols-[52px_minmax(0,1fr)] py-2.5 pr-2.5 desktop:pt-0 max-md:grid-cols-1 max-md:grid-rows-[auto_minmax(0,1fr)] max-md:p-0 ${dragging ? "select-none" : ""}`}>
        <Rail current={current} you={you} />
        <div className="shell-frame flex min-h-0 min-w-0">
        <div data-shell="" className="shell relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
          <aside
            ref={aside}
            aria-label="Side panel"
            // A folded panel is out of sight, so the keyboard and screen readers skip it too.
            inert={folded}
            aria-hidden={folded}
            {...(!onStage && TAKES_ROOM)}
            style={{ width: onStage || !folded ? width : 0 }}
            className={cn("shrink-0 overflow-hidden bg-panel max-md:hidden", GLIDE, onStage ? "absolute inset-y-0 left-0 z-30 transition-transform" : "relative transition-[width]", onStage && folded && "-translate-x-full", dragging && "transition-none")}
          >
            {/* The panel keeps its width and hangs on the right edge, so it slides out whole, line and all. */}
            <div style={{ width }} className="absolute inset-y-0 right-0 flex flex-col border-r">
              <PanelWithUsage panel={panel} />
            </div>
          </aside>
          {!folded && !onStage && (
            <div className="relative z-20 w-0 shrink-0 max-md:hidden">
              <div {...edge} className="pull-edge focus-ring absolute inset-y-0 -left-1.5 w-3" />
            </div>
          )}
          <ScrollArea viewportRef={main} viewport={<main data-arrives={before !== null ? "" : undefined} />} className="min-w-0 flex-1" viewportClassName="relative">
            <TopBar title={title} onMenu={() => setDrawerPage(pathname)} />
            {children}
          </ScrollArea>
        </div>
        </div>
      </div>

      <AnimatePresence>
        {drawerOpen && (
          <motion.div className="fixed inset-0 z-30 desktop:top-(--desktop-row) md:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <button type="button" aria-label="Close panel" className="absolute inset-0 bg-carbon/40" onClick={() => setDrawerPage(null)} />
            <motion.aside
              aria-label="Side panel"
              initial={{ x: -PANEL_DEFAULT - 16 }}
              animate={{ x: 0 }}
              exit={{ x: -PANEL_DEFAULT - 16 }}
              className="float absolute inset-y-2 left-2 w-[288px] overflow-hidden bg-panel"
            >
              <div className="flex h-full w-full min-w-[200px] flex-col">
                <PanelWithUsage panel={panel} />
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </FoldContext>
    </IssueUrl>
  );
}

/** The page's own panel, with the update notice and the usage tracker at its foot. */
function PanelWithUsage({ panel }: { panel: ReactNode }) {
  return (
    <>
      <div className="min-h-0 flex-1">{panel}</div>
      <UpdateCard />
      <UsageTracker />
    </>
  );
}
