/** Words of buttons and notes that mean the same wherever they stand. Take one only where it does this very thing. */
export const common = {
  cancel: "Cancel",
  close: "Close",
  done: "Done",
  back: "Back",
  save: "Save",
  rename: "Rename",
  // Over the box where you type the name of a module or a workspace.
  name: "Name",
  // To see or go into something, such as a module. Not the state of being open.
  open: "Open",
  // To copy words, such as an address, so they can be pasted elsewhere.
  copy: "Copy",
  copied: "Copied",
  // To take back the last change.
  undo: "Undo",
  // To start and stop the machine's motion, or the film of it.
  play: "Play",
  pause: "Pause",
  // On a button that opens the chat with the agent.
  chat: "Chat with {{agent}}",
  // To pick another one, such as another folder.
  change: "Change",
  tryAgain: "Try again",
  // A link to the web page that says what changed in a version of Kinemate.
  whatsNew: "What’s new",
  // The technical part of an error, shown on demand.
  details: "Details",
  // Said when a choice could not be saved. `why` is a whole sentence.
  notSaved: "Not saved. {{why}}",
  // Between facts that stand in one line, such as "closer, cuts in". It ends with its own space, if the language has one there.
  comma: ", ",
  // A value with its unit, such as "80%", "45°" or "1.60 m". Put the unit where your language has it.
  percent: "{{value}}%",
  degrees: "{{value}}°",
  metres: "{{value}} m",
  mm: "{{value}} mm",
  // A unit alone, inside the box where you type its number. The speeds say how far a slide goes in a second, and how far a turn turns.
  unit: { metres: "m", mm: "mm", degrees: "°", seconds: "s", speed: "mm/s", turnSpeed: "°/s" },
  // From when to when, in seconds.
  times: {
    to: "{{from}} to {{to}} s",
    arrow: "{{from}} → {{to}} s",
    // `long` is how long it takes, such as "89.20 s → 89.70 s (0.50 s)".
    exact: "{{from}} s → {{to}} s ({{long}} s)",
  },
  // Said of a change that made nothing different.
  asItWas: "unchanged",
  // On the edge of a panel.
  resizeEdge: "Drag to resize · Double-click to reset",
} as const;
