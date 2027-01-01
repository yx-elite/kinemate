/** The keyboard shortcuts, as the shortcuts panel and Search list them. */
export const shortcuts = {
  // What each shortcut does.
  names: {
    shortcuts: "Keyboard shortcuts",
    search: "Search",
    settings: "Settings",
    sidePanel: "Show or hide the side panel",
    newTab: "New tab",
    closeTab: "Close tab",
    reopenTab: "Reopen closed tab",
    reloadTab: "Reload tab",
    nextTab: "Next tab",
    previousTab: "Previous tab",
    pickTab: "Go to tab",
    undo: "Undo",
    redo: "Redo",
    saveVersion: "Save a version",
    fit: "Fit to screen",
    resetView: "Reset view",
    lookFrom: "View from a side",
    savedView: "Go to a saved view",
    findPart: "Find a part",
    hide: "Hide or show selected parts",
    showAll: "Show all parts",
    showOnly: "Show only selected parts",
    // A click with a key held. The first one adds a part in the 3D view, and in the parts tree selects all rows up to it.
    selectSeveral: "Select several parts",
    addRow: "Add or remove a row in the parts tree",
    // Every copy of the selected parts, anywhere in the machine.
    selectCopies: "Select all copies",
    unselect: "Clear selection",
    play: "Play or pause",
    cycleStart: "Go to start",
    stepBeside: "Previous or next step",
    nudgeStep: "Move the step or shot in time",
    deleteStep: "Delete the step or shot",
    splitShot: "Split the shot at the playhead",
    ask: "Message {{agent}}",
    addToChat: "Add selected parts to chat",
    talk: "Talk to {{agent}}",
    send: "Send",
    // While Kinora works: stops her, or skips the question or rejects the change she waits with, and sends your message at once.
    sendNow: "Interrupt and send",
    newLine: "New line",
    tour: "Start or stop the tour",
  },
  // The same three while the Motion page shows the film of a tour, in Camera view: there a part you hide is out of the film. "Show only" works in Free view alone, where you look round the machine yourself.
  inFilm: {
    hide: "Hide or show selected parts in the tour",
    showAll: "Show all parts in the tour",
    showOnly: "Show only selected parts, in Free view",
  },
  // The groups in the shortcuts panel: where the shortcuts work.
  areas: {
    everywhere: "Everywhere",
    // The tabs of the desktop app's window.
    tabs: "Tabs",
    module: "Module",
    versions: "Versions",
    view: "3D view",
    parts: "Parts",
    timeline: "Timeline",
    chat: "Chat with {{agent}}",
    tour: "Showcase tour",
  },
  // Keys that are a word. The others, such as Ctrl and Shift, are printed on the key itself.
  keys: { space: "Space", click: "Click" },
  panel: { title: "Keyboard shortcuts", everyPage: "These work on every page.", thisPage: "For the {{page}} page, and for every page." },
} as const;
