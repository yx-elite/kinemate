"use client";

import { TabWorkspaces } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { ChevronDown, Plus } from "lucide-react";
import { AnimatePresence, motion, Reorder } from "motion/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type RefObject, Suspense, useEffect, useEffectEvent, useLayoutEffect, useMemo, useState } from "react";
import { useFold } from "@/components/app-shell/app-shell";
import { SignSlot, useKinoraSigns } from "@/components/kinora-sign";
import { type MenuAnchor, PartMenu } from "@/components/model/part-menu";
import { FLUID } from "@/components/reveal";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { useThumb } from "@/hooks/use-thumb";
import { useWindowKeys } from "@/hooks/use-window-keys";
import { api } from "@/lib/api";
import { modulePageOf } from "@/lib/hrefs";
import { onNamesChanged } from "@/lib/module-signals";
import { useShortcut } from "@/lib/shortcuts";
import { afterClose, changeGroup, closeTabs, followDisk, type ModuleTab, moveItem, openTab, type StripItem, stripOf, tabKey, tabOf } from "@/lib/tabs";
import { GroupItem, PAGE_ICONS, TabItem } from "./tab-item";
import { groupMenu, type TabActions, tabMenu } from "./tab-menu";
import { changeTabs, useTabs, visitPage } from "./use-tabs";

/** The room round the tabs inside the strip, for a focus ring. */
const PAD = 4;
/** How far the strip fades out at a side while more tabs are past it. */
const FADE = 32;
/** How often the tabs check that their modules are still there and still have their names. */
const FOLLOW_EVERY = 30_000;

/** Finds what stands in the row by its key, so never a tab that is on its way out. */
const byKey = (key: string) => `[data-key=${JSON.stringify(key)}]`;

const iconButton = "item window-hold grid size-7 shrink-0 place-items-center text-muted-foreground hover:text-foreground";

/** Remembers the page each tab shows. Apart from the tabs, because reading the address's "?" part makes Next.js wait for it. */
function TrackPage() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const href = search ? `${pathname}?${search}` : pathname;
  useEffect(() => visitPage(href), [href]);
  return null;
}

/** The sunken ground under each group, from its name to its last tab. It is measured, not drawn round them, so a tab you drag in or out stays the same element. */
function useGrounds(strip: RefObject<HTMLElement | null>, items: readonly StripItem[], held: string | null) {
  const [grounds, setGrounds] = useState<{ id: string; left: number; width: number }[]>([]);
  // From which element to which each group goes: this and the elements' sizes are all that move a ground.
  const spans = items.flatMap((item, at) => {
    // A group in your hand is its name alone, which wears the raised look.
    if (!("group" in item) || item.key === held) return [];
    const inside = items.slice(at + 1).filter((other) => "tab" in other && other.tab.group === item.group.id);
    return [[item.group.id, item.key, inside.at(-1)?.key ?? item.key]];
  });
  const order = [...items.map((item) => item.key), held].join();
  const measure = useEffectEvent(() => {
    const find = (key: string) => strip.current?.querySelector<HTMLElement>(byKey(key));
    setGrounds(
      spans.flatMap(([id, first, last]) => {
        const [from, to] = [find(first), find(last)];
        return from && to ? [{ id, left: from.offsetLeft - 2, width: to.offsetLeft + to.offsetWidth - from.offsetLeft + 4 }] : [];
      }),
    );
  });
  useLayoutEffect(() => {
    if (!strip.current) return;
    // The watcher measures once as it starts, before the next picture.
    const watch = new ResizeObserver(() => measure());
    watch.observe(strip.current);
    for (const item of strip.current.querySelectorAll("[data-key]")) watch.observe(item);
    return () => watch.disconnect();
  }, [strip, order]);
  return grounds.map(({ id, left, width }) => <span key={id} aria-hidden className="tab-ground" style={{ width, transform: `translateX(${left}px)` }} />);
}

/**
 * The tabs of the desktop app's top row: one for each module you have open, and nothing else, as the
 * sidebar leads everywhere else. The tab that shows follows from the page's address, so every link works
 * as before: a link to a module shows its tab, and on any other page no tab is raised.
 *
 * The raised look slides from tab to tab (`useThumb`); the page under the row swaps at once.
 */
