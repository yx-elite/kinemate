/** The desktop app itself, outside its pages: the start screen, the menu of a Mac and what it says when it can't start. */
export const desktop = {
  // The small window you see while Kinemate starts.
  start: {
    licence: "Open source, Apache 2.0 licence",
    news: "What’s new",
    // Under the first four lines of the news.
    more_one: "and {{count}} more",
    more_other: "and {{count}} more",
    // What it does now, beside the bar. The engine is the part of Kinemate that does the work.
    engine: "Starting the engine",
    workspaces: "Opening your workspaces",
    page: "Loading the first page",
    // When one of the three takes more than 8 seconds.
    slow: "Starting takes longer than usual",
  },
  // What a person can do now, one short line each. The words between ** stand out: what you do.
  news: {
    cycles: "**Add** several cycles",
    samples: "**Download** sample machines",
    share: "**Share** a machine as one file",
    video: "**Record** a video of the cycle",
    tabs: "**Group** and pin your tabs",
    panels: "**Arrange** the panels",
    versions: "**Save** and restore versions",
    voice: "**Speak** instead of typing",
    programs: "**Choose** from five AI programs",
  },
  // The menu at the top of a Mac's screen. Take the words Apple itself uses in your language.
  // The right-click menu of a text field takes its words from here too, also on Windows.
  menu: {
    about: "About Kinemate",
    hide: "Hide Kinemate",
    hideOthers: "Hide Others",
    showAll: "Show All",
    quit: "Quit Kinemate",
    edit: "Edit",
    undo: "Undo",
    redo: "Redo",
    cut: "Cut",
    copy: "Copy",
    paste: "Paste",
    pasteAsText: "Paste and Match Style",
    delete: "Delete",
    selectAll: "Select All",
    substitutions: "Substitutions",
    showSubstitutions: "Show Substitutions",
    smartQuotes: "Smart Quotes",
    smartDashes: "Smart Dashes",
    textReplacement: "Text Replacement",
    speech: "Speech",
    startSpeaking: "Start Speaking",
    stopSpeaking: "Stop Speaking",
    window: "Window",
    minimise: "Minimize",
    zoom: "Zoom",
    front: "Bring All to Front",
  },
  // The box that says why Kinemate could not start, or can't go on. The helper is the part of it that runs unseen.
  failed: {
    title: "Kinemate could not start",
    // The helper stopped while Kinemate was open. Kinemate quits after this box.
    gone: "Kinemate has to close",
    stopped: "The helper stopped (exit code {{code}}).",
    // The system ended it. The signal is a name such as SIGKILL.
    signal: "The helper stopped ({{signal}}).",
    late: "The helper did not answer within 3 minutes.",
    // The place of a file stands on the next line.
    log: "See the log file:",
  },
} as const;
