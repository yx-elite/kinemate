export const settings = {
  title: "Settings",
  // Kinemate keeps your settings in one file. Between these two stands what is wrong with it.
  broken: {
    title: "Kinemate cannot read your settings file.",
    help: "Fix the file, or delete it to start again with the default settings.",
  },
  profile: {
    name: "Profile",
    about: "How teammates see you in shared workspaces.",
    title: "Name & picture",
    // "Build" is to work on a module. Only one person builds a module at a time.
    seen: "Teammates see changes once you next start building.",
    saved: "Profile saved",
  },
  // `program` is the name of an AI program, such as Claude Code or Codex. A run is one time {{agent}} works for you.
  ai: {
    name: "AI settings",
    about: "The AI that runs {{agent}}, and its cost.",
    // Who pays for the AI you use.
    account: {
      title: "Account and limits",
      aboutPlan: "Read from {{program}}, without using your plan.",
      aboutKey: "API key costs on this computer.",
      // "Runs" is a noun here: how much the runs on this AI cost.
      aboutProgram: "Cost of {{program}} runs on this computer.",
      // A title. The name of the plan and an email address stand under it.
      signedInAs: "Signed in as",
      // A title. Under it stands what pays: an API key, or a program's name.
      paidBy: "Paid by",
      // A tag: a monthly plan pays, not each run by itself.
      plan: "Plan",
      payAsYouGo: "Pay as you go",
      // Shown while the plan's own name isn't known, such as "Claude Code plan".
      programPlan: "{{program}} plan",
      readingPlan: "Reading your plan…",
      key: "API key",
      keyKept: "Kept in this computer's keychain",
      paidThrough: "Paid through your own {{program}} setup",
      allRuns: "All runs",
      // A link to the Usage page.
      usage: "Usage ›",
    },
    // Money spent, in three stretches of time.
    spent: {
      name: "Spent",
      // A tag: the price is a guess.
      estimated: "Estimated",
      noPrice: "Calculated from the tokens. {{program}} reports no price.",
      today: "Today",
      week: "This week",
      month: "This month",
    },
    spendingLimit: {
      name: "Spending limit per run",
      aboutPlan: "For pay-as-you-go runs only. Plan limits apply instead.",
      aboutExact: "Stops a run at this cost. Typical cost: $0.30 to $1.",
      aboutEstimated: "Stops a run at this estimated cost.",
      switch: "Stop a run at a spending limit",
      amount: "Spending limit",
      // Beside the switch: it is off, because a plan has limits of its own.
      offOnPlan: "Off on a plan",
      // Beside the switch while it is on. The amounts to choose from stand at the end of the line.
      stopAt: "Stop a run at",
      none: "No limit",
    },
    // A plan lets you use an AI only so much in a stretch of time. After that stretch it starts again at zero.
    planLimits: {
      name: "Plan limits",
      all: "When one is full, runs wait until it resets.",
      // `time` is a time, such as "3:00 PM" or "Dec 24, 3:00 PM".
      lastRun: "From your last run, {{time}}. {{program}} couldn't read your plan.",
      notYet: "Available once {{program}} reads your plan, or after a run.",
      reading: "Reading…",
      // When Kinemate last read them, in the past.
      readAt: "Read {{time}}",
      readNow: "Read now",
      // Whether the plan goes on for extra money once a limit is full.
      extra: "Extra usage",
      extraOn: "On",
      extraOff: "Off",
      // After a limit's name. `time` is a time, with the day when it isn't today, such as "Thu 3:00 PM".
      resets: "resets {{time}}",
      // Names of limits: how long each one counts. `model` is an AI model, such as "Opus". The short one stands in the side panel.
      fiveHour: "5-hour",
      weekly: "Weekly",
      weeklyAll: "Weekly, all models",
      weeklyOf: "Weekly, {{model}}",
      weeklyOfShort: "Weekly {{model}}",
    },
    changes: {
      title: "{{agent}}’s changes",
      // The cycle is everything the machine does, once. Its steps stand on the timeline.
      ask: "Ask before {{agent}} changes the motion",
      // Accept is a button in the chat.
      asks: "Preview each change, then accept or reject it.",
      atOnce: "Changes apply immediately. Undo them in the chat.",
    },
    // A skill is a hint for {{agent}} that you keep, with a short name you type after a slash, such as "/belts-run-right".
    skills: {
      title: "Skills",
      about: "Saved requests. Type / in the chat to use one.",
      none: "No skills yet",
      noneAbout: "{{agent}} offers to save requests you repeat.",
      delete: "Delete /{{skill}}",
      ask: "Delete /{{skill}}?",
      // The / list opens in the chat when you type a slash.
      deleteAbout: "Removed from the / list. Your chats are kept.",
      deleted: "Skill deleted",
    },
  },
  // Talking to Kinora. Not the language of the app.
  voice: {
    name: "Voice",
    // The vocabulary is names and terms you teach it.
    about: "Speech model, microphone and vocabulary.",
  },
  usage: {
    name: "Usage",
    about: "AI runs and costs on this computer. Teammates can't see them.",
  },
  workspaces: {
    name: "Workspaces",
    about: "Default folder, recent list and local copies.",
    folders: { title: "Folders & recent", },
    folder: {
      name: "Default folder",
      about: "Where new workspaces start.",
      change: "Change…",
      pickAbout: "You can still choose another folder for each workspace.",
      use: "Use this folder",
      saved: "Default folder saved",
      // Under the folder's path, when you never chose one.
      picked: "Set by Kinemate.",
    },
    // The workspaces you opened before, as the first page lists them.
    recent: {
      name: "Recent list",
      about: "Clearing the list never deletes a folder.",
      clear: "Clear recent list",
      ask: "Clear the recent list?",
      warning: "Removes every workspace from the list.",
      cleared: "Recent list cleared",
      empty: "Empty",
      count_one: "{{count}} workspace",
      count_other: "{{count}} workspaces",
    },
    computer: { title: "This computer", about: "Files used only on this computer." },
    // Copies of STEP files that Kinemate keeps on this disk.
    copies: {
      name: "Local copies",
      about: "Speed up processing. Safe to clear.",
      clear: "Clear local copies",
      ask: "Clear the local copies?",
      warning: "Your workspaces keep their STEP files. The next processing takes longer.",
      cleared: "Local copies cleared",
      empty: "Empty",
      files_one: "{{count}} STEP file",
      files_other: "{{count}} STEP files",
    },
  },
  // How the app itself looks. Not the module page Look, which is about the machine.
  appearance: {
    name: "Appearance",
    about: "How Kinemate looks on this computer.",
    display: { title: "Display", },
    theme: {
      name: "Theme",
      light: "Light",
      dark: "Dark",
      system: "Same as system",
      notSaved: "The theme was not saved. {{why}}",
    },
    seeThrough: { name: "Transparency", about: "Frosted cards over the 3D view. Off is faster." },
    // The cards beside the 3D view, such as the list of parts.
    panels: {
      name: "Panels",
      about: "Drag a panel's title to move it.",
      sides: "Both sides",
      float: "Floating",
      // All of them on the right side.
      right: "Right side",
    },
    textSize: { name: "Text size", about: "In the panels beside the 3D view.", small: "Small", larger: "Larger" },
    language: {
      name: "Language",
      about: "Part names are not translated.",
      auto: "Same as this computer",
      notSaved: "The language was not saved. {{why}}",
    },
  },
  about: {
    name: "About",
    // One installed Kinemate, this one.
    about: "Version, licence and settings file.",
    app: { title: "Application", },
    version: "Version",
    licence: "Licence",
    source: "Source code",
    report: "Report a problem",
    openIssue: "Open an issue on GitHub",
    file: "Settings file",
  },
} as const;