export function TabStrip() {
  const router = useRouter();
  const pathname = usePathname();
  const { openSearch } = useFold();
  const state = useTabs();
  const keys = useMemo(() => state.tabs.map(tabKey), [state.tabs]);

  // The address on its way, if any: the tab you clicked is raised at once, before its page is there.
  const [going, setGoing] = useState<string>();
  const [seen, setSeen] = useState(pathname);
  if (seen !== pathname) {
    setSeen(pathname);
    setGoing(undefined);
  }
  const here = tabOf(pathname);
  const wanted = going === undefined ? here : tabOf(going);
  const active = wanted !== null && keys.includes(wanted) ? wanted : null;

  const go = (href: string) => {
    setGoing(href);
    router.push(href);
  };
  const show = (tab: ModuleTab | undefined) => {
    if (tab && tabKey(tab) !== active) go(tab.href);
  };
  /** The tabs you closed, the last one last, for as long as the window is open. */
  const [closed, setClosed] = useState<readonly ModuleTab[]>([]);
  const close = (gone: readonly string[], then?: string) => {
    setClosed([...closed, ...state.tabs.filter((tab) => gone.includes(tabKey(tab)))]);
    if (active !== null && gone.includes(active)) go(state.tabs.find((tab) => tabKey(tab) === then)?.href ?? afterClose(state, active, gone));
    changeTabs((kept) => closeTabs(kept, gone));
  };
  // A tab that is open again by now is skipped.
  const lastClosed = closed.findLastIndex((tab) => !keys.includes(tabKey(tab)));
  const reopen = () => {
    if (lastClosed === -1) return;
    setClosed(closed.slice(0, lastClosed));
    changeTabs((kept) => openTab(kept, closed[lastClosed], null));
    go(closed[lastClosed].href);
  };
  // A page keeps nothing alive behind the others, so a tab you don't look at is loaded anew by showing it.
  const reload = (tab: ModuleTab | undefined) => {
    if (tab && tabKey(tab) !== active) go(tab.href);
    // The page of the raised tab may still be on its way: then the address is the old page's.
    else if (going !== undefined) window.location.assign(going);
    else window.location.reload();
  };
  const newTab = (after: string | null) => openSearch({ after });
  useShortcut("reopenTab", reopen);
  useShortcut("newTab", () => newTab(null));
  useShortcut("reloadTab", () => reload(undefined));

  // Ctrl+W or ⌘W closes the tab, Ctrl+Tab goes to the next one, and Ctrl or ⌘ with 1 to 9 picks one: 9 is the last.
  useWindowKeys((event: KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    const { tabs } = state;
    const at = tabs.findIndex((tab) => tabKey(tab) === active);
    if (key === "w") {
      if (active !== null) close([active]);
    } else if (key === "tab") show(tabs[event.shiftKey ? (at <= 0 ? tabs.length : at) - 1 : (at + 1) % tabs.length]);
    else if (/^[1-9]$/.test(key)) show(key === "9" ? tabs.at(-1) : tabs[Number(key) - 1]);
    else return;
    event.preventDefault();
  });

  // A module renamed or deleted, here or by a teammate: its tab follows. A tab opened while the answer was on its way stays.
  const follow = async () => {
    if (keys.length === 0) return;
    const ids = [...new Set(state.tabs.map((tab) => tab.workspace))];
    const { workspaces } = await api.get(`tabs?ids=${encodeURIComponent(ids.join(","))}`, TabWorkspaces);
    changeTabs((kept) => followDisk(kept, workspaces, keys));
  };
  const followNow = useEffectEvent(() => void follow().catch(() => undefined));
  useReadWhileShown(() => follow().catch(() => undefined), FOLLOW_EVERY);
  useEffect(() => onNamesChanged(() => followNow()), []);
  useEffect(() => followNow(), [pathname]);

  const [held, setHeld] = useState<string | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ item: StripItem; at: MenuAnchor } | null>(null);
  const items = stripOf(state, active, held);
  const signs = useKinoraSigns();
  const signOf = (tab: ModuleTab) => signs((place) => tabKey(place) === tabKey(tab));
  /** The sign of the tabs a folded group hides. */
  const hiddenSign = (id: string) => signs((place) => tabKey(place) !== active && state.tabs.some((tab) => tab.group === id && tabKey(tab) === tabKey(place)));
  // All that moves the raised tab: what stands in the row, and how wide each one is.
  const layout = items.map((item) => ("tab" in item ? `${item.key} ${item.tab.name} ${item.tab.workspaceName} ${item.tab.pinned}` : `${item.key} ${item.group.name} ${item.count} ${item.group.folded} ${naming}`)).join();
  const { track, thumb, placed } = useThumb<HTMLDivElement>(byKey(active ?? ""), [active, layout]);
  const grounds = useGrounds(track, items, held);

  // The strip scrolls by the wheel only, never by itself. A tab on its way out still counts in its scroll width, so the last one that stays says where the row ends.
  const [more, setMore] = useState({ left: false, right: false });
  const lastKey = items.at(-1)?.key;
  const endOf = (strip: HTMLElement) => {
    const end = lastKey === undefined ? null : strip.querySelector<HTMLElement>(byKey(lastKey));
    return end ? end.offsetLeft + end.offsetWidth : 0;
  };
  const follows = useEffectEvent(() => {
    const strip = track.current;
    if (!strip) return;
    const next = { left: strip.scrollLeft > 0, right: strip.scrollLeft + strip.clientWidth < endOf(strip) };
    setMore((was) => (was.left === next.left && was.right === next.right ? was : next));
  });
  // The tab that shows is always in sight, clear of the fade on both sides.
  const showActive = useEffectEvent(() => {
    const strip = track.current;
    const tab = strip?.querySelector<HTMLElement>(byKey(active ?? ""));
    if (strip && tab) {
      const [least, most] = [Math.min(tab.offsetLeft + tab.offsetWidth + FADE, endOf(strip) + PAD) - strip.clientWidth, tab.offsetLeft - FADE];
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
  useLayoutEffect(() => showActive(), [track, active, layout]);

  const actions: TabActions = {
    change: changeTabs,
    newTab,
    reload,
    close,
    rename: setNaming,
    ...(lastClosed !== -1 && { reopen }),
  };
  const press = (item: StripItem) => ("tab" in item ? show(item.tab) : changeTabs((kept) => changeGroup(kept, item.group.id, { folded: !item.group.folded })));
  const names = state.tabs.map((tab) => tab.name);
  return (
    <>
      <Suspense>
        <TrackPage />
      </Suspense>
      <motion.div
        ref={track}
        layoutScroll
        role="tablist"
        aria-label={t("tabs.row")}
        onWheel={(event) => event.currentTarget.scrollBy({ left: Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY })}
        style={{ paddingInline: PAD, maskImage: more.left || more.right ? `linear-gradient(to right, transparent, black ${more.left ? FADE : 0}px calc(100% - ${more.right ? FADE : 0}px), transparent)` : undefined }}
        className="window-hold relative isolate flex h-full min-w-0 items-center overflow-hidden"
      >
        {grounds}
        {/* While something is in your hand the thumb steps back, and the tab that shows wears the raised look itself. */}
        {held === null && thumb}
        <Reorder.Group as="div" axis="x" values={items.map((item) => item.key)} onReorder={(next) => held !== null && changeTabs((kept) => moveItem(kept, held, next as string[]))} className="flex h-full min-w-0 items-center gap-0.5">
          <AnimatePresence initial={false} mode="popLayout">
            {items.map((item, at) => {
              const { key } = item;
              const next = items[at + 1];
              const group = "tab" in item ? item.tab.group : item.group.id;
              const last = group !== undefined && !(next && "tab" in next && next.tab.group === group);
              const shared = { value: key, last, held: key === held, onHold: (now: boolean) => setHeld(now ? key : null), onPress: () => press(item), onMenu: (at: MenuAnchor) => setMenu({ item, at }) };
              return "tab" in item ? (
                <TabItem key={key} {...shared} tab={item.tab} on={key === active} flat={placed && held === null} twin={names.filter((name) => name === item.tab.name).length > 1} sign={signOf(item.tab)} tip={menu === null && held === null} onClose={() => close([key])} />
              ) : (
                <GroupItem
                  key={key}
                  {...shared}
                  group={item.group}
                  count={item.count}
                  sign={item.group.folded ? hiddenSign(item.group.id) : undefined}
                  naming={naming === item.group.id}
                  onNamed={(name) => {
                    setNaming(null);
                    if (name) changeTabs((kept) => changeGroup(kept, item.group.id, { name }));
                  }}
                />
              );
            })}
          </AnimatePresence>
        </Reorder.Group>
      </motion.div>
      <Tooltip>
        <TooltipTrigger render={<motion.button layout="position" transition={FLUID} type="button" aria-label={t("tabs.new")} onClick={() => newTab(null)} className={iconButton} />}>
          <Plus className="size-[15px]" />
        </TooltipTrigger>
        <TooltipContent side="bottom">{t("tabs.new")}</TooltipContent>
      </Tooltip>
      {(more.left || more.right) && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<button type="button" aria-label={t("tabs.all")} className={iconButton} />}>
            <ChevronDown className="size-[15px]" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto max-w-80 min-w-56">
            {state.tabs.map((tab) => {
              const Icon = PAGE_ICONS[modulePageOf(tab.href)];
              return (
                <DropdownMenuItem key={tabKey(tab)} aria-current={tabKey(tab) === active ? "true" : undefined} onClick={() => show(tab)}>
                  <Icon size={14} />
                  <span className="min-w-0 truncate">{tab.name}</span>
                  <span className="ml-auto max-w-32 shrink-0 truncate pl-6 text-xs text-muted-foreground">{tab.workspaceName}</span>
                  <SignSlot sign={signOf(tab)} />
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <PartMenu
        anchor={menu?.at ?? null}
        title={menu ? ("tab" in menu.item ? `${menu.item.tab.name} · ${menu.item.tab.workspaceName}` : menu.item.group.name) : undefined}
        entries={menu ? ("tab" in menu.item ? tabMenu(state, menu.item.tab, actions) : groupMenu(state, menu.item.group, actions)) : []}
        onClose={() => setMenu(null)}
      />
    </>
  );
}
