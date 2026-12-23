import { ArrowDownAZ, ArrowRightToLine, ArrowUpDown, CopyMinus, Folder, FolderOpen, Group, PencilLine, Pin, PinOff, Plus, RotateCw, Undo2, Ungroup, X } from "lucide-react";
import type { MenuEntry } from "@/components/model/part-menu";
import { changeGroup, groupByWorkspace, groupTab, type ModuleTab, newGroup, pinTab, sortTabs, type TabGroup, type Tabs, tabKey, ungroup } from "@/lib/tabs";

/** What the menus ask of the row. */
export type TabActions = {
  change: (change: (state: Tabs) => Tabs) => void;
  /** Opens Search, for a tab right after this one. */
  newTab: (after: string) => void;
  reload: (tab: ModuleTab) => void;
  /** Closes these tabs. When the one you look at is among them, `then` shows, or else the one beside it. */
  close: (keys: string[], then?: string) => void;
  /** Opens the tab you closed last again. Missing while there is none. */
  reopen?: () => void;
  /** Lets you write a group's name. */
  rename: (id: string) => void;
};

/** The menu of a tab: this tab, where it stands among the others, and closing. */
export function tabMenu(state: Tabs, tab: ModuleTab, { change, newTab, reload, close, reopen, rename }: TabActions): MenuEntry[] {
  const key = tabKey(tab);
  const loose = state.tabs.filter((other) => !other.pinned && other !== tab).map(tabKey);
  const right = state.tabs.slice(state.tabs.indexOf(tab) + 1).filter((other) => !other.pinned).map(tabKey);
  const startGroup = () => {
    const id = crypto.randomUUID();
    change((kept) => newGroup(kept, key, id, tab.workspaceName));
    rename(id);
  };
  return [
    { label: "New tab to the right", icon: Plus, onClick: () => newTab(key) },
    { label: "Reload", icon: RotateCw, shortcut: "reloadTab", onClick: () => reload(tab) },
    { label: tab.pinned ? "Unpin" : "Pin", icon: tab.pinned ? PinOff : Pin, onClick: () => change((kept) => pinTab(kept, key, !tab.pinned)) },
    "line",
    state.groups.length === 0
      ? { label: "Add to new group", icon: Group, onClick: startGroup }
      : {
          label: "Add to group",
          icon: Group,
          sub: [{ label: "New group", icon: Plus, onClick: startGroup }, "line", ...state.groups.map((group) => ({ id: group.id, label: group.name, on: group.id === tab.group, onClick: () => change((kept) => groupTab(kept, key, group.id)) }))],
        },
    ...(tab.group === undefined ? [] : [{ label: "Take out of the group", icon: Ungroup, onClick: () => change((kept) => groupTab(kept, key, null)) }]),
    {
      label: "Arrange tabs",
      icon: ArrowUpDown,
      sub: [
        { label: "Group by workspace", icon: Folder, onClick: () => change(groupByWorkspace) },
        { label: "Sort by name", icon: ArrowDownAZ, onClick: () => change(sortTabs) },
        { label: "Undo all groups", icon: Ungroup, disabled: state.groups.length === 0, onClick: () => change((kept) => ungroup(kept)) },
      ],
    },
    "line",
    { label: "Close", icon: X, shortcut: "closeTab", onClick: () => close([key]) },
    { label: "Close the others", icon: CopyMinus, disabled: loose.length === 0, onClick: () => close(loose, key) },
    { label: "Close those to the right", icon: ArrowRightToLine, disabled: right.length === 0, onClick: () => close(right, key) },
    { label: "Reopen the closed tab", icon: Undo2, shortcut: "reopenTab", disabled: !reopen, onClick: reopen },
  ];
}

/** The menu of a group's name. */
export function groupMenu(state: Tabs, group: TabGroup, { change, newTab, close, rename }: TabActions): MenuEntry[] {
  const keys = state.tabs.filter((tab) => tab.group === group.id).map(tabKey);
  return [
    { label: "New tab in the group", icon: Plus, onClick: () => newTab(keys.at(-1)!) },
    { label: "Rename", icon: PencilLine, onClick: () => rename(group.id) },
    { label: group.folded ? "Open" : "Fold", icon: group.folded ? FolderOpen : Folder, onClick: () => change((kept) => changeGroup(kept, group.id, { folded: !group.folded })) },
    "line",
    { label: "Undo the group", icon: Ungroup, onClick: () => change((kept) => ungroup(kept, group.id)) },
    { label: "Close the group", icon: X, onClick: () => close(keys) },
  ];
}
