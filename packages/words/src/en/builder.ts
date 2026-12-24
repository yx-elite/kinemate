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

  // Each state has some of these: `chip` stands on a small button, `title` and `detail` in the card it
  // opens, and `reason` says over the page why you can't change the module.
  free: {
    chip: "Nobody is building",
    title: "Nobody is building",
    detail: "Start building to make changes. Others can still look.",
    reason: "Nobody is building this module.",
  },
  you: {
    chip: "Building: you",
    title: "You are building",
    detail: "Since {{time}}. Others can look, but not change.",
  },
  otherWindow: {
    chip: "Building: you, in another window",
    title: "You are building in another window",
    detail: "Only one window can make changes. Move building here to make them in this window.",
    reason: "You are building in another window.",
  },
  // Kinemate closed while you were building, and now looks whether another Kinemate of yours still builds.
  yourLast: {
    chip: "Building: you, checking",
    title: "Checking your last session",
    detail: "Your name is on this lock, on {{computer}}, but this Kinemate doesn't hold it. Kinemate is making sure no other Kinemate of yours still builds.",
    reason: "Kinemate is checking your last session.",
  },
  yourLastStopped: {
    chip: "Building: you, stopped",
    title: "Your last session stopped",
    detail: "Kinemate on {{computer}} closed before you stopped building. Resume to carry on. Otherwise others can take over about 2 minutes after it closed.",
    reason: "Your last session stopped while you were building.",
  },
  other: {
    chip: "Building: {{person}}",
    title: "{{person}} is building",
    detail: "On {{computer}}, since {{time}}.",
    // Their computer is quiet for a while. A timer runs beside this.
    detailQuiet: "On {{computer}}. Kinemate is checking that their Kinemate still runs. If it stays quiet, you can take over when the timer ends.",
    reason: "{{person}} is building this module.",
  },
  otherStopped: {
    title: "{{person}} stopped answering",
    detail: "On {{computer}}. Their Kinemate stopped answering, so you can take over.",
    reason: "{{person}} stopped answering. You can take over.",
  },
  // Someone builds, but the file that says who is damaged.
  unknown: {
    chip: "Building: unknown",
    title: "Someone is building",
    detail: "Kinemate can't read who, because the lock file is damaged. If it stays like this, you can take over when the timer ends.",
    reason: "Someone is building this module.",
  },
  unknownStopped: {
    title: "Nobody can tell who is building",
    detail: "The lock file stayed damaged, so you can take over.",
    reason: "Nobody can tell who is building. You can take over.",
  },

  // What you can do about it, on a button. `time` is how long you still have to wait, such as "1:05".
  steps: {
    start: "Start building",
    stop: "Stop building",
    here: "Build in this window",
    resume: "Resume building",
    resumeIn: "Resume building in {{time}}",
    // To build in place of someone who stopped answering.
    takeOver: "Take over",
    takeOverIn: "Take over in {{time}}",
  },

  // The strip over a module that someone else builds. A `reason` from above stands right after the first sentence.
  banner: { look: "You can look, but not change.", checking: "Kinemate is checking who builds this module." },

  // Saving a version of the module from the card.
  saveVersion: { title: "Save version", row: "Save version…" },

  // Asked when you stop building and no version keeps your changes.
  stop: {
    title: "Save a version before you stop?",
    about: "You made changes that no version keeps yet.",
    hint: "A version is a point you can go back to.",
    // Stops building without saving a version.
    dontSave: "Don't save",
  },
} as const;
