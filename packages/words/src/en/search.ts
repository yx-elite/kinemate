/** Search, which finds workspaces, modules and settings. */
export const search = {
  title: "Quick search",
  about: "Search workspaces, modules and settings.",
  label: "Search workspaces, modules and settings",
  placeholder: "Search workspaces, modules, settings…",
  noMatch: "No matching workspaces, modules or settings.",
  // The same window, to pick a module for a new tab of the desktop app.
  newTab: {
    title: "New tab",
    about: "Pick a module to open in a new tab.",
    label: "Search modules",
    placeholder: "Open a module in a new tab…",
    noMatch: "No matching modules.",
  },
  results: "Search results",
  loading: "Loading…",
  // Beside the arrow keys: they go up and down the list.
  move: "Navigate",
  // The titles of the three lists.
  groups: { workspaces: "Workspaces", modules: "Modules", settings: "Settings" },
  // What is on each page of Settings, in a few words beside its name.
  settingAbout: {
    profile: "Settings",
    ai: "Provider · account · status",
    voice: "Settings",
    usage: "Settings",
    workspaces: "Default folder · recent list",
    appearance: "Theme · light or dark",
    about: "Version · licence · settings file",
  },
  // Never shown: words that find each page of Settings when someone types them. Write the words people
  // would type in your language, as many as you like, with spaces between them. The page's name in your
  // language works by itself, and so do these English words, which start with its English name.
  settingWords: {
    profile: "profile settings",
    ai: "ai settings provider claude code api key keychain account email sign in sign out test",
    voice: "voice settings",
    usage: "usage settings",
    workspaces: "workspaces default folder recent list settings",
    appearance: "appearance theme dark light system mode language transparency see-through settings",
    about: "about version licence apache settings file",
  },
  // Never shown, the same for workspaces and modules: they find all of them, or those on this computer or on a network share.
  words: { workspace: "computer workspace", sharedWorkspace: "network share workspace", module: "module" },
} as const;
