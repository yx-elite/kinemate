/** A workspace with its modules, and a module's own page. A module is one section of a machine, with its own STEP files. */
export const workspace = {
  // In place of a page that can't open.
  missing: {
    title: "Can't open",
    workspace: "Kinemate can't open this workspace",
    module: "Kinemate can't open this module",
    page: "Kinemate can't show this page",
    noPage: "There is no page here",
    noPageAbout: "The address may have a typo, or be from another version of Kinemate.",
    back: "Back to all workspaces",
  },
  modules: "Modules",
  addModule: "Add module",
  // Before the first module.
  empty: {
    title: "No modules yet",
    // Infeed and Gripper are names someone could give.
    detail: "A module is one section of the machine, such as Infeed or Gripper. Add one, then import its STEP file on its page.",
  },
  // The ways to show the modules.
  views: {
    label: "Show modules as",
    grid: "Grid",
    // One big machine at a time.
    showroom: "Showroom",
    list: "List",
  },
  // The arrows of the Showroom.
  moduleBefore: "Module before",
  moduleAfter: "Module after",
  // The heads of the columns in the list.
  columns: {
    module: "Module",
    parts: "Parts",
    // How long the machine takes to do its work once.
    cycle: "Cycle",
    version: "Version",
    // When someone last changed the module.
    changed: "Changed",
  },
  // It stays in front of the others.
  pinned: "Pinned",
  // Modules whose file is damaged. `problem` says what is wrong with the one in `folder`.
  broken: {
    file: "Can't read module.json",
    modules_one: "Can't read {{count}} module",
    modules_other: "Can't read {{count}} modules",
    why: "{{folder}}: {{problem}}",
  },
  // Opens the module's Model page.
  openIn3d: "Open in 3D",
  // Copies where the module's folder is on the disk.
  copyPath: "Copy folder path",
  // The "..." menu of a module, and its dialogs.
  menu: {
    more: "More actions for {{module}}",
    rename: "Rename…",
    delete: "Delete module…",
  },
  rename: {
    title: "Rename module",
    about: "Its folder stays modules/{{folder}}.",
    name: "Name",
    done: "Renamed to {{module}}",
  },
  delete: {
    title: "Delete {{module}}?",
    about: "Its folder is modules/{{folder}}.",
    what: "This deletes the module with all its STEP files and versions, for everyone who opens this workspace. Your chats about it on this computer go too. It can't be undone.",
    action: "Delete module",
    done: "Deleted {{module}}",
  },
  // The panel beside the modules that says more about one of them.
  details: {
    name: "Details",
    of: "Details of {{module}}",
    hide: "Hide details",
    resize: "Resize details",
    open: "Open {{module}}",
    openModule: "Open module",
    cycle: "Cycle",
    // Where the module's folder is.
    location: "Location",
    versions: "Versions",
    newestVersions: "Newest versions",
    stepFiles: "STEP files",
    newestStepFiles: "Newest STEP files",
    // Leads to all versions, or all STEP files, and says how many there are.
    all: "All {{all}}",
    // To keep a module in front of the others.
    pin: "Pin to the top",
    pinOne: "Pin {{module}}",
    unpin: "Unpin",
    unpinOne: "Unpin {{module}}",
  },
  // A module's own page, with its machine. `revision` is the number of a STEP file, such as "rev01".
  overview: {
    about: "A module of {{workspace}}. Its folder is modules/{{folder}}.",
    notReady: "The 3D preview shows here once {{revision}} is processed.",
    // The place for the first STEP file. The second line goes on from the first.
    dropTitle: "Drop a STEP file here",
    dropDetail: "or click to choose one. The machine shows here once it is processed.",
    dropLabel: "Import a STEP file",
    noMachine: "No machine yet",
    noMachineDetail: "It shows here once a STEP file is imported and processed.",
    openOne: "Open {{revision}} in 3D",
    preview: "3D preview of {{revision}}",
    previewFailed: "This browser couldn't show the 3D preview.",
    modelFacts: "Model facts",
    motionFacts: "Motion facts",
    addMotion: "Add motion",
  },
  // A list of STEP files or versions, newest first.
  records: {
    // On the newest one.
    latest: "Latest",
    all: "Show all {{all}}",
    fewer: "Show fewer",
  },
  // The STEP files of a module. Each one is a revision.
  files: {
    title: "Source files",
    about: "Each STEP file you import is kept as a revision.",
    import: "Import STEP",
    list: "Revisions",
    first: "Your first import becomes {{revision}}.",
    uploading: "Uploading, {{percent}} %",
    saving: "Saving…",
    importing: "Importing {{file}}",
    imported: "Imported as {{revision}}",
    same: "Same file as {{revision}}. Nothing new was saved.",
    cancelled: "Import cancelled. Nothing was saved.",
    failed: "Kinemate couldn't import the file.",
  },
  // How far a STEP file is on its way to a 3D model.
  processing: {
    title: "Processing",
    // The names of the steps, in the order they run.
    steps: {
      scan: "Reading the parts tree",
      cut: "Cutting into pieces",
      read: "Reading the file",
      shapes: "Building shapes",
      parts: "Making the part list",
      triangles: "Making triangles",
      model: "Making the 3D model",
      // A lighter model, for a machine that is far away.
      far: "Making the far view",
    },
    stepList: "Steps",
    // A step before the others, which has run already.
    contents: "Table of contents",
    stepDone: "Done",
    // Other files are processed first.
    waiting: "Waiting its turn",
    reading: "Reading the parts tree of {{revision}}",
    working: "Processing {{revision}}",
    // `person` works on another computer.
    readingElsewhere: "{{person}}'s computer is reading the parts tree of {{revision}}",
    workingElsewhere: "{{person}}'s computer is processing {{revision}}",
    // A big file is cut into pieces, which are read one after the other. A shape is a part as it is drawn once, however many copies it has.
    pieces_one: "{{done}} of {{count}} pieces",
    pieces_other: "{{done}} of {{count}} pieces",
    shapes_one: "{{done}} of {{count}} shapes",
    shapes_other: "{{done}} of {{count}} shapes",
    pieceByPiece: "Piece by piece",
    // The number of the piece that is read now, and how many there are.
    pieceNow: "Piece by piece · {{piece}} of {{all}}",
    // Both are written out, such as "19 GB".
    memory: "This file needs about {{needs}} of memory and this computer has {{has}}.",
    time: "{{minutes}} min {{seconds}} s",
  },
  // One line under a STEP file that isn't ready.
  status: {
    processing: "Processing",
    starting: "Starting",
    notProcessed: "Not processed",
    // A button: to make the 3D model of a STEP file.
    process: "Process",
    details: "Details for {{revision}}",
  },
} as const;
