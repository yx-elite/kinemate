/** The tabs of the desktop app's window. Each shows one module, as a browser's tabs show pages. */
export const tabs = {
  // The row of tabs, said by a screen reader.
  row: "Open tabs",
  new: "New tab",
  all: "All tabs",
  // `name` is the module's name.
  close: "Close {{name}}",
  // The menu of a tab.
  menu: {
    newRight: "New tab to the right",
    reload: "Reload",
    // A pinned tab stays at the left of the row.
    pin: "Pin",
    unpin: "Unpin",
    addToNewGroup: "Add to new group",
    addToGroup: "Add to group",
    newGroup: "New group",
    leaveGroup: "Remove from group",
    arrange: "Arrange tabs",
    groupByWorkspace: "Group by workspace",
    sort: "Sort by name",
    // The tabs stay, only their groups go.
    undoGroups: "Ungroup all",
    closeOthers: "Close other tabs",
    closeRight: "Close tabs to the right",
    reopen: "Reopen closed tab",
  },
  // Tabs that stand together under one name.
  group: {
    // `name` is the group's name.
    label_one: "Group {{name}}, {{count}} tab",
    label_other: "Group {{name}}, {{count}} tabs",
    name: "Group name",
    newTab: "New tab in group",
    // Collapsed, a group shows only its name. Expand shows its tabs again.
    open: "Expand",
    fold: "Collapse",
    // The tabs stay, only the group goes.
    undo: "Ungroup",
    close: "Close group",
  },
  // The buttons of the window on Windows. Restore makes a full-size window smaller again.
  window: { minimise: "Minimise", maximise: "Maximise", restore: "Restore" },
} as const;
