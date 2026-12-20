import { z } from "zod";

/**
 * The tabs of the desktop app's top row. The first tab is Home, always there: Home, Settings and every
 * page that is not a module show in it. Every other tab is one module of a workspace.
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
});
export type ModuleTab = z.infer<typeof ModuleTab>;

const Tabs = z.object({
  tabs: z.array(ModuleTab),
  /** The page the Home tab showed last. */
  home: z.string(),
});
export type Tabs = z.infer<typeof Tabs>;

export const TABS_KEY = "km-tabs";
const NONE: Tabs = { tabs: [], home: "/" };

/** A tab's name in lists: a module id is only unique inside its workspace. */
export const tabKey = (tab: { workspace: string; module: string }) => `${tab.workspace}/${tab.module}`;

/** The kept tabs. Text that is not there, or was damaged, gives only Home. */
export function parseTabs(text: string | null): Tabs {
  if (!text) return NONE;
  try {
    const { tabs, home } = Tabs.parse(JSON.parse(text));
    const keys = tabs.map(tabKey);
    // The same module never has two tabs, and a kept address never leaves the app.
    return { tabs: tabs.filter((tab, at) => keys.indexOf(tabKey(tab)) === at && tabOf(tab.href) === tabKey(tab)), home: isLocal(home) && tabOf(home) === null ? home : "/" };
  } catch {
    return NONE;
  }
}

/** An address inside the app: one "/" at the start, never "//" or "/\\", which a browser reads as another site. */
const isLocal = (href: string) => /^\/(?![/\\])/.test(href);

/** The tab an address belongs to, as its key: a module's pages are its tab, everything else is Home (null). */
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

/**
 * Opens a module's tab, or gives the tab it already has its names of now. A new tab stands right
 * after the tab `after`, the one you came from. Coming from Home (null) it goes to the end, so tabs
 * opened one by one from Home stand in the order you opened them.
 */
export function openTab(state: Tabs, tab: ModuleTab, after: string | null): Tabs {
  const key = tabKey(tab);
  const had = state.tabs.find((other) => tabKey(other) === key);
  if (had) return had.name === tab.name && had.workspaceName === tab.workspaceName ? state : { ...state, tabs: state.tabs.map((other) => (other === had ? { ...had, name: tab.name, workspaceName: tab.workspaceName } : other)) };
  const from = state.tabs.findIndex((other) => tabKey(other) === after);
  const at = from === -1 ? state.tabs.length : from + 1;
  return { ...state, tabs: [...state.tabs.slice(0, at), tab, ...state.tabs.slice(at)] };
}

/** Remembers the address a tab shows, so the tab comes back to it: a module's tab its page, Home its own. */
export function visit(state: Tabs, href: string): Tabs {
  const key = tabOf(href);
  if (key === null) return state.home === href ? state : { ...state, home: href };
  const tab = state.tabs.find((other) => tabKey(other) === key);
  return !tab || tab.href === href ? state : { ...state, tabs: state.tabs.map((other) => (other === tab ? { ...tab, href } : other)) };
}

/** Closes a module's tab. Home never closes. */
export function closeTab(state: Tabs, key: string): Tabs {
  const tabs = state.tabs.filter((tab) => tabKey(tab) !== key);
  return tabs.length === state.tabs.length ? state : { ...state, tabs };
}

/** What shows once the tab `key` is closed while you look at it: the tab on its right, else the one on its left, else Home. */
export function afterClose(state: Tabs, key: string): string {
  const at = state.tabs.findIndex((tab) => tabKey(tab) === key);
  return (state.tabs[at + 1] ?? state.tabs[at - 1])?.href ?? state.home;
}

/** Puts the module tabs in the order of `keys`, as a drag left them. A tab `keys` leaves out keeps its place at the end. */
export function orderTabs(state: Tabs, keys: string[]): Tabs {
  const place = (tab: ModuleTab) => {
    const at = keys.indexOf(tabKey(tab));
    return at === -1 ? keys.length : at;
  };
  const tabs = [...state.tabs].sort((a, b) => place(a) - place(b));
  return tabs.every((tab, at) => tab === state.tabs[at]) ? state : { ...state, tabs };
}

/** A workspace as the helper lists it. `problem` is set when it can't be read now, such as a share that is away. */
type Listed = { id: string; name: string; problem: string | null; modules: { id: string; name: string }[] };

/**
 * Makes the tabs follow what is on disk now: a renamed module or workspace gets its new name, and the
 * tab of a deleted module, or of a workspace taken off your list, closes. A workspace that can't be
 * read now keeps its tabs: it may only be away. So does a tab that is not among `asked`, the tabs
 * open when the list was asked for: its module may be newer than the list.
 */
export function followDisk(state: Tabs, listed: Listed[], asked?: string[]): Tabs {
  let changed = false;
  const tabs = state.tabs.flatMap((tab) => {
    const workspace = listed.find((candidate) => candidate.id === tab.workspace);
    if (workspace?.problem || (asked && !asked.includes(tabKey(tab)))) return [tab];
    const found = workspace?.modules.find((candidate) => candidate.id === tab.module);
    if (workspace && found && found.name === tab.name && workspace.name === tab.workspaceName) return [tab];
    changed = true;
    return workspace && found ? [{ ...tab, name: found.name, workspaceName: workspace.name }] : [];
  });
  return changed ? { ...state, tabs } : state;
}
