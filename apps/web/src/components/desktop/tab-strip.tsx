"use client";

import { SearchIndex } from "@kinemate/schema";
import { ChevronDown, Home, Plus, X } from "lucide-react";
import { AnimatePresence, motion, Reorder } from "motion/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type CSSProperties, cloneElement, isValidElement, Suspense, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import { useIconHover } from "@/components/animated-icon";
import { HomeIcon } from "@/components/icons/home";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { useThumb } from "@/hooks/use-thumb";
import { api } from "@/lib/api";
import { coverFallback, coverOf } from "@/lib/cover";
import { onNamesChanged } from "@/lib/module-signals";
import { useShortcut } from "@/lib/shortcuts";
import { afterClose, closeTab, followDisk, type ModuleTab, orderTabs, tabKey, tabOf } from "@/lib/tabs";
import { changeTabs, useTabs, visitPage } from "./use-tabs";

/** The Home tab's width, and the room round the tabs inside the strip, for a focus ring. */
const HOME_WIDTH = 34;
const PAD = 4;
/** A module's tab: this wide while there is room, then slimmer down to `least`, then the strip scrolls. */
const TAB = { width: 184, least: 104 };
/** How far the strip fades out at its right while more tabs are past it. */
const FADE = 32;
/** How often the tabs check that their modules are still there and still have their names. */
const FOLLOW_EVERY = 30_000;
const SOFT = { duration: 0.3, ease: [0.23, 1, 0.32, 1] as const };

const iconButton = "item window-hold grid size-7 shrink-0 place-items-center text-muted-foreground hover:text-foreground";

/** Remembers the page each tab shows. Apart from the tabs, because reading the address's "?" part makes Next.js wait for it. */
function TrackPage() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const href = search ? `${pathname}?${search}` : pathname;
  useEffect(() => visitPage(href), [href]);
  return null;
}

/** A workspace's cover as a small chip, the same colours as its card on Home. */
function Cover({ workspace }: { workspace: string }) {
  const image = useMemo(() => coverFallback(coverOf(workspace)), [workspace]);
  return <span aria-hidden className="tab-cover size-3.5 shrink-0 dark:brightness-82 dark:saturate-90" style={{ backgroundImage: image }} />;
}

type TabProps = { tab: ModuleTab; on: boolean; flat: boolean; held: boolean; onShow: () => void; onClose: () => void; onHold: (held: boolean) => void };

/** One module's tab. Its raised look is the thumb's, so it slides: the tab only carries the words. In your hand it is raised itself. */
function ModuleTabItem({ tab, on, flat, held, onShow, onClose, onHold }: TabProps) {
  // A drag ends in a click on whatever is under the pointer: that click neither shows nor closes the tab.
  const dragged = useRef(false);
  const unlessDragged = (run: () => void) => () => {
    if (!dragged.current) run();
  };
  const lifted = held ? { backgroundColor: "var(--fill-raised)", backgroundImage: "var(--sheen-raised)", boxShadow: "var(--shadow-raised)", color: "var(--km-ink)", zIndex: 1 } : null;
  return (
    <Reorder.Item
      as="div"
      value={tabKey(tab)}
      data-key={tabKey(tab)}
      role="tab"
      tabIndex={0}
      aria-selected={on}
      aria-label={`${tab.name}, ${tab.workspaceName}`}
      data-checked={on ? "" : undefined}
      onPointerDown={() => (dragged.current = false)}
      onClick={unlessDragged(onShow)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        onShow();
      }}
      // The middle button closes, as in a browser. Windows would start its round scroll pointer on it.
      onMouseDown={(event) => event.button === 1 && event.preventDefault()}
      onAuxClick={(event) => event.button === 1 && onClose()}
      onDragStart={() => {
        dragged.current = true;
        onHold(true);
      }}
      onDragEnd={() => onHold(false)}
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.15 } }}
      transition={SOFT}
      style={{ width: TAB.width, flex: "0 1 auto", minWidth: TAB.least, ...lifted }}
      className={cn("item group window-hold relative flex h-7 items-center gap-1.5 pr-1.5 pl-2 text-[13px]", flat && !held && "segment-flat", on ? "font-medium" : "text-muted-foreground hover:text-foreground")}
    >
      <Tooltip>
        <TooltipTrigger render={<span className="flex min-w-0 flex-1 items-center gap-1.5 self-stretch" />}>
          <Cover workspace={tab.workspace} />
          <span className="min-w-0 flex-1 truncate">{tab.name}</span>
        </TooltipTrigger>
        <TooltipContent side="bottom">{tab.workspaceName}</TooltipContent>
      </Tooltip>
      <button
        type="button"
        tabIndex={-1}
        aria-label={`Close ${tab.name}`}
        onClick={(event) => {
          event.stopPropagation();
          unlessDragged(onClose)();
        }}
        className={cn("tab-x grid size-4 shrink-0 place-items-center text-muted-foreground hover:text-foreground", !on && "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100")}
      >
        <X className="size-3" />
      </button>
    </Reorder.Item>
  );
}

