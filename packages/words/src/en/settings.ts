export const settings = {
  title: "Settings",
  // Kinemate keeps your settings in one file. Between these two stands what is wrong with it.
  broken: {
    title: "Kinemate cannot read your settings file.",
    help: "Fix the file, or delete it to start again with the default settings.",
  },
  profile: {
    name: "Profile",
    about: "How teammates see you in the workspaces you share.",
    title: "Name & picture",
    // "Build" is to work on a module. Only one person builds a module at a time.
    seen: "Teammates see them on the module you build and the files you save, from your next build.",
    saved: "Profile saved",
  },
  // `program` is the name of an AI program, such as Claude Code or Codex. A run is one time {{agent}} works for you.
  ai: {
    name: "AI settings",
    about: "Which AI runs {{agent}}, whether it works, and what it costs.",
    // Who pays for the AI you use.
    account: {
      title: "Account and limits",
      aboutPlan: "Read from {{program}}. Reading it doesn't use your plan.",
      aboutKey: "What your API key paid for runs on this computer.",
      // "Runs" is a noun here: how much the runs on this AI cost.
      aboutProgram: "What runs on {{program}} cost on this computer.",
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
      noPrice: "{{program}} says no price. Kinemate works it out from the tokens.",
      today: "Today",
      week: "This week",
      month: "This month",
    },
    spendingLimit: {
      name: "Spending limit per run",
      aboutPlan: "Only for runs you pay as you go. On a plan, its plan limits stop runs instead.",
      aboutExact: "A run stops when it costs this much. A normal run costs about $0.30, a big machine up to $1.",
      aboutEstimated: "A run stops when Kinemate's estimate of its cost reaches this much.",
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
      all: "Every limit your plan has. When one is full, runs wait until it resets.",
      // `time` is a time, such as "3:00 PM" or "Dec 24, 3:00 PM".
      lastRun: "As your last run left them, {{time}}. {{program}} couldn't read your plan just now.",
      notYet: "Shown once {{program}} can read your plan, or after your first run.",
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
      about: "What happens when {{agent}} changes the steps of your cycle.",
      ask: "Ask before {{agent}} changes the motion",
      // Accept is a button in the chat.
      asks: "Each change waits for your Accept, with a preview on the timeline.",
      atOnce: "Changes go in at once. Each one can be undone from the chat.",
    },
    // A skill is a hint for {{agent}} that you keep, with a short name you type after a slash, such as "/belts-run-right".
    skills: {
      title: "Skills",
      about: "Hints you kept to ask {{agent}} again. Type / in the chat to use one.",
      none: "No skills yet",
      noneAbout: "When you ask {{agent}} the same thing three times in a week, it offers to keep it as a skill.",
      delete: "Delete /{{skill}}",
      ask: "Delete /{{skill}}?",
      // The / list opens in the chat when you type a slash.
      deleteAbout: "It leaves the / list. Your chats stay as they are.",
      deleted: "Skill deleted",
    },
  },
  // Talking to Kinora. Not the language of the app.
  voice: {
    name: "Voice",
    // "Your words" are names and terms you teach it.
    about: "Talk to {{agent}} instead of typing: the speech model, the microphone and your words.",
  },
  usage: {
    name: "Usage",
    about: "Every AI run on this computer, by day and by provider, with what each cost. Teammates never see them.",
  },
  workspaces: {
    name: "Workspaces",
    about: "Where new workspaces go, the workspaces you opened, and the copies on this computer.",
    folders: { title: "Folders & recent", about: "Where new workspaces start and how Kinemate remembers them." },
    folder: {
      name: "Default folder",
      about: "Where new workspaces start.",
      change: "Change…",
      pickAbout: "New workspaces start in this folder. You can still pick another folder for each one.",
      use: "Use this folder",
      saved: "Default folder saved",
      // Under the folder's path, when you never chose one.
      picked: "Kinemate picked this one. Choose your own any time.",
    },
    // The workspaces you opened before, as Home lists them.
    recent: {
      name: "Recent list",
      about: "Clearing the list never deletes a folder.",
      clear: "Clear recent list",
      ask: "Clear the recent list?",
      warning: "Home forgets every workspace on it. The folders stay where they are, and you can open them again.",
      cleared: "Recent list cleared",
      empty: "Empty",
      count_one: "{{count}} workspace",
      count_other: "{{count}} workspaces",
    },
    computer: { title: "This computer", about: "Files only this computer uses. Teammates never see them." },
    // Copies of STEP files that Kinemate keeps on this disk.
    copies: {
      name: "Local copies",
      about: "Kept on this disk so processing is fast. Safe to clear: Kinemate makes them again.",
      clear: "Clear local copies",
      ask: "Clear the local copies?",
      warning: "Kinemate deletes this computer's copies of your STEP files and their fast reopen copies. The workspaces keep their own. The next processing copies the STEP file again and reads it from the start, so it takes longer once.",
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
    display: { title: "Display", about: "Theme, panels and text size." },
    theme: {
      name: "Theme",
      about: "Applies right away on this computer.",
      light: "Light",
      dark: "Dark",
      system: "Same as system",
      notSaved: "The theme was not saved. {{why}}",
    },
    seeThrough: { name: "See-through", about: "Frosted cards over the 3D view. Off is lighter." },
    // The cards beside the 3D view, such as the list of parts.
    panels: {
      name: "Panels",
      about: "Where they stand on the 3D pages. Drag a title or a name to move one.",
      sides: "Both sides",
      float: "Floating",
      // All of them on the right side. Not "everything is fine".
      right: "All right",
    },
    textSize: { name: "Text size", about: "The words in the panels beside the 3D view.", small: "Small", larger: "Larger" },
    language: {
      name: "Language",
      about: "Buttons, menus and messages. Part names stay as they are.",
      auto: "Same as this computer",
      notSaved: "The language was not saved. {{why}}",
    },
  },
  about: {
    name: "About",
    // One installed Kinemate, this one.
    about: "This copy of Kinemate.",
    app: { title: "Application", about: "Version, licence, and where settings are stored." },
    version: "Version",
    licence: "Licence",
    source: "Source code",
    report: "Report a problem",
    openIssue: "Open an issue on GitHub",
    file: "Settings file",
  },
} as const;
