/** The saved versions of a module, and saving, bringing back and deleting one. `version` is a version's number, such as "v003", and `revision` a STEP file's, such as "rev01". */
export const versions = {
  // Under the title of the Versions page.
  about: "Fixed points of {{module}} you can go back to.",
  // The list of every version.
  saved: "Saved versions",
  savedAbout: "View a version, or bring it back. Restore saves your work first.",
  // What the list says before the first version.
  none: {
    title: "No versions yet",
    // For the person who builds the module, and for one who only looks at it.
    builder: "A version keeps the machine as it is now: its STEP file, motion and look. Save one before a big change, and you can always go back.",
    viewer: "A version keeps the machine as it is now: its STEP file, motion and look. Start building to save the first one.",
  },
  // One version in a list.
  noNote: "No note",
  // In the place of the note, when the version's file is damaged or a newer Kinemate saved it. Under it stands why.
  broken: "Can't read this version",
  madeFrom: "Made from {{revision}}",
  current: "Current",
  currentHint: "The module is just like this version now.",
  // After the note of a version, or alone. `date` is a day.
  savedBy: "saved by {{person}}, {{date}}",
  // The card on a module's Overview, with the newest versions.
  card: {
    title: "Versions",
    about: "Each version is a fixed point you can go back to.",
    none: "No saved versions yet",
    first: "Your first save becomes {{version}}.",
    // Leads to the Versions page.
    more: "View or restore",
  },
  save: {
    action: "Save version",
    saved: "Saved as {{version}}",
    same: "This is saved already, as {{version}}. Nothing new was saved.",
    failed: "Kinemate couldn't save the version.",
    // When someone presses the save keys of other programs. `keys` are the keys that save a version.
    byItself: "Kinemate saves every change by itself. To keep a point you can go back to, save a version ({{keys}}).",
    startFirst: "Start building to save a version.",
  },
  // A note is one line someone writes beside a version.
  note: {
    name: "Note",
    optional: "Optional",
    example: "Before the gripper change",
    enterSaves: "Enter saves, with or without a note.",
    edit: "Edit note…",
    add: "Add note…",
    title: "Note for {{version}}",
    about: "One line that says what this version is.",
    emptyRemoves: "Leave it empty to remove the note.",
    suchAs: "Such as what you were about to change.",
    save: "Save note",
    saved: "Saved the note of {{version}}",
    removed: "Removed the note of {{version}}",
  },
  // To look at a version in 3D.
  view: "View",
  viewOne: "View {{version}}",
  // Restore brings a version back: the module becomes as it was then.
  restore: {
    action: "Restore",
    menu: "Restore…",
    one: "Restore {{version}}",
    title: "Restore {{version}}?",
    savesFirst: "Your work is saved first. You can go back any time.",
    // Shown only while a draft waits: a whole motion of {{agent}}'s that waits for your Accept.
    draft: "{{agent}}’s draft isn’t kept.",
    // `before` is the version that keeps your work: a new one, or the newest one, which had it already.
    doneSaved: "Restored {{version}}. Your work from before is saved as {{before}}.",
    doneKept: "Restored {{version}}. Your work from before is in {{before}}.",
  },
  // The "..." menu of a version.
  more: "More actions for {{version}}",
  delete: {
    menu: "Delete version…",
    action: "Delete version",
    one: "Delete {{version}}",
    title: "Delete {{version}}?",
    about: "Made from {{revision}}, saved by {{person}}.",
    what: "It is gone for everyone who opens this workspace, and its number is never used again.",
    done: "Deleted {{version}}",
  },
  // What happened to a module, by day. Building is changing it, and only one person at a time can.
  history: {
    title: "History",
    about: "Who built, saved and restored, newest first.",
    // `day` is such as "Today" or "Dec 12".
    day: "History, {{day}}",
    none: "Nothing happened yet",
    noneAbout: "When someone builds, saves a version or restores one, it shows here with their name and the time.",
    started: "{{person}} started building",
    // `time` is such as "24 min" or "less than a minute".
    built: "{{person}} built for {{time}}",
    stopped: "{{person}} stopped building",
    // `from` is the person who built before, or the name of a computer.
    tookOverFrom: "{{person}} took over from {{from}}",
    tookOver: "{{person}} took over",
    saved: "{{person}} saved {{version}}",
    deleted: "{{person}} deleted {{version}}",
    restored: "{{person}} restored {{version}}",
    // `before` is the version that keeps the work from before.
    restoredKept: "{{person}} restored {{version}} (the work before is in {{before}})",
    // In place of the number of a version, when it isn't known.
    unknownVersion: "a version",
    // After what happened: the name of the computer it happened on.
    onComputer: "on {{computer}}",
    more: "Show more",
    // How many things the list shows, of how many there are.
    shown: "{{shown}} of {{total}}",
  },
} as const;
