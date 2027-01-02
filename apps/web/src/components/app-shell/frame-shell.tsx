"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { useAnimate, useReducedMotion } from "motion/react";
import { usePathname, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { IssueUrl } from "@/components/error-details";
import { consumeWelcomeHandoff, FLUID } from "@/components/reveal";
import { Dialog, DialogClose, DialogOverlay, DialogPortal } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { usePhone } from "@/hooks/use-phone";
import { useResizeEdge } from "@/hooks/use-resize-edge";
import { designHref, workspaceHref } from "@/lib/hrefs";
import { remember } from "@/lib/page-cookies";
import { SIDE_WIDTH } from "@/lib/side-width";
import { FoldContext, SIDE_SHUT, useFold } from "./app-shell";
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
 * left it, with no motion. On a `menu` page, such as the settings, its list is the way from page to page, so it always comes open.
 */
export function FrameShell({ panel, title, current, you, designs, stage, menu = false, children }: { panel: ReactNode; title: string; current: SideWorkspace | null; you: You; designs: boolean; stage?: { panelOpen: boolean }; menu?: boolean; children: ReactNode }) {
  const fold = useFold();
  const { width, setWidth, resetWidth } = fold;
  const [before] = useState(shownBefore);
  const onStage = stage !== undefined;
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
  };
  const pathname = usePathname();
  const phone = usePhone();
  // The pages of a module differ only in the end of their address.
  const address = `${pathname}?${useSearchParams()}`;
  /** The address of the page the drawer was opened on. Another page closes it for good, and so does a window made wider. */
  const [drawerPage, setDrawerPage] = useState<string | null>(null);
  if (drawerPage !== null && !(phone && drawerPage === address)) setDrawerPage(null);
  const drawer = useRef<HTMLDivElement>(null);

  const { dragging, edge } = useResizeEdge({ label: t("shell.sidePanel.resize"), width, least: SIDE_WIDTH.least, most: SIDE_WIDTH.most, onWidth: setWidth, onReset: resetWidth });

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
  // The page before had the sidebar open and this one has it shut, or the other way round. The sidebar then stands for a moment as it stood before, and glides from there like any other time.
  const glideThere = useEffectEvent(() => {
    const nav = side.current;
    if (before === null || before === !folded || !nav) return;
    const stand = (open: boolean) => {
      nav.toggleAttribute("data-open", open);
      nav.style.width = `${open && !onStage ? width : SIDE_SHUT}px`;
    };
    nav.dataset.still = "";
    stand(before);
    // Read, so the browser takes it as where it starts from.
    nav.getBoundingClientRect();
    delete nav.dataset.still;
    stand(!folded);
  });
  useLayoutEffect(() => glideThere(), []);

  return (
    <IssueUrl value={you.issueUrl}>
      <FoldContext value={state}>
        {/* In the desktop app the window's top row stands above the frame, and the frame starts right under it. */}
        <div ref={frameScope} data-frame="" className={cn("grid h-[calc(100dvh-var(--desktop-row,0px))] grid-cols-[auto_minmax(0,1fr)] py-2.5 pr-2.5 desktop:pt-0 max-md:grid-cols-1 max-md:grid-rows-[auto_minmax(0,1fr)] max-md:p-0", dragging && "select-none")}>
          <Sidebar ref={side} current={current} you={you} designs={designs} panel={panel} over={onStage} within={pathname !== "/" && pathname !== "/library" && pathname !== designHref() && pathname !== (current && workspaceHref(current.id))} />
          <div className="shell-frame relative z-10 flex min-h-0 min-w-0">
            {!folded && !onStage && <div {...edge} className="pull-edge focus-ring absolute inset-y-4 -left-1.5 z-20 w-3 max-md:hidden" />}
            <div data-shell="" className="shell relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
              <ScrollArea viewport={<main data-arrives={before !== null ? "" : undefined} />} className="min-w-0 flex-1" viewportClassName="relative">
                <TopBar title={title} onMenu={() => setDrawerPage(address)} />
                {children}
              </ScrollArea>
            </div>
          </div>
        </div>

        {/* A dialog, so Escape closes it and focus stays inside while it is open. */}
        <Dialog open={drawerPage !== null} onOpenChange={(open) => !open && setDrawerPage(null)}>
          <DialogPortal>
            <DialogOverlay className="desktop:top-(--desktop-row)" />
            <DialogPrimitive.Popup
              ref={drawer}
              // On the drawer itself, so no row looks chosen. Tab goes to the first one.
              initialFocus={drawer}
              aria-label={t("shell.sidePanel.name")}
              className="float fixed inset-y-2 left-2 z-50 flex w-[288px] flex-col overflow-hidden bg-app outline-none transition-transform duration-300 ease-(--ease-fluid) data-ending-style:-translate-x-[304px] data-starting-style:-translate-x-[304px] motion-reduce:transition-none desktop:top-[calc(var(--desktop-row)+8px)]"
            >
              <div className="min-h-0 flex-1 pt-1">{panel}</div>
              <div className="px-2">
                <UpdateCard />
              </div>
              {/* For a screen reader on a phone, which has no Escape. */}
              <DialogClose tabIndex={-1} className="sr-only">{t("shell.sidePanel.close")}</DialogClose>
            </DialogPrimitive.Popup>
          </DialogPortal>
        </Dialog>
      </FoldContext>
    </IssueUrl>
  );
}
