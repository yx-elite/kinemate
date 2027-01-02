/**
 * Building: one person at a time may change a module, in one window. To build is to change the module in
 * Kinemate, not to make the real machine. `person` is someone's name, `computer` the name of their
 * computer, and `time` a time of day, such as "9:45 AM".
 */
export const builder = {
  // Before Kinemate knows who builds.
  checking: "Checking who builds…",
  // On the button when someone else builds, so you can only look. `who` is a whole line, such as "Alex is building".
  viewing: "Viewing · {{who}}",

  // In place of `chip` in a row with little room, after a dot that says how it stands. Someone else is their name alone.
  short: { you: "You", unknown: "Unknown" },

  // Each state has some of these: `chip` stands on a small button, `title` and `detail` in the card it
  // opens, and `reason` says over the page why you can't change the module.
  free: {
    chip: "Nobody is building",
    title: "Nobody is building",
    detail: "Start building to make changes.",
    reason: "Nobody is building this module.",
  },
  you: {
    chip: "Building: you",
    title: "You are building",
    detail: "Since {{time}}. Others can only view.",
  },
  otherWindow: {
    // Stands before "Build here" in one button.
    chip: "In another window",
    reason: "You are building in another window.",
  },
  // Kinemate closed while you were building, and now looks whether another Kinemate of yours still builds.
  yourLast: {
    chip: "Building: you, checking",
    title: "Checking your last session",
    detail: "Kinemate is checking that your last session on {{computer}} has ended.",
    reason: "Kinemate is checking your last session.",
  },
  yourLastStopped: {
    chip: "Building: you, stopped",
    title: "Your last session stopped",
    detail: "Kinemate closed on {{computer}}. Others can take over about 2 minutes after that.",
    reason: "Your last session stopped while you were building.",
  },
  other: {
    chip: "Building: {{person}}",
    title: "{{person}} is building",
    detail: "On {{computer}}, since {{time}}.",
    // Their computer is quiet for a while. A timer runs beside this.
    detailQuiet: "On {{computer}}, not responding. You can take over when the timer ends.",
    reason: "{{person}} is building this module.",
  },
  otherStopped: {
    title: "{{person}} is not responding",
    detail: "On {{computer}}. You can take over.",
    reason: "{{person}} is not responding. You can take over.",
  },
  // Someone builds, but the file that says who is damaged.
  unknown: {
    chip: "Building: unknown",
    title: "Someone is building",
    detail: "The lock file is damaged. You can take over when the timer ends.",
    reason: "Someone is building this module.",
  },
  unknownStopped: {
    title: "Builder unknown",
    detail: "The lock file is damaged. You can take over.",
    reason: "The builder is unknown. You can take over.",
  },

  // A newer Kinemate saved this module. This one shows it, and never changes it.
  newer: {
    chip: "Read-only",
    title: "Saved by a newer Kinemate",
    detail: "Update Kinemate to change this module.",
    reason: "A newer Kinemate saved this module.",
    // What this Kinemate can't read, so it doesn't show it. `parts` is a list of the names below.
    hidden: "Not shown: {{parts}}",
    parts: { motion: "motion", look: "look", placement: "placement", draft: "{{agent}}’s draft", versions: "versions" },
    // A button that opens the download page of the newest Kinemate.
    update: "Get update",
    // In the place of a module this Kinemate can't open at all.
    cantOpen: "Update Kinemate to open",
    // The same on a page of its own.
    cantOpenAbout: "A newer Kinemate saved it. Update Kinemate to open it.",
  },

  // What you can do about it, on a button. `time` is how long you still have to wait, such as "1:05".
  steps: {
    start: "Start building",
    stop: "Stop building",
    here: "Build here",
    resume: "Resume building",
    resumeIn: "Resume building in {{time}}",
    // To build in place of someone who stopped answering.
    takeOver: "Take over",
    takeOverIn: "Take over in {{time}}",
  },

  // The strip over a module that someone else builds. A `reason` from above stands right after the first sentence.
  banner: { look: "You can only view it.", checking: "Kinemate is checking who builds this module." },

  // Saving a version of the module from the card.
  saveVersion: { title: "Save version", row: "Save version…" },

  // Asked when you stop building and no version keeps your changes.
  stop: {
    title: "Save a version before you stop?",
    about: "Your latest changes are not in a version.",
    hint: "You can restore a version at any time.",
    // Stops building without saving a version.
    dontSave: "Don't save",
  },
} as const;
