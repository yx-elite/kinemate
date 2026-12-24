/** Words of buttons and notes that mean the same wherever they stand. Take one only where it does this very thing. */
export const common = {
  cancel: "Cancel",
  close: "Close",
  done: "Done",
  back: "Back",
  save: "Save",
  rename: "Rename",
  // To see or go into something, such as a module. Not the state of being open.
  open: "Open",
  // To copy words, such as an address, so they can be pasted elsewhere.
  copy: "Copy",
  copied: "Copied",
  // To pick another one, such as another folder.
  change: "Change",
  tryAgain: "Try again",
  // The technical part of an error, shown on demand.
  details: "Details",
  // Said when a choice could not be saved. `why` is a whole sentence.
  notSaved: "Not saved. {{why}}",
  // On the edge of a panel.
  resizeEdge: "Drag to resize · Double-click to reset",
} as const;
