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
  // The logo, which leads to Home.
  logo: "Kinemate home",
  // The first page. Not the home folder of the computer.
  home: "Home",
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
    nameHint: "Saved in the shared workspace files, so teammates see your name and picture.",
    // The colour behind the picture.
    background: "Background",
    colours: { rose: "Rose", peach: "Peach", lemon: "Lemon", mint: "Mint", aqua: "Aqua", sky: "Sky", lilac: "Lilac", pink: "Pink" },
  },

  addModule: {
    title: "Add module",
    about: "One section of the machine. Its STEP file can also come later.",
    name: "Name",
    nameExample: "For example: Infeed",
    // The place you drop a file on. The two lines stand under each other: "Drop its STEP file", "or click to choose it".
    drop: "Drop its STEP file",
    orClick: "or click to choose it",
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
    about: "One folder for one customer job, with all its modules.",
    name: "Name",
    nameExample: "For example: Line 4 conveyor",
    submit: "Create workspace",
    // The folder it goes in, such as "~/Documents" or "Documents".
    savedIn: "Saved in {{folder}}",
    findingFolder: "Finding your default folder…",
    noFolder: "No folder yet",
    folder: { title: "Choose a folder", about: "Pick the folder that will hold the new workspace.", submit: "Use this folder" },
  },
  openWorkspace: {
    title: "Open a workspace",
    about: "Pick a folder that ends in .kinemate, or paste its path, such as a folder on a network share.",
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
    empty: "No folders in here.",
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
    removed: "{{name}} is off your list. Its folder is still there.",
    delete: "Delete workspace",
  },
  renameWorkspace: {
    title: "Rename workspace",
    // The folder on the disk as it will be called, such as "Line 4.kinemate".
    about: "Its folder becomes {{folder}}.",
    done: "Renamed to {{name}}",
    // The name changed, but the folder on the disk couldn't follow yet.
    kept: {
      building: "Renamed to {{name}}. Its folder keeps the old name while someone works in it. Rename again later to change it.",
      open: "Renamed to {{name}}. Its folder keeps the old name because another program uses a file in it. Close it and rename again.",
    },
    // The pencil beside the workspace's name, and the field it opens.
    action: "Rename {{name}}",
    field: "New name for {{name}}",
  },
  deleteWorkspace: {
    title: "Delete {{name}}?",
    about: "This deletes the workspace folder with every module, STEP file and version in it, for everyone who uses it. Your chats about its modules on this computer go too. It can't be undone.",
    submit: "Delete workspace",
    done: "Deleted {{name}}",
  },
  // Over the box where you type a name before something is deleted for good.
  typeToConfirm: "Type {{name}} to confirm",

  // The technical lines of an error.
  errorDetails: {
    about: "The last lines Kinemate wrote before it stopped. Your user name is left out.",
    report: "Report on GitHub",
  },

  clearSearch: "Clear the search",
  // A choice that is planned and can't be chosen yet.
  soon: "Soon",
  // A menu button says its name and what is chosen, to a screen reader.
  chosen: "{{label}}: {{choice}}",
} as const;
