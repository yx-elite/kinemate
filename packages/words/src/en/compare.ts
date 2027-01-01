/** Comparing a changed STEP file with the one a module is on, and updating the module to it. `from`, `to` and `revision` are numbers of STEP files, such as "rev01". */
export const compare = {
  // The title of the page, in the browser's tab.
  pageTitle: "Compare · {{module}}",
  // A button, on the row of the newer file.
  open: "Compare",
  openWith: "Compare with {{revision}}",
  // The name of the button on the row of any other file, for a screen reader.
  pair: "Compare {{from}} with {{to}}",
  // On the card with the machine's facts, while a newer file waits.
  ready: {
    name: "New file",
    value: "{{revision}}, ready to compare",
  },
  // Under the newer file in the list of STEP files. A motion is one belt or one moving group.
  row: {
    toCheck_one: "{{count}} to check",
    toCheck_other: "{{count}} to check",
    carries_one: "{{count}} motion carries over",
    carries_other: "{{count}} motions carry over",
  },
  // After an import that waits. `current` is the file the module stays on.
  imported: "Imported {{revision}}. The module stays on {{current}}.",
  modes: {
    label: "View",
    // Both files on top of each other.
    overlay: "Overlay",
    // A line you drag, one file at each side of it.
    slider: "Slider",
    side: "Side by side",
  },
  view: "3D view of {{from}} and {{to}}",
  loading: "Comparing {{from}} and {{to}}…",
  noView: "This browser couldn't show the 3D view.",
  // Over the two halves of Side by side.
  before: "Before",
  after: "After",
  // Both halves show the machine from the same side.
  together: "Turn together",
  line: "Line between {{from}} and {{to}}",
  // The list of what changed.
  changes: "Changes",
  // The panel beside it, with the one you chose: a change, or a question to answer.
  panel: {
    change: "Change",
    check: "Check",
  },
  empty: "No change selected",
  emptyDetail: "Click a change in the list or the 3D view.",
  fromTo: "{{from}} → {{to}}",
  fold: "Collapse the changes",
  unfold: "Show the changes",
  shut: "Close the changes",
  resize: "Resize the changes",
  // The four sums, each a switch that leaves only its own kind in the list and in the 3D view.
  only: "Show only",
  sums: {
    moved: "Moved",
    reshaped: "New shape",
    added: "Added",
    removed: "Removed",
  },
  // With a button beside it that hides them. `number` is the count, written out.
  unchanged_one: "{{number}} unchanged part",
  unchanged_other: "{{number}} unchanged parts",
  toCheck: "To check",
  suggestedAnswer: "Suggested answer",
  // The same, once you gave one of your own.
  answer: "Answer",
  // On the answer Kinemate would give.
  suggested: "Suggested",
  others: "Other changes",
  // Motions with no question. `number` is the count, written out.
  carry_one: "{{number}} other motion carries over",
  carry_other: "{{number}} other motions carry over",
  carryAll_one: "{{number}} motion carries over",
  carryAll_other: "{{number}} motions carry over",
  carriesOver: "Carries over",
  // What changed has nothing to do with the motion.
  noMotion: "No motion",
  // The column for what a change means for the motion.
  motion: "Motion",
  // Which cycle of the machine a question is about: a fact beside "Stops at".
  cycle: "Cycle",
  // On the button that updates.
  stays: "{{revision}} stays until you update",
  update: "Update to {{revision}}",
  startFirst: "Start building to update.",
  // The card of one question or one change. `at` is its number in the list.
  card: {
    close: "Close",
    place: "{{at}} of {{all}}",
    previous: "Previous",
    next: "Next",
  },
  // What became of a part, in a word or two. `length` is written out, such as "20 mm".
  became: {
    moved: "Moved",
    movedBy: "Moved {{length}}",
    // `far` is one of the ways below, such as "20 mm up".
    went: "Moved {{far}}",
    wentTurned: "Moved {{far}} and turned",
    turned: "Turned",
    up: "{{length}} up",
    down: "{{length}} down",
    right: "{{length}} right",
    left: "{{length}} left",
    front: "{{length}} to the front",
    behind: "{{length}} to the back",
    longer: "{{length}} longer",
    shorter: "{{length}} shorter",
    reshaped: "New shape",
    // `name` is the name it had.
    reshapedWas: "New shape, was {{name}}",
    added: "Added",
    removed: "Removed",
    regrouped: "Other assembly",
    renamed: "New name",
  },
  // The names of what one question or one change is about.
  facts: {
    // What became of it.
    change: "Change",
    // Over how far it went on each axis: "0, -230, +50 mm".
    along: "Along X, Y, Z",
    name: "Name",
    parts: "Parts",
    size: "Size",
    inside: "Inside",
    drawnAt: "Drawn at",
    // `at` and `travel` are written out, such as "30 mm" and "70 mm".
    of: "{{at}} of {{travel}}",
    slides: "Slide, travel {{travel}}",
    turns: "Turn, travel {{travel}}",
  },
  // Under the new size, on the machine itself.
  was: "was {{size}}",
  // How often a part is there: "Side Stop × 2".
  times: "{{name}} × {{count}}",
  // Many parts of one thing that is still there, such as "Parts of Cable Tray".
  partsOf: "Parts of {{name}}",
  // The biggest of several things with different names, and how many names more: "Lamp and 2 more".
  andMore_one: "{{name}} and {{count}} more",
  andMore_other: "{{name}} and {{count}} more",
  // Under a part's name in the list of a change: the name it had before.
  hadName: "was {{name}}",
  // "SC-20-40 is now SC-20-80".
  isNow: "{{was}} is now {{is}}",
  // "Push Plate: 200 mm → 240 mm".
  sizeNow: "{{part}}: {{was}} → {{is}}",
  // The questions, each over its answers.
  asks: {
    travel: "How far does it travel now?",
    place: "Does the motion move with the drawing?",
    joins: "What does it move with?",
    which: "Which new part is it?",
    way: "Which way does it go now?",
    reach: "Where must it stop now?",
  },
  ask: {
    // Its parts or its cylinder have a new size.
    travel: {
      keep: "Keep {{travel}}",
      set: "Set {{travel}}",
      named: "From the new name",
      other: "Set another travel",
    },
    // The new file shows it somewhere else on its own travel.
    place: {
      why: "Drawn {{by}}",
      same: "Same motion",
      sameWhy: "Only the drawing changed",
      // The same, with the drawing read as another place on its travel: `at` is written out, such as "30 mm".
      sameAt: "Same motion, drawn at {{at}}",
      moved: "Move with the drawing",
    },
    // New parts inside something that moves.
    joins: {
      why: "New, inside {{holder}}",
      with: "Moves with {{name}}",
      still: "Stands still",
      other: "Another motion",
    },
    which: {
      why_one: "{{count}} new part fits",
      why_other: "{{count}} new parts fit",
      gone: "Its parts are gone",
      none: "No part",
      found: "{{found}} of {{all}} parts found",
    },
    way: {
      why: "Its parts went different ways",
      along: "Along {{axis}}",
      round: "Round {{axis}}",
      before: "As before",
    },
    // It takes or puts down something that is now at another place.
    reach: {
      takes: "Takes {{thing}} {{off}} away",
      puts: "Puts {{thing}} down {{off}} away",
      at: "Stop at {{at}}",
      keep: "Keep {{at}}",
      other: "Set another end",
      stopsAt: "Stops at",
      none: "No single step reaches it. Check the cycle after the update.",
    },
  },
  // Kinora's answer to one question, which waits for your yes.
  kinora: {
    name: "{{agent}}'s answer",
    ask: "Ask {{agent}}",
    looks: "{{agent}} is checking the change",
    suggests: "{{agent}} suggests",
    agrees: "{{agent}} agrees",
    accept: "Accept",
    accepted: "Accepted",
    unsure: "{{agent}} can't tell",
    failed: "{{agent}} could not answer",
    again: "Try again",
    nothing: "The run ended without an answer.",
    busy: "{{agent}} is checking another change",
    connect: "Connect an AI to ask {{agent}}",
  },
  // The dialog before the module changes files.
  dialog: {
    first: "Saved first",
    version: "Version {{version}}",
    // The note of that version, and the note on one that holds the work already.
    note: "Before {{revision}}",
    holds: "Has your current work",
    kept: "Kept",
    keptOf: "{{kept}} of {{all}} motions carry over",
    answers: "Answers",
    foot: "{{revision}} stays in Source files",
    done: "Updated to {{revision}}. Your work from before is {{version}}.",
  },
} as const;
