import { z } from "zod";

/**
 * The tabs of the desktop app's top row: one for each module you have open. Every other page, such as
 * Home and Settings, has no tab, as the sidebar leads there. You can pin tabs, which keeps them first,
 * and put them in groups with a name.
 *
 * Which tabs are open, and their order, is layout: this browser keeps it (`TABS_KEY`), never
 * settings.json. The tab that shows is not kept: it follows from the page's address.
 */
const ModuleTab = z.object({
  /** The workspace's id, and the module's id in it. */
  workspace: z.string(),
  module: z.string(),
  /** The names as last seen, so the row can draw the tab before anything is read. */
  name: z.string(),
  workspaceName: z.string(),
  /** Where in the module you were, such as its Motion page: the tab goes back there. */
  href: z.string(),
  /** A pinned tab stands first, in no group. */
  pinned: z.boolean().optional(),
  /** The id of the group it is in, if any. */
  group: z.string().optional(),
});
export type ModuleTab = z.infer<typeof ModuleTab>;

/** The colours a group's dot can have, soft tints as on the motion timeline. */
export const GROUP_HUES = ["blue", "coral", "teal", "violet", "pink", "cyan"] as const;
const TabGroup = z.object({
  id: z.string(),
  name: z.string(),
  hue: z.enum(GROUP_HUES),
  /** Folded, it shows only its name, how many tabs it holds, and the tab you look at. */
  folded: z.boolean(),
});
export type TabGroup = z.infer<typeof TabGroup>;

const Tabs = z.object({
  /** In the order they stand: the pinned ones first, and the tabs of a group side by side (`settle`). */
  tabs: z.array(ModuleTab),
  groups: z.array(TabGroup).default([]),
  /** The last page that was no module's: closing the last tab goes back there. */
  home: z.string(),
});
export type Tabs = z.infer<typeof Tabs>;

export const TABS_KEY = "km-tabs";
const NONE: Tabs = { tabs: [], groups: [], home: "/" };

/** A tab's name in lists: a module id is only unique inside its workspace. */
export const tabKey = (tab: { workspace: string; module: string }) => `${tab.workspace}/${tab.module}`;

/** The kept tabs. Text that is not there, or was damaged, gives none. */
export function parseTabs(text: string | null): Tabs {
  if (!text) return NONE;
  try {
    const { tabs, groups, home } = Tabs.parse(JSON.parse(text));
    const keys = tabs.map(tabKey);
    // The same module never has two tabs, and a kept address never leaves the app.
    return settle({ tabs: tabs.filter((tab, at) => keys.indexOf(tabKey(tab)) === at && tabOf(tab.href) === tabKey(tab)), groups, home: isLocal(home) && tabOf(home) === null ? home : "/" });
  } catch {
    return NONE;
  }
}

/** An address inside the app: one "/" at the start, never "//" or "/\\", which a browser reads as another site. */
const isLocal = (href: string) => /^\/(?![/\\])/.test(href);

