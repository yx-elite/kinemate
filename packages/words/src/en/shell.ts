/** What stands round every page: the side panel, your menu, the update card, dialogs and notes. */
export const shell = {
  // The panel at the left of every page, which opens and shuts.
  sidePanel: {
    name: "Side panel",
    show: "Show side panel",
    hide: "Hide side panel",
    resize: "Resize side panel",
    // The same panel on a phone, where it slides over the page.
    open: "Open panel",
    close: "Close panel",
  },
  // The app's main menu, said by a screen reader.
  main: "Main",
  // The logo, which leads to the first page.
  logo: "Kinemate workspaces",
  // The first page, with all workspaces.
  home: "Workspace",
  search: "Search",
  // The same on the wide button, which looks like a box to type in.
  searchBox: "Search…",
  // `name` is the workspace's own name.
  currentWorkspace: "Current workspace: {{name}}",
  // Messages that rise at the corner of the window, said by a screen reader.
  notifications: "Notifications",
  // The lists of the side panel.
  otherModules: "Other modules",
  modules: "Modules",
  // The modules you opened last.
  recent: "Recent",
  pinned: "Pinned",
  addModuleButton: "Add module",
  // Everyone who builds a module now. To build is to change the module in Kinemate.
  buildingNow: "Building now",
  // The computer of the person who builds.
  notResponding: "Not responding",
  // Where a module is, such as "Infeed in Line 4".
  moduleIn: "{{module}} in {{workspace}}",
  // The small sign of a module on its tab and in the lists: what {{agent}} does there now, or how it ended.
  sign: {
    work: "{{agent}} is working",
    ask: "{{agent}} needs your answer",
    done: "{{agent}} is done",
    // A fault stopped it, such as a used-up plan. Not when the person stopped it.
    bad: "{{agent}} stopped",
  },
  // A name with its sign in words. `of` is the name of a module, a workspace or a page, and `sign` one of the four above.
  signOf: "{{of}} · {{sign}}",

  // The AI at the foot of the side panel.
  ai: {
    // `status` is how it is, such as "Claude Code 2.1.337 · ready".
    label: "AI: {{status}}",
    usage: "AI usage",
    // How you pay: for what you use, with an API key.
    payAsYouGo: "Pay as you go",
    // What you pay for each month at the maker of `program`, such as "Codex plan".
    plan: "{{program}} plan",
    // `limit` is the name of a limit of your plan, such as "5-hour", and `used` how much of it is used.
    used: "{{limit}} {{used}}%",
    // `usd` is what the AI cost, such as "$0.31", "about $0.31" or "Cost unknown".
    spentToday: "Today {{usd}}",
    today: "Today",
    month: "This month",
  },

  // The menu that opens from your face.
  profile: {
    label: "Your profile and settings",
    labelUpdate: "Your profile and settings: update ready",
    // Your user name, and the name of your computer.
    who: "{{user}} on {{computer}}",
    restart: "Restart to update",
    edit: "Edit profile",
    help: "Help and docs",
    report: "Report a problem",
    about: "About Kinemate",
    // The colours of the app. There is little room for the three choices.
    theme: "Theme",
    themes: {
      light: "Light",
      dark: "Dark",
      // The same as the computer.
      system: "Auto",
    },
  },

  // A new version of the desktop app is on this computer. Restart installs it.
  update: { title: "Update ready", restart: "Restart" },

  // Your picture and the name others see.
  face: {
    another: "Another picture",
    yours: "Your picture",
    // Draws another picture by chance.
    shuffle: "Shuffle",
    name: "Display name",
    nameHint: "Saved in the shared workspace files.",
    // The colour behind the picture.
    background: "Background",
    colours: { rose: "Rose", peach: "Peach", lemon: "Lemon", mint: "Mint", aqua: "Aqua", sky: "Sky", lilac: "Lilac", pink: "Pink" },
  },

  addModule: {
    title: "Add module",
    about: "You can add the STEP file later.",
    name: "Name",
    nameExample: "For example: Infeed",
    // The place you drop a file on. The two lines stand under each other: "Drop a STEP file here", "or click to browse".
    drop: "Drop a STEP file here",
    orClick: "or click to browse",
    // Under the name of the file you chose. `size` is how big it is, such as "4.2 MB".
    chosen: "{{size}} · click to change",
    // The folder the module gets, on the disk.
    folder: "Its folder: {{folder}}",
    submit: "Add module",
  },
  // Names the hidden button that chooses a file.
  stepFile: "STEP file",

  newWorkspace: {
    title: "New workspace",
    name: "Name",
    nameExample: "For example: Line 4 conveyor",
    submit: "Create workspace",
    // The folder it goes in, such as "C:\Users\ana\Documents".
    savedIn: "Saved in {{folder}}",
    findingFolder: "Finding your default folder…",
    noFolder: "No folder yet",
    folder: { title: "Choose a folder", submit: "Use this folder" },
  },
  openWorkspace: {
    title: "Open a workspace",
    about: "Choose a folder ending in .kinemate, or paste its path.",
    submit: "Open workspace",
  },

  // The folders of this computer, to pick one.
  folders: {
    // The list at the left: where to start.
    places: "Places",
    computer: "This computer",
    // Disks and network shares, such as C: on Windows.
    drives: "Drives",
    up: "Up one folder",
    path: "Folder path",
    // Goes to the folder whose path you typed.
    go: "Go",
    list: "Folders",
    empty: "No subfolders.",
    // On a folder that is a workspace of Kinemate.
    workspace: "Workspace",
  },

  // The menu of a workspace, and of a module where it says the same.
  workspaceMenu: {
    label: "More actions for {{name}}",
    addModule: "Add module…",
    pin: "Pin to the top",
    unpin: "Unpin",
    rename: "Rename…",
    copyPath: "Copy path",
    pathCopied: "Path copied",
    pathNotCopied: "Kinemate couldn't copy the path.",
    // Finder and Explorer are the programs that show folders on a Mac and on Windows.
    showInFinder: "Show in Finder",
    showInExplorer: "Show in Explorer",
    // Takes it off the list only. Nothing is deleted.
    remove: "Remove from list",
    removed: "{{name}} removed from the list. Its folder is not deleted.",
    delete: "Delete workspace",
  },
  renameWorkspace: {
    title: "Rename workspace",
    // The folder on the disk as it will be called, such as "Line 4.kinemate".
    about: "Folder: {{folder}}",
    done: "Renamed to {{name}}",
    // The name changed, but the folder on the disk couldn't follow yet.
    kept: {
      building: "Renamed to {{name}}. The folder is in use and keeps its old name. Rename it again later to update it.",
      open: "Renamed to {{name}}. The folder keeps its old name: a file in it is in use, or you don't have permission. Close the other program or ask the folder's owner, then rename again.",
    },
    // The pencil beside the workspace's name, and the field it opens.
    action: "Rename {{name}}",
    field: "New name for {{name}}",
  },
  deleteWorkspace: {
    title: "Delete {{name}}?",
    aboutTrash: "Moves to the Trash for everyone. Your chats are deleted.",
    aboutRecycleBin: "Moves to the Recycle Bin for everyone. Your chats are deleted.",
    submitTrash: "Move to Trash",
    submitRecycleBin: "Move to Recycle Bin",
    doneTrash: "Moved {{name}} to the Trash",
    doneRecycleBin: "Moved {{name}} to the Recycle Bin",
    // Shown only when the system Trash or Recycle Bin can't take the folder, after nothing was deleted.
    permanent: {
      title: "Delete {{name}} permanently?",
      aboutTrash: "The Trash can't take this folder. Deleting it can't be undone.",
      aboutRecycleBin: "The Recycle Bin can't take this folder. Deleting it can't be undone.",
      submit: "Delete permanently",
      done: "Deleted {{name}} permanently",
    },
  },
  // Over the box where you type a name before something is deleted for good.
  typeToConfirm: "Type {{name}} to confirm",

  // The technical lines of an error.
  errorDetails: {
    about: "The last log lines, without your user name.",
    report: "Report on GitHub",
  },

  clearSearch: "Clear search",
  // A choice that is planned and can't be chosen yet.
  soon: "Soon",
  // A menu button says its name and what is chosen, to a screen reader.
  chosen: "{{label}}: {{choice}}",
} as const;
