/** What a machine is or lacks, in a few words, on its tile, its row and its page. */
export const machine = {
  noStepFile: "No STEP file yet",
  // `revision` is the number of a STEP file, such as "rev01".
  notProcessed: "{{revision}} isn't processed yet",
  noMotion: "No motion yet",
  // A file you picked or dropped that Kinemate can't read.
  notStep: "That isn't a STEP file. Choose a .step or .stp file.",
  // On the main button while a STEP file goes to its new module.
  sending: "Adding the file, {{percent}} %",
  opening: "Opening…",
  // What a 3D picture shows, for screen readers. Running: its cycle plays.
  running: "{{module}}, running",
  runningUnnamed: "The machine, running",
  takingPictures: "Taking pictures of the machine",
  // The numbers of a machine, one to a line, each with its name before it. `…Hint` shows when you point at the line.
  facts: {
    parts: "Parts",
    // How many of its parts are no copy of another one. It stands after how many there are: "748 · 312 different".
    different_one: "{{count}} different",
    different_other: "{{count}} different",
    differentHint: "Copies of a part count once as different",
    // Parts of the STEP file that the 3D model doesn't have.
    leftOut_one: "{{count}} left out",
    leftOut_other: "{{count}} left out",
    size: "Size",
    sizeHint: "Long × wide × high",
    // Before the name of the design program that made the STEP file.
    drawnIn: "Drawn in",
    drawnInHint: "The design program its STEP file names",
    // How long the machine takes to do its work once.
    cycle: "Cycle",
    // How often the cycle runs in an hour.
    anHour: "{{times}} an hour",
    anHourHint: "How often it runs in an hour without a stop",
    movingGroups: "Moving groups",
    movingGroupsHint: "Belts, slides and turns",
    // The steps of the machine's motion.
    steps: "Steps",
    // A film of the machine, made of shots.
    tour: "Tour",
    tourHint: "The showcase tour you made",
  },
  // The small picture of a machine's cycle. The times are written out, such as "70.7 s".
  cycle: {
    play: "Play",
    pause: "Pause",
    // How far the cycle is, and how long it is.
    at: "{{now}} of {{cycle}}",
    long: "Cycle, {{cycle}}",
    // For screen readers.
    picture: "The cycle, {{cycle}} long",
  },
  // Who builds a module now. Building is changing it, and only one person at a time can. Not responding: their computer stopped answering.
  builder: {
    you: "You",
    unknown: "Someone",
    youBuild: "You are building",
    youStopped: "You are building, not responding",
    builds: "{{person}} is building",
    stopped: "{{person}} is building, not responding",
  },
} as const;