/** The tab an address belongs to, as its key: a module's pages are its tab, everything else has none (null). */
export function tabOf(href: string): string | null {
  const found = /^\/workspaces\/([^/?#]+)\/modules\/([^/?#]+)/.exec(href);
  if (!found) return null;
  try {
    // An address carries the module id encoded: "f%C3%B6rderband" is "förderband".
    return `${found[1]}/${decodeURIComponent(found[2])}`;
  } catch {
    return null;
  }
}

const same = <T,>(a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((each, at) => each === b[at]);

/**
 * Puts the tabs in an order that holds: the pinned ones first, and the tabs of a group side by side,
 * where the first of them stands. A pinned tab is in no group, and a group with no tab left is gone.
 */
function settle(state: Tabs): Tabs {
  const known = new Set(state.groups.map((group) => group.id));
  const tabs = state.tabs.map((tab) => (tab.group !== undefined && (tab.pinned || !known.has(tab.group)) ? { ...tab, group: undefined } : tab));
  const loose = tabs.filter((tab) => !tab.pinned);
  const placed = loose.flatMap((tab, at) => (tab.group === undefined ? [tab] : loose.findIndex((other) => other.group === tab.group) === at ? loose.filter((other) => other.group === tab.group) : []));
  return { ...state, tabs: [...tabs.filter((tab) => tab.pinned), ...placed], groups: state.groups.filter((group) => placed.some((tab) => tab.group === group.id)) };
}

/** The state after a change, settled. The very same one when nothing changed, so nothing is kept or drawn again. */
function changed(state: Tabs, change: Partial<Tabs>): Tabs {
  const next = settle({ ...state, ...change });
  return same(next.tabs, state.tabs) && same(next.groups, state.groups) && next.home === state.home ? state : next;
}

const changeTab = (state: Tabs, key: string, change: Partial<ModuleTab>) => changed(state, { tabs: state.tabs.map((tab) => (tabKey(tab) === key ? { ...tab, ...change } : tab)) });

/**
 * Opens a module's tab, or gives the tab it already has its names of now. A new tab stands right
 * after the tab `after`, the one you came from, and in its group. Without one it goes to the end, so
 * tabs opened one by one from Home stand in the order you opened them.
 */
export function openTab(state: Tabs, tab: ModuleTab, after: string | null): Tabs {
  const key = tabKey(tab);
  const had = state.tabs.find((other) => tabKey(other) === key);
  if (had) return had.name === tab.name && had.workspaceName === tab.workspaceName ? state : changeTab(state, key, { name: tab.name, workspaceName: tab.workspaceName });
  const from = state.tabs.findIndex((other) => tabKey(other) === after);
  const at = from === -1 ? state.tabs.length : from + 1;
  const group = tab.group ?? state.tabs[from]?.group;
  return changed(state, { tabs: [...state.tabs.slice(0, at), group === undefined ? tab : { ...tab, group }, ...state.tabs.slice(at)] });
}

/** Remembers the address you are at: a module's tab comes back to it, and so does closing the last tab. */
export function visit(state: Tabs, href: string): Tabs {
  const key = tabOf(href);
  if (key === null) return changed(state, { home: href });
  const tab = state.tabs.find((other) => tabKey(other) === key);
  return !tab || tab.href === href ? state : changeTab(state, key, { href });
}

export const closeTabs = (state: Tabs, keys: readonly string[]) => changed(state, { tabs: state.tabs.filter((tab) => !keys.includes(tabKey(tab))) });

/** What shows once the tab `key` you look at is closed, with all of `closing`: the nearest tab on its right, else on its left, else the last page with no tab. */
export function afterClose(state: Tabs, key: string, closing: readonly string[] = [key]): string {
  const at = state.tabs.findIndex((tab) => tabKey(tab) === key);
  const stays = (tab: ModuleTab) => !closing.includes(tabKey(tab));
  return (state.tabs.slice(at + 1).find(stays) ?? state.tabs.slice(0, at).findLast(stays))?.href ?? state.home;
}

/** Pins a tab after the pinned ones, or lets it go: then it is the first of the others. */
export function pinTab(state: Tabs, key: string, on: boolean): Tabs {
  const tab = state.tabs.find((other) => tabKey(other) === key);
  if (!tab || Boolean(tab.pinned) === on) return state;
  const others = state.tabs.filter((other) => other !== tab);
  const at = others.filter((other) => other.pinned).length;
  return changed(state, { tabs: [...others.slice(0, at), { ...tab, pinned: on, group: undefined }, ...others.slice(at)] });
}

/** A colour no other group has, while there is one. */
const freeHue = (groups: readonly TabGroup[]) => GROUP_HUES.find((hue) => groups.every((group) => group.hue !== hue)) ?? GROUP_HUES[groups.length % GROUP_HUES.length];

/** Puts a tab at the end of a group, or takes it out of its group (null): then it stands right after it. */
export function groupTab(state: Tabs, key: string, group: string | null): Tabs {
  const tab = state.tabs.find((other) => tabKey(other) === key);
  if (!tab) return state;
  const others = state.tabs.filter((other) => other !== tab);
  const beside = group ?? tab.group;
  const at = beside === undefined ? state.tabs.indexOf(tab) : others.findLastIndex((other) => other.group === beside) + 1;
  return changed(state, { tabs: [...others.slice(0, at), { ...tab, pinned: undefined, group: group ?? undefined }, ...others.slice(at)] });
}

/** Starts a group with one tab in it, where the tab stands. */
export const newGroup = (state: Tabs, key: string, id: string, name: string) =>
  changed(state, { groups: [...state.groups, { id, name, hue: freeHue(state.groups), folded: false }], tabs: state.tabs.map((tab) => (tabKey(tab) === key ? { ...tab, pinned: undefined, group: id } : tab)) });

export const changeGroup = (state: Tabs, id: string, change: Partial<Pick<TabGroup, "name" | "folded">>) => changed(state, { groups: state.groups.map((group) => (group.id === id ? { ...group, ...change } : group)) });

/** Undoes one group, or all of them: the tabs stay where they are. */
export const ungroup = (state: Tabs, id?: string) => changed(state, { groups: id === undefined ? [] : state.groups.filter((group) => group.id !== id) });

/**
 * Gives every workspace with two or more loose tabs a group of its own, with its name. Pinned tabs and
 * the groups you made stay as they are. The group's id is the workspace's, so a later tab of the
 * workspace joins it the next time.
 */
export function groupByWorkspace(state: Tabs): Tabs {
  const loose = state.tabs.filter((tab) => !tab.pinned && tab.group === undefined);
  const groups = [...state.groups];
  const has = (id: string) => groups.some((group) => group.id === id);
  for (const { workspace, workspaceName } of loose)
    if (!has(workspace) && loose.filter((tab) => tab.workspace === workspace).length > 1) groups.push({ id: workspace, name: workspaceName, hue: freeHue(groups), folded: false });
  return changed(state, { groups, tabs: state.tabs.map((tab) => (loose.includes(tab) && has(tab.workspace) ? { ...tab, group: tab.workspace } : tab)) });
}

/** Sorts by name: the tabs in each group, and the groups among the loose tabs. The pinned ones keep their order. */
export function sortTabs(state: Tabs): Tabs {
  const { compare } = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  const placeOf = (tab: ModuleTab) => state.groups.find((group) => group.id === tab.group)?.name ?? tab.name;
  const loose = state.tabs.filter((tab) => !tab.pinned).toSorted((a, b) => compare(placeOf(a), placeOf(b)) || compare(a.name, b.name));
  return changed(state, { tabs: [...state.tabs.filter((tab) => tab.pinned), ...loose] });
}

/** What stands in the row, from left to right: tabs, and before the tabs of a group the group's name. */
export type StripItem = { key: string; tab: ModuleTab } | { key: string; group: TabGroup; count: number };

/** A group's name among the row's keys. A tab's key has a "/" and never starts so. */
export const groupKey = (id: string) => `group:${id}`;
const groupOfKey = (key: string) => (key.startsWith("group:") ? key.slice(6) : undefined);

/** The row as it shows. A folded group hides its tabs, but for the one you look at (`active`). A group in your hand (`held`) hides them all. */
export function stripOf({ tabs, groups }: Tabs, active: string | null, held: string | null): StripItem[] {
  return tabs.flatMap((tab, at): StripItem[] => {
    const item = { key: tabKey(tab), tab };
    const group = groups.find((each) => each.id === tab.group);
    if (!group) return [item];
    const name = { key: groupKey(group.id), group, count: tabs.filter((other) => other.group === group.id).length };
    const shows = held !== name.key && (!group.folded || item.key === active);
    return [...(tabs[at - 1]?.group === group.id ? [] : [name]), ...(shows ? [item] : [])];
  });
}

/**
 * Moves what you drag (`held`, a tab or a whole group) to where it stands in `order`, the keys the
 * row shows from left to right. A tab let go inside an open group joins it. At a group's end it stays
 * in the group when it was in it, else it stands beside it.
 */
export function moveItem(state: Tabs, held: string, order: readonly string[]): Tabs {
  const byKey = new Map(state.tabs.map((tab) => [tabKey(tab), tab]));
  // The tabs a group hides stand right after its name. So does the one a folded group still shows, among them as before, unless it is in your hand.
  const folded = state.groups.filter((group) => group.folded).map((group) => group.id);
  const alongName = (tab: ModuleTab) => !order.includes(tabKey(tab)) || (tabKey(tab) !== held && folded.includes(tab.group ?? ""));
  const tabs = order.flatMap((key) => {
    const id = groupOfKey(key);
    const tab = byKey.get(key);
    return id !== undefined ? state.tabs.filter((other) => other.group === id && alongName(other)) : tab && !alongName(tab) ? [tab] : [];
  });
  const mine = byKey.get(held);
  if (!mine) return changed(state, { tabs });
  const at = order.indexOf(held);
  const [before, after] = [order[at - 1], order[at + 1]];
  const beside = before === undefined ? undefined : (groupOfKey(before) ?? byKey.get(before)?.group);
  const open = beside !== undefined && !state.groups.find((group) => group.id === beside)?.folded;
  const joins = open && (groupOfKey(before!) !== undefined || mine.group === beside || (after !== undefined && byKey.get(after)?.group === beside));
  const group = joins ? beside : undefined;
  return changed(state, { tabs: mine.group === group ? tabs : tabs.map((tab) => (tab === mine ? { ...tab, group } : tab)) });
}

/** A workspace as the helper lists it. `problem` is set when it can't be read now, such as a share that is away, and `broken` are its modules that can't. */
type Listed = { id: string; name: string; problem: string | null; broken: { folder: string }[]; modules: { id: string; name: string }[] };

/**
 * Makes the tabs follow what is on disk now: a renamed module or workspace gets its new name, and the
 * tab of a deleted module, or of a workspace taken off your list, closes. A workspace or module that
 * can't be read now keeps its tabs: it may only be away. So does a tab that is not among `asked`, the
 * tabs open when the list was asked for: its module may be newer than the list.
 */
export function followDisk(state: Tabs, listed: Listed[], asked?: string[]): Tabs {
  const tabs = state.tabs.flatMap((tab) => {
    const workspace = listed.find((candidate) => candidate.id === tab.workspace);
    if (workspace?.problem || workspace?.broken.some(({ folder }) => folder === tab.module) || (asked && !asked.includes(tabKey(tab)))) return [tab];
    const found = workspace?.modules.find((candidate) => candidate.id === tab.module);
    if (workspace && found && found.name === tab.name && workspace.name === tab.workspaceName) return [tab];
    return workspace && found ? [{ ...tab, name: found.name, workspaceName: workspace.name }] : [];
  });
  return changed(state, { tabs });
}
