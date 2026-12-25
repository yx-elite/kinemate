/**
 * The showcase tour: its shots, the camera's row, the walk, and the words Kinemate writes for a tour made from the motion.
 *
 * A tour is a film of the machine. It is made of shots: in a shot the camera shows one thing for some seconds, with a title
 * and a few words. The machine runs meanwhile. A cycle is all it does once, from start to end.
 */
export const tour = {
  // The name of the tour every machine starts with, until you give it one.
  name: "Showcase tour",
  // The name of one you add, until you type another. The first is "Tour 2".
  newName: "Tour {{number}}",
  // The name of one {{agent}} made up for you, once you use it.
  ofKinora: "{{agent}}’s tour",
  tooMany_one: "A machine keeps {{count}} tour at most. Delete one first.",
  tooMany_other: "A machine keeps {{count}} tours at most. Delete one first.",
  // What kind of thing it is, said by a screen reader after its name.
  role: "tour",
  // Names the list of the shots, for screen readers.
  shots: "Shots",
  // The title of a shot you just added, until you type one. It is also said of a shot that a change of {{agent}} adds.
  newShot: "New shot",
  // In place of the picture, at a time that no shot shows.
  noShot: "No shot here",
  addShot: "Add shot",
  // The view in which you see what the camera of the tour sees.
  cameraView: "Camera view",
  // Where the camera is as a shot starts and as it ends. It also names the shot's first and last picture.
  ends: { start: "Start", end: "End" },

  // What the camera does in a shot, as the name of the move. Film makers have a word for each.
  move: "Camera move",
  moves: {
    // It stands still.
    hold: "Hold",
    // It goes nearer.
    push: "Push in",
    // It goes farther away.
    pull: "Pull back",
    // It goes round what it looks at.
    orbit: "Orbit",
    // It goes sideways.
    slide: "Slide",
    // It goes straight up, as on a crane.
    crane: "Crane up",
    // It goes along with a thing that moves.
    follow: "Follow",
    // It goes through the machine as someone who walks there.
    walk: "Walk",
    // It goes from one view you set to another.
    way: "Start to end",
  },
  // How the film goes from the shot before into this one.
  waysIn: {
    // The camera flies there.
    glide: "Glide",
    // At once, as one film scene follows another.
    cut: "Cut",
    // The picture goes dark and comes back.
    fade: "Fade",
  },
  // How the title and words of a shot show on the picture.
  looks: {
    // Large, with black bars above and below, as in a cinema.
    cinema: "Cinema",
    // In a band along the foot.
    caption: "Caption",
    // On a card with a line to the thing.
    callout: "Callout",
  },

  // The tour as it plays on the whole stage.
  player: {
    // Over the title of a shot that shows no single thing.
    whole: "The whole machine",
    // What moves at this moment. `step` is a step of the motion, such as "Lift to 40 mm".
    now: "Now · {{step}}",
    // The buttons. To the shot before this one, and to the next.
    before: "Shot before",
    next: "Next shot",
    look: "Look of the tour",
    fullScreen: "Full screen",
    leaveFullScreen: "Leave full screen",
  },

  // The camera of the tour in the 3D view, where you see it from outside.
  camera: {
    // On the machine, at the place where the camera is at this moment.
    now: "Camera now",
    // The title of a small picture that shows what the camera sees, and what a click on the picture does.
    title: "Camera",
    lookThrough: "Look through the camera",
    // While a change of {{agent}} waits for an answer you can look at two films: the one as it is now, and {{agent}}'s.
    film: "The film to look at",
    films: { now: "Now", kinora: "{{agent}}’s" },
    // You turned the 3D view by hand. The second sentence is left out in a small window.
    moved: "You moved the view.",
    movedShot: "The shot is as it was.",
    // Two buttons: the shot then starts, or ends, with the view you have now.
    setStart: "Set start",
    setEnd: "Set end",
    back: "Back to camera",
  },

  // The card of the shot you chose. Most texts here are the name of a setting, with little room: about 12 letters.
  card: {
    // Names the card, for screen readers.
    label: "Shot: {{title}}",
    close: "Close the shot",
    delete: "Delete the shot",
    // Names the box with the title you type over, for screen readers.
    title: "Title of the shot",
    // Why nothing can be changed now. Accept and Reject are buttons in the chat.
    waits: "Accept or reject {{agent}}’s change first.",
    // Which shot it is, such as "3 of 8", and in which cycle it starts, such as "cycle 2". They stand in one line: "3 of 8, cycle 2".
    shot: "Shot",
    place: "{{number}} of {{all}}",
    cycle: "cycle {{cycle}}",
    // When the shot shows: from and to a time in the cycle.
    when: "When",
    // Another shot stands on the same time, so this one doesn't show.
    covered: "Covered by the next shot",
    // What the camera goes along with. `thing` is the name of a part or of something that moves.
    follows: "Follows",
    followsLabel: "What the camera follows",
    followsThing: "Follows {{thing}}",
    followsPart: "Follows a part",
    // A small button under the shot's first and last picture: takes the view you have now for it. The hints say it in full.
    set: "Set",
    setHints: { start: "Set the start to the view now", end: "Set the end to the view now" },
    // Opens the rest of the settings. Beside it stands what they are.
    more: "More",
    moreHolds: "Length, see through, view",
    moreHoldsWalk: "Starts, way in, length",
    play: "Play shot",
    // The step of the motion that the shot starts together with.
    startsWith: "Starts with",
    startsWithLabel: "The step the shot starts with",
    noStep: "No step",
    // How the film goes from the shot before into this one.
    wayIn: "Way in",
    wayInLabel: "How the film goes into the shot",
    // What the film says under the title of the shot: the small name over its box, the box for screen readers, and grey words in it while it is empty.
    words: "Description",
    wordsLabel: "Description of the shot",
    wordsHint: "Shows under the title",
    // How long the shot lasts.
    length: "Length",
    // The view of the shot was set by hand. The button takes the one that Kinemate makes. "Framing" is what a picture shows and what it leaves out.
    view: "View",
    framing: "Kinemate’s framing",
    // The side the camera looks from. Under it stands one of the sides below, or "its own side" for one that is none of them.
    seenFrom: "Seen from",
    seenFromLabel: "Side the camera looks from",
    ownSide: "its own side",
    // Parts of the machine that are drawn like glass, so you see what is behind them. The name of a setting.
    seeThrough: "See through",
    seeThroughInfo: "Auto turns what stands in the way see-through.",
    seeThroughLabel: "What the shot draws see-through",
    seeThroughChoices: {
      off: "Off",
      // Short for automatic.
      auto: "Auto",
      // The part that is selected in the 3D view.
      selected: "Selected",
    },
    // Has one more part drawn like glass.
    addPart: "Add {{part}}",
  },
  // Parts of the machine that the film leaves out: they are gone from the picture, and stay in the machine. You hide a part in all shots
  // of the tour, or only in the shot that shows now. A shot can also show a part again that the rest of the tour hides.
  hidden: {
    // The heading of a small menu with two choices: the next part you hide is hidden there. The button that opens it shows the one you chose, in a narrow place, so both are short.
    in: "Hide in",
    scopes: { tour: "Whole tour", shot: "This shot" },
    // The name of the list of hidden parts, on the card of a shot and in the menu of a tour. With none, it says "Nothing".
    title: "Hidden",
    // `key` is the key on the keyboard that hides a part.
    info: "These parts are not in the picture. In Camera view, choose a part and press {{key}} to hide it.",
    nothing: "Nothing",
    // Over the parts that this one shot hides, and beside a part that shows in this shot while the rest of the tour hides it.
    onlyShot: "Only this shot",
    shownHere: "Shown here",
    // A button under a list that is too long: shows all of it. `count` is how many more there are.
    more_one: "{{count}} more",
    more_other: "{{count}} more",
    // What the eye beside a part does, for screen readers.
    showHere: "Show {{part}} in this shot",
    hideHere: "Hide {{part}} in this shot",
    // A note over the film after you hid or showed a part. A button beside it does the same in the other place instead.
    notes: {
      hidden: { tour: "Hidden in the whole tour.", shot: "Hidden in this shot." },
      shown: { tour: "Shown in the whole tour.", shot: "Shown in this shot." },
    },
    instead: { tour: "Only this shot", shot: "Whole tour" },
    // In the menu of a part, while you look at the film.
    hide: { tour: "Hide in whole tour", shot: "Hide in this shot" },
    show: { tour: "Show in whole tour", shot: "Show in this shot" },
    // The same for several copies of a part at once.
    hideAll: { tour: "Hide all {{count}} in whole tour", shot: "Hide all {{count}} in this shot" },
    showAll: { tour: "Show all {{count}} in whole tour", shot: "Show all {{count}} in this shot" },
    // Shows every part again, in one of the two scopes.
    showEvery: { tour: "Show all in whole tour", shot: "Show all in this shot" },
    // In the menu of a part, while you look at the machine and not at the film. It opens a smaller menu with the two scopes. `number` is that of a shot.
    film: "Hide in film",
    shotNumber: "Shot {{number}}",
    // In the menu of a tour. The first takes the parts that you hid for yourself in Free view, in place of the tour's list. "None" stands beside it while there are none, and the last line says what to do then.
    useMine: "Use my hidden parts",
    showEverything: "Show all",
    showOne: "Show",
    none: "None",
    noneYet: "Hide parts in Free view first",
    // Screws, nuts and the like hide all together, with a button of their own.
    fasteners: "Fasteners hide all together",
    fastenersAbout: "Show them at the foot of the parts list.",
  },
  // The sides of the machine, as you stand before it. "Back" is the side behind it, and "Top" is from above.
  sides: {
    backLeft: "Back left",
    back: "Back",
    backRight: "Back right",
    left: "Left",
    top: "Top",
    right: "Right",
    frontLeft: "Front left",
    front: "Front",
    frontRight: "Front right",
  },

  // A shot whose camera walks through the machine: a way on the floor, from point to point.
  walk: {
    points: "Points",
    // Over a list: the thing the camera looks at from each point.
    looksAt: "Looks at",
    looksAtLabel: "What the camera looks at from point {{number}}",
    // It looks at nothing, only where it goes.
    ahead: "Straight ahead",
    add: "Add a point",
    show: "Show point {{number}} on the machine",
    remove: "Remove point {{number}}",
    // How high over the floor the camera is, as the eyes of someone who walks.
    eyeHeight: "Eye height",
    // The way goes through a part of the machine, as nobody could. `count` is how many other things are in the way at the same place.
    goesThrough: "Goes through {{thing}}",
    goesThroughMore_one: "Goes through {{thing}} and {{count}} more",
    goesThroughMore_other: "Goes through {{thing}} and {{count}} more",
    // A button beside that: draws those parts like glass.
    seeThrough: "See through",
    // The points on the machine itself. `before` and `after` are the numbers of two points.
    point: "Point {{number}} of the walk",
    movePoint: "Drag to move the point",
    addBetween: "Add a point between {{before}} and {{after}}",
    dragToAdd: "Drag to add a point",
  },

  // Why no shot can be added now. The playhead is the line that says which time of the cycle shows.
  noRoom: { title: "No room for a shot here", about: "Move the playhead away from the next shot." },
  full: {
    title: "The tour is full",
    about_one: "It holds {{count}} shot at most. Delete one first.",
    about_other: "It holds {{count}} shots at most. Delete one first.",
  },

  // A tour that {{agent}} made up for you, in the chat. `title` is the title of a shot.
  suggested: {
    label: "Tour {{agent}} suggests",
    title: "Suggested tour",
    // Adds it to the tours of the machine.
    use: "Use tour",
    // The machine has it as a tour now.
    used: "In use",
    // What Undo does, for screen readers.
    undoLabel: "Take the tour away again",
    playFrom: "Play from “{{title}}”",
    // When you point at a shot: its title and its words.
    shot: "{{title}}: {{words}}",
  },

  // The film that Kinemate makes from the motion: its first and its last shot. `cycle` is how long a cycle is, in seconds.
  made: {
    // Things that move by themselves, such as a lift or a belt.
    moves_one: "{{count}} thing moves in one cycle of {{cycle}} s.",
    moves_other: "{{count}} things move in one cycle of {{cycle}} s.",
    // For a machine that has no motion yet.
    still: "The whole machine.",
    cycle: "One full cycle",
    cycleWords: "It all comes round again every {{cycle}} s.",
  },

  // What a change of {{agent}} does to a shot. Each says one thing about the shot, in a few words, and stands after its name:
  // "Shot 2: closer, 3.2 to 1.9 m away", or several in one line: "Shot 2: closer (3.2 to 1.9 m away), cuts in".
  changes: {
    line: "{{shot}}: {{says}}",
    // One of several things, with its numbers.
    withNumbers: "{{says}} ({{numbers}})",
    // The name of a shot. One that is gone has no number any more, so it goes by its title.
    shot: "Shot {{number}}",
    titled: "“{{title}}”",
    newWalk: "New walk",
    // Over a list of several changed shots. Where the change is the same for all, `says` says it: "3 shots: cuts in".
    several_one: "Changes to {{count}} shot",
    several_other: "Changes to {{count}} shots",
    same_one: "{{count}} shot: {{says}}",
    same_other: "{{count}} shots: {{says}}",
    removed: "removed",

    // Where the camera stands. The numbers are how far it was from the thing it looks at, and how far it is now.
    closer: "closer",
    further: "further away",
    distance: "{{from}} to {{to}} m away",
    anotherView: "another view",
    follows: "follows {{thing}}",
    // What the camera does now, and what it did before: "push in, was slide". The same moves as in `tour.moves`, inside a line.
    moves: { hold: "hold", push: "push in", pull: "pull back", orbit: "orbit", slide: "slide", crane: "crane up", follow: "follow", walk: "walk", way: "start to end" },
    movesBefore: "was {{move}}",
    // The camera walks through the machine now, higher or lower over the floor than before, or along another way.
    walks: "walks now",
    higher: "higher",
    lower: "lower",
    anotherWay: "another way",
    // From what to what, in metres.
    metres: "{{from}} to {{to}} m",
    // How high the camera is over the floor.
    high: "{{height}} m high",

    // How long the shot lasts.
    longer: "longer",
    shorter: "shorter",
    // When it starts: with a step of the motion, in another cycle, or at another time of the same one.
    startsWith: "starts with {{step}}",
    startsWithOther: "starts with another step",
    startsWithNone: "starts with no step",
    inCycle: "in cycle {{cycle}}",
    at: "at {{time}} s",
    later: "later",
    earlier: "earlier",
    // How the film goes from the shot before into it: see `tour.waysIn`.
    waysIn: { glide: "glides in", cut: "cuts in", fade: "fades in" },
    // What it draws like glass, to see what is behind.
    throughNothing: "looks through nothing",
    throughWay: "looks through what is in the way",
    throughParts_one: "looks through {{count}} part",
    throughParts_other: "looks through {{count}} parts",
    // Which parts are out of the picture from now on, and which are in it again. `part` is the name of a part, or of several copies of one: "Roof panel ×4".
    hides: "hides {{part}}",
    hidesParts_one: "hides {{count}} part",
    hidesParts_other: "hides {{count}} parts",
    shows: "shows {{part}} again",
    showsParts_one: "shows {{count}} part again",
    showsParts_other: "shows {{count}} parts again",
    copies: "{{part}} ×{{count}}",
    // The name of a change to all shots of the tour at once, in place of the name of a shot: "Whole tour: hides Safety fence".
    whole: "Whole tour",
    // Its title, and the description under it.
    named: "named “{{title}}”",
    newWords: "new description",
    noWords: "no description",
  },
} as const;
