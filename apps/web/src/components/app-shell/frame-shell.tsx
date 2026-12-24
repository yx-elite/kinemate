"use client";

import { t } from "@kinemate/words";
import { cn } from "cn";
import { AnimatePresence, motion, useAnimate, useReducedMotion } from "motion/react";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { IssueUrl } from "@/components/error-details";
import { consumeWelcomeHandoff, FLUID } from "@/components/reveal";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useResizeEdge } from "@/hooks/use-resize-edge";
import { workspaceHref } from "@/lib/hrefs";
import { remember } from "@/lib/page-cookies";
import { FoldContext, PANEL_DEFAULT, PANEL_MAX, PANEL_MIN, SIDE_SHUT, useFold } from "./app-shell";
import type { You } from "./profile-menu";
import { Sidebar, type SideWorkspace } from "./sidebar";
import { TopBar } from "./top-bar";
import { UpdateCard } from "./update-card";

/** Whether the page before this one showed the sidebar open. Null on the first page after a load, so a reload never plays a slide. */
let shownBefore: boolean | null = null;

/**
 * The sidebar, then the shell with the page. On a `stage` page, such as the 3D model, the sidebar is shut and the page
 * gets the whole shell. Coming from another page by a link it glides shut, and going back it opens again. You can open it
 * on the stage: it lies over the page instead of pushing it aside, so the 3D model never moves. A reload shows it as you
 * left it, with no motion. A page can become a stage and stop being one while it shows (`useFrameStage`), and the sidebar
 * glides the same way. On a `menu` page, such as the settings, its list is the way from page to page, so it always comes open.
 */
export function FrameShell({ panel, title, current, you, stage, menu = false, children }: { panel: ReactNode; title: string; current: SideWorkspace | null; you: You; stage?: { panelOpen: boolean }; menu?: boolean; children: ReactNode }) {
  const fold = useFold();
  const { width, setWidth, resetWidth } = fold;
  const [before] = useState(shownBefore);
  const [onStage, setStage] = useState(stage !== undefined);
  /** Whether the sidebar was open just before this page came, or before it became a stage or stopped being one. A new one plays the glide. */
  const [came, setCame] = useState({ shown: before });
  // A link into a stage page, such as "Open in 3D", always gives the whole stage. Only a reload
  // brings the sidebar back as you left it.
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
    covers: onStage && laidOver ? width - SIDE_SHUT : 0,
    // On a stage page, its button and its shortcut open and shut the one that lies over the page.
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

  const { dragging, edge } = useResizeEdge({ label: t("shell.sidePanel.resize"), width, least: PANEL_MIN, most: PANEL_MAX, onWidth: setWidth, onReset: resetWidth });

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
    const controls = animateFrame(element, { opacity: [0, 1], scale: [0.985, 1] }, { ...FLUID, duration: 0.36 });
    return () => {
      controls.stop();
      element.style.opacity = "";
      element.style.transform = "";
    };
  }, [animateFrame, frameScope, reduceMotion]);

  const side = useRef<HTMLElement>(null);
  // The page before had the sidebar open and this one has it shut, or the other way round, or this page just became a stage
  // or stopped being one. The sidebar then stands for a moment as it stood before, and glides from there like any other time.
  const glideThere = useEffectEvent(() => {
    const nav = side.current;
    if (came.shown === null || came.shown === !folded || !nav) return;
    const stand = (open: boolean) => {
      nav.toggleAttribute("data-open", open);
      nav.style.width = `${open && !onStage ? width : SIDE_SHUT}px`;
    };
    nav.dataset.still = "";
    stand(came.shown);
    // Read, so the browser takes it as where it starts from.
    nav.getBoundingClientRect();
    delete nav.dataset.still;
    stand(!folded);
  });
  useLayoutEffect(() => glideThere(), [came]);

  return (
    <IssueUrl value={you.issueUrl}>
      <FoldContext value={state}>
        {/* In the desktop app the window's top row stands above the frame, and the frame starts right under it. */}
        <div ref={frameScope} data-frame="" className={cn("grid h-[calc(100dvh-var(--desktop-row,0px))] grid-cols-[auto_minmax(0,1fr)] py-2.5 pr-2.5 desktop:pt-0 max-md:grid-cols-1 max-md:grid-rows-[auto_minmax(0,1fr)] max-md:p-0", dragging && "select-none")}>
          <Sidebar ref={side} current={current} you={you} panel={panel} over={onStage} within={pathname !== "/" && pathname !== (current && workspaceHref(current.id))} />
          <div className="shell-frame relative z-10 flex min-h-0 min-w-0">
            {!folded && !onStage && <div {...edge} className="pull-edge focus-ring absolute inset-y-4 -left-1.5 z-20 w-3 max-md:hidden" />}
            <div data-shell="" className="shell relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
              <ScrollArea viewport={<main data-arrives={before !== null ? "" : undefined} />} className="min-w-0 flex-1" viewportClassName="relative">
                <TopBar title={title} onMenu={() => setDrawerPage(pathname)} />
                {children}
              </ScrollArea>
            </div>
          </div>
        </div>

        <AnimatePresence>
          {drawerOpen && (
            <motion.div className="fixed inset-0 z-30 desktop:top-(--desktop-row) md:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <button type="button" aria-label={t("shell.sidePanel.close")} className="absolute inset-0 bg-carbon/40" onClick={() => setDrawerPage(null)} />
              <motion.aside
                aria-label={t("shell.sidePanel.name")}
                initial={{ x: -PANEL_DEFAULT - 16 }}
                animate={{ x: 0 }}
                exit={{ x: -PANEL_DEFAULT - 16 }}
                className="float absolute inset-y-2 left-2 flex w-[288px] flex-col overflow-hidden bg-app"
              >
                <div className="min-h-0 flex-1 pt-1">{panel}</div>
                <div className="px-2">
                  <UpdateCard />
                </div>
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>
      </FoldContext>
    </IssueUrl>
  );
}
