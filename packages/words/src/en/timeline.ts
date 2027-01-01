/**
 * The motion timeline: its rows, its steps, a step's card and the words that say what a step does. A step is
 * one move of the machine, such as "the lift goes up". What a step does after a name, such as "Pop-up to 100 mm",
 * is in `motion.step`. The names of belts, groups, stations and carried things are the machine's own.
 */
export const timeline = {
  // A name and what is said about it, such as "Pop-up: Extends 0 → 25 mm".
  about: "{{name}}: {{says}}",

  // What a step does, with the name of what moves standing before it, on another line or as a title.
  does: {
    // A slide, such as a cylinder's rod, goes out of its body or back into it.
    extends: "Extends {{from}} → {{to}} mm",
    retracts: "Retracts {{from}} → {{to}} mm",
    staysAt: "Stays at {{at}} mm",
    turns: "Turns {{from}}° → {{to}}°",
    // A belt.
    runs: "Runs forward",
    runsTo: "Runs forward to {{station}}",
    // A carried thing, such as a pallet, changes hands: `to` holds it from now on.
    leaves: "Leaves the machine",
    setDown: "Is set down",
    setDownAt: "Is set down at {{station}}",
    passes: "Passes to {{to}}",
    passesAt: "Passes to {{to}} at {{station}}",
    // Onto another carried thing, such as a carton onto its pallet.
    onto: "Goes onto {{to}}",
    ontoAt: "Goes onto {{to}} at {{station}}",
  },
  // The same in two parts: a small name, and under it a value, such as "Turns" and "30.4° → 36.4°", or "Runs to" and "Station 1".
  fact: {
    extends: "Extends",
    retracts: "Retracts",
    staysAt: "Stays at",
    turns: "Turns",
    mm: "{{from}} → {{to}} mm",
    degrees: "{{from}}° → {{to}}°",
    runsTo: "Runs to",
    // Runs: Forward.
    runs: "Runs",
    forward: "Forward",
    // Leaves: The machine.
    leaves: "Leaves",
    machine: "The machine",
    // Is set down: at a station's name, or on the ground.
    setDown: "Is set down",
    onGround: "On the ground",
    passes: "Passes to",
    onto: "Goes onto",
    // When in the cycle the step runs. Its value is two times.
    when: "When",
  },
  // The very short words on a step's bar. A belt runs to a station, or just runs. A carried thing leaves the machine.
  label: { runsTo: "to {{station}}", runs: "runs", leaves: "leaves" },
  // When a step starts: first in the cycle, after another step ends, or with it, at the same moment. Often it stands after what the step does. `name` is what moves in the other step.
  start: {
    first: "first",
    firstWait: "first, wait {{seconds}}\u00a0s",
    after: "after {{name}}",
    afterWait: "after {{name}}, wait {{seconds}}\u00a0s",
    with: "with {{name}}",
    withWait: "with {{name}}, wait {{seconds}}\u00a0s",
  },

  // The headings over the rows. The others are the names of stations and robots.
  sections: {
    // Conveyor belts.
    belts: "Belts",
    movingGroups: "Moving groups",
    // Moving groups that stand near no station.
    noStation: "Not at a station",
    // Pulleys are the wheels a belt runs over. These turn only because their belt runs.
    pulleys: "Coupled pulleys",
    // What the machine carries, such as pallets and cartons.
    carried: "Carried",
    // What this cycle doesn't move, while another cycle of the machine does.
    atRest: "Not in this cycle",
  },
  row: {
    // Over a pulley's row.
    turnsWith: "Turns with {{belt}}",
    // On a pulley's row, each time its belt runs.
    follows: "follows {{belt}}",
    // One time round of an arm that does the same again and again.
    round: "Round {{n}}",
    addStep: "Add a step for {{name}} here",
    // To approve: an engineer says that a step is right.
    approve: "Approve {{name}}",
    approveAll: "Approve every step of this row",
    someApproved: "Some steps approved. Click to approve all.",
  },
  // After a step on its bar, for screen readers, such as "Pop-up to 100 mm, 0.5 s, first, approved".
  bar: { approved: "approved", waiting: "change proposed by {{agent}}" },
  // On a row's check and on a step's button. A click takes the approval away.
  approved: "Approved. Click to remove approval.",
  approvedBy: "Approved by {{name}}. Click to remove approval.",

  chart: {
    rows: "Rows",
    steps: "Steps on the timeline",
    find: "Find a part",
    // How many rows of all a search found.
    found: "{{found}} of {{all}}",
    // The heading over the checks that approve a row: very short, two letters wide.
    ok: "OK",
    okHint: "Approved",
    // The scale of seconds over the rows.
    ruler: "Ruler",
    // The playhead is the upright line that shows which moment of the cycle you see.
    // The cycle time you aim for, on the ruler. `time` is such as "60 s".
    target: "Target {{time}}",
    inSight: "Visible part of the cycle",
    zoomOut: "Zoom out",
    zoomIn: "Zoom in",
    fit: "Fit the whole cycle",
  },
  // The numbered list of steps. The last two are for screen readers: a step that is over, and one that runs now.
  list: { name: "Steps", done: "done", running: "running" },

  // The bar over the timeline, with the buttons that play the cycle: all the machine does once.
  dock: {
    name: "Timeline",
    resize: "Resize the timeline",
    fold: "Collapse timeline",
    unfold: "Expand timeline",
    toStart: "Go to start",
    nextStep: "Next step",
    // The cycle starts again when it ends.
    loop: "Loop",
    pauseEach: "Pause after each step",
    speed: "Speed",
    speedNow: "Speed: {{speed}}",
    speedHint: "Playback speed",
    time: "Time in the cycle",
    // Where the playhead is, and how long the cycle is.
    clock: "{{now}} / {{cycle}} s",
    // What the 3D view shows: the camera view, which is what the tour's camera films, or the free view, which is whatever you look at.
    view: "View mode",
    freeView: "Free view",
    // While the cycle plays: how many things move now, or that none does.
    moving_one: "{{count}} moving",
    moving_other: "{{count}} moving",
    waiting: "Waiting",
    hint: "Click a step to open it.",
    hintZoom: "Click a step to open it. Pinch, or Ctrl and scroll, to zoom.",
    // After it stands how many steps or shots: "Kinora’s draft · 12 steps". A draft is a whole motion that waits for your Accept.
    draft: "{{agent}}’s draft",
    change: "{{agent}}’s change",
    acceptAll: "Accept all",
    acceptAllHint: "Save {{agent}}’s whole draft",
    // The steps with no slack: if one of them takes longer, the whole cycle does.
    criticalPath: "Critical path",
    criticalPathHint: "Show the steps that decide the cycle time",
    decide_one: "{{count}} step decides the cycle time",
    decide_other: "{{count}} steps decide the cycle time",
    // The thin lines from a step to those that start after it.
    lines: "Show dependency lines",
    showAs: "Show the cycle as",
    // The two ways to show the cycle: as bars over time, or as a list.
    timeline: "Timeline",
    steps: "Steps",
  },
  // A machine can have several cycles, such as a normal one and one for bad parts. Each has its own name, steps and time.
  cycles: {
    name: "Cycles",
    add: "New cycle",
    newCopy: "Copy of this cycle",
    newEmpty: "Empty",
    newAsked: "Ask {{agent}}",
    // The one that opens first, and shows on the module's picture.
    mainSays: "{{cycle}}, the main cycle",
    duplicate: "Duplicate",
    setMain: "Set as main",
    // The cycles stand side by side.
    moveLeft: "Move left",
    moveRight: "Move right",
    newNameOf: "New name of {{cycle}}",
    // Begins your message to Kinora about the new, empty cycle that is open. You write on after it.
    askWords: "Make the steps of this cycle with the groups that are there. It does this: ",
    delete: {
      menu: "Delete…",
      title: "Delete {{cycle}}?",
      about_one: "A cycle with {{count}} step.",
      about_other: "A cycle with {{count}} steps.",
      what: "This deletes it and its tours for everyone. Undo restores them.",
      nextMain: "{{cycle}} becomes the main cycle.",
      action: "Delete cycle",
    },
  },
  // How long the cycle is, and how long you want it to be.
  cycle: {
    // `time` is such as "70.7 s".
    now: "Cycle {{time}}",
    name: "Cycle time",
    // How far the cycle is over or under its target.
    overTarget: "{{seconds}} s over target",
    underTarget: "{{seconds}} s under target",
    targetTitle: "Target cycle time",
    targetInfo: "Marked on the timeline.",
    target: "Target",
    over: "{{seconds}} s over",
    under: "{{seconds}} s under",
    onTarget: "On target",
    noTarget: "No target yet",
    // Takes the target away.
    clear: "Clear",
  },

  // The menu of a step or a row, from a right-click.
  menu: {
    openStep: "Open step",
    // Said of one step. "Take away" undoes it.
    approve: "Approve",
    unapprove: "Remove approval",
    showParts: "Show parts",
    addStep: "Add step here",
    // Changes the slide, turn or belt itself: its way, how far it goes and its parts.
    editMove: "Edit motion",
    // The tour's camera follows what moves on this row, in a new shot of the film.
    followInShot: "Follow in a new shot",
    chatAboutRow: "Chat with {{agent}}",
    approveRow: "Approve all steps",
    unapproveRow: "Remove all approvals",
    // The arrow in 3D that shows which way something moves, and when it shows.
    arrow: "Arrow",
    arrows: {
      // A belt's arrows flow always, or stop while the belt stands still, or never show.
      belt: { always: "Always", stops: "Stops", never: "Never" },
      // Auto: only for a long move.
      move: { auto: "Auto", always: "Always", never: "Never" },
    },
  },

  // Why you can't change the step or shot whose card is open.
  locked: {
    answerFirst: "Accept or reject {{agent}}’s change in the chat first.",
    acceptFirst: "Accept all to change this step.",
    builderAccepts: "Only the builder can accept {{agent}}’s draft.",
    // The builder is the one person who can change the machine now.
    motion: "Only the builder can change the motion.",
    camera: "Only the builder can change the camera.",
  },

  // The card of the step you chose.
  step: {
    name: "Step: {{step}}",
    close: "Close step",
    delete: "Delete step",
    // Names the button that shows the help under it, after the word "About".
    help: "this step",
    helpInfo: "Drag the bar to move the step, or its right edge to change its time.",
    // When the step starts: first in the cycle, after another step ends, or with it, at the same moment.
    starts: { name: "Starts", first: "First", after: "After", with: "With" },
    follows: "Reference step",
    // How long it waits before it starts.
    wait: "Wait",
    // How long it takes.
    time: "Time",
    // Beside "Time": {{agent}} guessed it.
    guess: "est.",
    confirmGuess: "Confirm {{agent}}’s estimate",
    // How far it goes: a turn's angle, or the stroke of a slide such as a cylinder.
    angle: "Angle",
    stroke: "Stroke",
    topSpeed: "Top speed",
    topSpeedInfo: "Type a speed and the time follows.",
    // The motion profile: how the speed changes over the move.
    profile: {
      name: "Profile",
      info: "Acceleration and deceleration. Drag a corner to customise.",
      // As an air cylinder moves: it leaves fast and is cushioned at its end.
      air: "Air",
      smooth: "Smooth",
      // One speed all the way.
      even: "Constant",
      // Your own, made with the graph.
      own: "Custom",
      speedsUp: "accelerates at {{speed}} mm/s²",
      speedsUpTurn: "accelerates at {{speed}} °/s²",
      oneSpeed: "constant speed",
    },
    // For a step where a carried thing, such as a pallet, changes hands: who holds it from now on.
    passesTo: "Passes to",
    passesToInfo:
      "What holds the item after this step. Away removes it from the machine.",
    ground: "The ground",
    // Out of the machine.
    away: "Away",
    // The station where the thing comes into sight again.
    showsUpAt: "Appears at",
    showsUpAtInfo: "For an item that comes back: the station where it appears.",
    whereItIs: "Same position",
    // Over the list of steps that start after or with this one.
    whatItStarts: "Dependent steps",
    // Over what holds for the moving group or the belt itself, and not only for this step.
    allStepsGroup: "Group, all steps",
    allStepsBelt: "Belt, all steps",
    // Mounted: fixed on something that moves, so it goes along.
    mountedOn: "Mounted on",
    mountedGroupInfo: "The group moves with it, such as a gripper on a lift.",
    mountedBeltInfo: "The belt and its items move with it, such as on a lift.",
    // Mounted on nothing.
    nothing: "None",
    // What a slide or turn takes along: none, or what it lifts and brings back, or what it pushes and leaves there.
    carries: {
      name: "Carries",
      info: "Lifts: takes the item up and sets it down again. Pushes: leaves it where it was pushed.",
      choice: "Carries what stands on it",
      no: "None",
      lifts: "Lifts",
      pushes: "Pushes",
    },
    // How far it has moved when it touches what it carries. Travel is all the way it can go.
    meetsAt: "Contact at",
    meetsAtInfo: "Where along its travel it touches the item.",
    // A place, in mm or degrees, not a time.
    startsAt: "Starts at",
    startsAtInfo: "Its position when the cycle starts.",
    speed: "Speed",
    speedInfo: "At 0, each item takes the whole run to reach its station.",
    // The button's name, then what it says before and after you approved the step.
    approve: "Approve step",
    approved: "Approved",
    // Why the step is there. `name` is {{agent}} with its colon, in bold.
    why: "{{name}} {{why}}",
    whyName: "{{agent}}:",
    // The parts that turn see-through while the step plays, so you can see what moves. {{agent}} proposed them, or you accepted them.
    seeThrough: { name: "Transparent during this step", proposed: "proposed", accepted: "accepted", accept: "Accept", remove: "Remove" },
  },
  // The graph of a move's speed over its time, with two corners to drag.
  graph: {
    name: "Speed profile",
    // The two corners, for screen readers. Then stands how much of the move: "40% of the move".
    speedUp: "Acceleration",
    slowDown: "Deceleration",
    ofMove: "{{percent}}% of the step",
    // While you drag a corner: how long it speeds up or slows down.
    held: "{{seconds}} s · {{percent}}%",
    speed: "{{speed}} mm/s",
    speedTurn: "{{speed}} °/s",
    // The corners of the graph are rounded, so the speed changes gently.
    soft: "S-curve",
    softInfo: "Starts and stops the move smoothly.",
  },

  // The camera's row on the timeline: the shots of a showcase tour, a film of the machine. A machine can have several tours.
  camera: {
    fold: "Collapse camera row",
    unfold: "Expand camera row",
    shots: "Shots on the timeline",
    // In place of the shots, for a tour that has none yet. The second is for who can add one: + is the button beside it.
    noShots: "No shots yet",
    noShotsAdd: "No shots yet. Add the first one with +.",
    // The film can go on while the cycle repeats. Before the numbers to pick one of its loops: "Loop 1 2 3".
    cycle: "Loop",
    cycleHint: "The tour spans several loops. Choose one to show.",
    cycles: "Loop of the tour",
    nextCycle: "Next loop of the tour",
    cycleOf: "{{cycle}} of {{cycles}}",
    add: "Add shot here",
    gap: "No shot here: the tour skips this part",
    // A shot by its number and its title.
    shot: "Shot {{n}}: {{title}}",
    // After a shot, for screen readers.
    covered: "covered by a later shot",
    // How the film goes from one shot into the next. `way` is one of `tour.waysIn`, such as "Glide".
    wayInNow: "Transition: {{way}}",
    wayNext: "{{way}} into the next shot",
    waySkips: "{{way}}: the tour skips to the next shot",
    newShotAt: "New shot from this view, at {{seconds}} s",
    splitHere: "Split shot here",
    newShotRuns: "The new shot runs from {{from}} to {{to}} s.",
    made: "Generated from the motion.",
    madeChange: "Generated from the motion until you edit a shot.",
    // The menu of a shot.
    playHere: "Play from here",
    split: "Split at the playhead",
    // Makes a copy of the shot.
    duplicate: "Duplicate",
    delete: "Delete",
    // The menu that opens from the name of the open tour. First stand all tours, to open another one. Then what you can do with the open one.
    tours: "Tours",
    // A small mark beside the tour that is opened first, and that plays wherever no tour is chosen.
    main: "Main",
    // Opens a smaller menu, which says what the new tour starts from: the open tour, the shots Kinemate makes from the motion, or no shots.
    newTour: "New tour",
    newCopy: "Copy of this tour",
    newMade: "From the motion",
    newEmpty: "Empty",
    newAsked: "Ask {{agent}}",
    playTour: "Play tour",
    // How the shots' titles and words look in the film.
    words: "Text style",
    addCycle: "Add a loop",
    setMain: "Set as main",
    // Names the box in which you type a new name for the tour, for screen readers.
    newName: "New name for {{tour}}",
    deleteTour: {
      menu: "Delete…",
      title: "Delete {{tour}}?",
      about_one: "A tour with {{count}} shot.",
      about_other: "A tour with {{count}} shots.",
      what: "Deletes it for everyone. Undo restores it.",
      // Said too when it is the main tour. `tour` is the one after it.
      nextMain: "{{tour}} becomes the main tour.",
      action: "Delete tour",
      done: "Deleted {{tour}}",
    },
  },
} as const;