/**
 * The tabs of the desktop app's top row. Home is first and stays: it has no close button, never moves
 * and stays in sight while the others scroll. Every other tab is one module, with its workspace's
 * cover. The tab that shows follows from the page's address, so every link works as before: a link to
 * a module shows its tab, and a link to anything else shows Home.
 *
 * The raised look slides from tab to tab (`useThumb`); the page under the row swaps at once.
 */
export function TabStrip() {
  const router = useRouter();
  const pathname = usePathname();
  const state = useTabs();
  const keys = useMemo(() => state.tabs.map(tabKey), [state.tabs]);

  // The tab you clicked is raised at once, while its page is still on its way.
  const [going, setGoing] = useState<string | null | undefined>();
  const [seen, setSeen] = useState(pathname);
  if (seen !== pathname) {
    setSeen(pathname);
    setGoing(undefined);
  }
  const here = tabOf(pathname);
  const wanted = going === undefined ? here : going;
  const active = wanted !== null && keys.includes(wanted) ? wanted : null;

  const go = (key: string | null, href: string) => {
    setGoing(key);
    router.push(href);
  };
  const show = (key: string | null) => {
    if (key === active) return;
    go(key, state.tabs.find((tab) => tabKey(tab) === key)?.href ?? state.home);
  };
  // The tabs you closed, the last one last, for as long as the window is open.
  const closed = useRef<ModuleTab[]>([]);
  const close = (key: string) => {
    const tab = state.tabs.find((other) => tabKey(other) === key);
    if (tab) closed.current.push(tab);
    if (key === active) go(tabOf(afterClose(state, key)), afterClose(state, key));
    changeTabs((kept) => closeTab(kept, key));
  };
  // Opening the module's page opens its tab again (`OpenTab`). A tab that is open again by now is skipped.
  const reopen = () => {
    let tab = closed.current.pop();
    while (tab && keys.includes(tabKey(tab))) tab = closed.current.pop();
    if (tab) go(tabKey(tab), tab.href);
  };
  useShortcut("reopenTab", reopen);

  // Ctrl+W or ⌘W closes the module's tab, Ctrl+Tab goes to the next tab, and Ctrl or ⌘ with 1 to 9 picks one: 9 is the last.
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    const order = [null, ...keys];
    const key = event.key.toLowerCase();
    if (key === "w") {
      if (active !== null) close(active);
    } else if (key === "tab") show(order[(order.indexOf(active) + (event.shiftKey ? -1 : 1) + order.length) % order.length]);
    else if (/^[1-9]$/.test(key)) {
      const at = key === "9" ? order.length - 1 : Number(key) - 1;
      if (at < order.length) show(order[at]);
    } else return;
    event.preventDefault();
  });
  useEffect(() => {
    const hear = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", hear);
    return () => window.removeEventListener("keydown", hear);
  }, []);

  // A module renamed or deleted, here or by a teammate: its tab follows. A tab opened while the answer was on its way stays.
  const follow = async () => {
    if (keys.length === 0) return;
    const { workspaces } = await api.get("search", SearchIndex);
    changeTabs((kept) => followDisk(kept, workspaces, keys));
  };
  const followNow = useEffectEvent(() => void follow().catch(() => undefined));
  useReadWhileShown(() => follow().catch(() => undefined), FOLLOW_EVERY);
  useEffect(() => onNamesChanged(() => followNow()), []);
  useEffect(() => followNow(), [pathname]);

  const [held, setHeld] = useState<string | null>(null);
  const order = keys.join();
  const { track, thumb, placed } = useThumb<HTMLDivElement>('[role="tab"][data-checked]', [active, order]);

  // The strip scrolls by the wheel only, never by itself, so everything that follows the scroll is drawn in the same picture.
  const [more, setMore] = useState({ left: false, right: false });
  const follows = useEffectEvent(() => {
    const strip = track.current;
    if (!strip) return;
    const scrolled = strip.scrollLeft;
    strip.style.setProperty("--tabs-scroll", `${scrolled}px`);
    // A raised tab that scrolls under Home is cut at Home's edge, with its thumb.
    const tab = strip.querySelector<HTMLElement>("[data-key][data-checked]");
    const cut = tab ? scrolled + PAD + HOME_WIDTH - tab.offsetLeft : 0;
    strip.style.setProperty("--thumb-cut", cut > 0 ? `${cut}px` : "-12px");
    const next = { left: scrolled > 0, right: scrolled + strip.clientWidth < strip.scrollWidth - 1 };
    setMore((was) => (was.left === next.left && was.right === next.right ? was : next));
  });
  // The tab that shows is always in sight: clear of Home on its left, and of the fade on its right.
  const showActive = useEffectEvent(() => {
    const strip = track.current;
    const tab = strip?.querySelector<HTMLElement>("[data-key][data-checked]");
    if (strip && tab) {
      const [least, most] = [tab.offsetLeft + tab.offsetWidth + FADE - strip.clientWidth, tab.offsetLeft - HOME_WIDTH - 2 * PAD];
      if (strip.scrollLeft > most) strip.scrollTo({ left: most });
      else if (strip.scrollLeft < least) strip.scrollTo({ left: least });
    }
    follows();
  });
  useLayoutEffect(() => {
    const strip = track.current;
    if (!strip) return;
    // A narrower window keeps the chosen tab in sight too; only your own scrolling may leave it.
    const watch = new ResizeObserver(() => showActive());
    watch.observe(strip);
    for (const child of strip.children) watch.observe(child);
    const hear = () => follows();
    strip.addEventListener("scroll", hear);
    return () => {
      watch.disconnect();
      strip.removeEventListener("scroll", hear);
    };
  }, [track]);
  useLayoutEffect(() => showActive(), [track, active, order]);
  const wheeled = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(wheeled.current), []);

  // The thumb lies in the strip and scrolls with the tabs. Under Home, which stays, it stays too.
  const raised = isValidElement<{ style: CSSProperties }>(thumb)
    ? cloneElement(thumb, {
        style: {
          ...thumb.props.style,
          clipPath: "inset(-12px -12px -12px var(--thumb-cut, -12px))",
          ...(active === null && { transform: thumb.props.style.transform?.replace(/\(.*?,/, `(calc(var(--tabs-scroll, 0px) + ${PAD}px),`) }),
        },
      })
    : null;

  const { ref: homeIcon, hover: homeHover } = useIconHover();
  const flat = placed && held === null;
  return (
    <>
      <Suspense>
        <TrackPage />
      </Suspense>
      <motion.div
        ref={track}
        layoutScroll
        role="tablist"
        aria-label="Open tabs"
        data-more-left={more.left ? "" : undefined}
        data-more-right={more.right ? "" : undefined}
        onWheel={(event) => {
          const strip = event.currentTarget;
          strip.scrollBy({ left: Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY });
          // While the wheel turns, the thumb under Home keeps its place with no glide.
          strip.setAttribute("data-wheel", "");
          clearTimeout(wheeled.current);
          wheeled.current = setTimeout(() => strip.removeAttribute("data-wheel"), 150);
        }}
        style={{ paddingLeft: PAD, maskImage: more.right ? `linear-gradient(to right, black calc(100% - ${FADE}px), transparent)` : undefined }}
        className="window-hold relative isolate flex h-full min-w-0 items-center overflow-hidden data-wheel:*:data-thumb:transition-none"
      >
        {/* While a tab is in your hand the thumb steps back, and the tab that shows wears the raised look itself. */}
        {held === null && raised}
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                role="tab"
                aria-selected={active === null}
                aria-label="Home"
                data-checked={active === null ? "" : undefined}
                onClick={() => (active === null ? go(null, "/") : show(null))}
                style={{ left: 0, width: HOME_WIDTH }}
                className={cn("item sticky z-10 grid h-7 shrink-0 place-items-center", flat && "segment-flat", active !== null && "text-muted-foreground hover:text-foreground")}
                {...homeHover}
              />
            }
          >
            <HomeIcon ref={homeIcon} size={14} />
          </TooltipTrigger>
          <TooltipContent side="bottom">Home</TooltipContent>
        </Tooltip>
        <Reorder.Group
          as="div"
          axis="x"
          values={keys}
          onReorder={(next) => changeTabs((kept) => orderTabs(kept, next as string[]))}
          // The tabs slim down to their least width before the strip scrolls. They fade out as they scroll under Home.
          style={{ paddingInline: PAD, minWidth: keys.length * (TAB.least + 2) + 2 * PAD - 2, maskImage: "linear-gradient(to right, transparent calc(var(--tabs-scroll, 0px) - 8px), black calc(var(--tabs-scroll, 0px) + 4px))" }}
          className="flex h-full shrink items-center gap-0.5"
        >
          <AnimatePresence initial={false} mode="popLayout">
            {state.tabs.map((tab) => {
              const key = tabKey(tab);
              return <ModuleTabItem key={key} tab={tab} on={key === active} flat={flat} held={key === held} onShow={() => show(key)} onClose={() => close(key)} onHold={(now) => setHeld(now ? key : null)} />;
            })}
          </AnimatePresence>
        </Reorder.Group>
      </motion.div>
      <Tooltip>
        <TooltipTrigger render={<motion.button layout="position" transition={SOFT} type="button" aria-label="New tab" onClick={() => go(null, "/")} className={iconButton} />}>
          <Plus className="size-[15px]" />
        </TooltipTrigger>
        <TooltipContent side="bottom">New tab: pick a module on Home</TooltipContent>
      </Tooltip>
      {(more.left || more.right) && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<button type="button" aria-label="All tabs" className={iconButton} />}>
            <ChevronDown className="size-[15px]" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto max-w-80 min-w-56">
            <DropdownMenuItem aria-current={active === null ? "true" : undefined} onClick={() => show(null)}>
              <Home />
              Home
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {state.tabs.map((tab) => (
              <DropdownMenuItem key={tabKey(tab)} aria-current={tabKey(tab) === active ? "true" : undefined} onClick={() => show(tabKey(tab))}>
                <Cover workspace={tab.workspace} />
                <span className="min-w-0 truncate">{tab.name}</span>
                <span className="ml-auto max-w-32 shrink-0 truncate pl-6 text-xs text-muted-foreground">{tab.workspaceName}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  );
}
