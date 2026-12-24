"use client";

import { useEffect, useMemo } from "react";
import { keep, readKept, useKept } from "@/hooks/use-kept";
import { useDesktop } from "@/lib/desktop";
import { type ModuleTab, openTab, parseTabs, TABS_KEY, type Tabs, tabKey, tabOf, visit } from "@/lib/tabs";

/** The tabs of the desktop app's top row, as this browser keeps them. None until something is kept, and in the first HTML. */
export function useTabs(): Tabs {
  const [kept] = useKept(TABS_KEY);
  return useMemo(() => parseTabs(kept), [kept]);
}

/** Changes the kept tabs, from what is kept right now: two changes in one moment never undo each other. */
export function changeTabs(change: (state: Tabs) => Tabs) {
  const before = parseTabs(readKept(TABS_KEY));
  const after = change(before);
  if (after !== before) keep(TABS_KEY, JSON.stringify(after));
}

/** The tab that showed last, as its key, or null for a page with no tab: a module opened from it gets its tab right after it. */
let cameFrom: string | null = null;

/** Where a new tab goes: right after the tab `after`, or at the end (null). */
export type TabPlace = { after: string | null };
/** The module you picked for a new tab, and where its tab goes. Only for that one: any other opens as usual. */
let picked: (TabPlace & { key: string | null }) | undefined;
/** Says where the tab of the module at `href` goes, just before you go there. */
export const placeTab = (href: string, { after }: TabPlace) => void (picked = { key: tabOf(href), after });

/** Remembers the page a tab shows now. The page of a module whose tab is not open yet waits for `OpenTab`. */
export function visitPage(href: string) {
  const key = tabOf(href);
  changeTabs((state) => visit(state, href));
  if (key === null || parseTabs(readKept(TABS_KEY)).tabs.some((tab) => tabKey(tab) === key)) cameFrom = key;
}

/**
 * Sits on every page of a module and opens the module's tab, with the names the page has: a link
 * from anywhere opens the tab, and a rename shows on it at once. In a browser it does nothing.
 */
export function OpenTab({ workspace, module, name, workspaceName }: Omit<ModuleTab, "href">) {
  const desktop = useDesktop();
  useEffect(() => {
    if (!desktop) return;
    const tab = { workspace, module, name, workspaceName, href: window.location.pathname + window.location.search };
    const after = picked?.key === tabKey(tab) ? picked.after : cameFrom;
    picked = undefined;
    changeTabs((state) => openTab(state, tab, after));
    cameFrom = tabKey(tab);
  }, [desktop, workspace, module, name, workspaceName]);
  return null;
}
