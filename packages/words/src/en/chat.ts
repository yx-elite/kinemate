/**
 * The chat with Kinora: its box, its commands, what Kinora did, its questions and the changes it asks for.
 * The builder is the one person who may change the machine now, and only they can chat.
 */
export const chat = {
  // The title of the chat's card, and the button that opens it.
  title: "Chat",
  open: "Open the chat",
  openWithPast: "Open the chat, with your past chats",
  close: "Close the chat",
  // To start an empty chat.
  new: "New chat",
  // While Kinemate reads a chat from the disk.
  reading: "Reading…",
  // The camera moves to each part {{agent}} looks at.
  follow: "Follow what {{agent}} looks at",
  // The parts in front of what {{agent}} looks at turn to glass.
  seeThrough: "See through what's in the way",
  // Goes down to the newest words of the chat.
  toNewest: "Scroll to the newest",
  // The chat's rows, for screen readers.
  rows: "What {{agent}} did",
  // To look at the machine and list all that moves on it. It is a button, and what you said once you clicked it.
  find: {
    name: "Find what moves",
    // `hint` is what the person wrote to help.
    withHint: "Find what moves: {{hint}}",
  },
  // What the card says before the first message.
  start: {
    name: "Meet {{agent}}",
    title: "What moves on this machine?",
    // Pallets are the plates that carry a product through the machine. The camera is that of the 3D view.
    about: "{{agent}} looks through the parts for belts, slides and turns, and where pallets stop. It asks you when it isn't sure, and the camera follows what it looks at. Ask it about the machine, too.",
    // Shows when you point at the button "Find what moves". "Below" is the chat's box.
    hint: "What you wrote below goes with it, as a hint",
    // `engine` is the name of an AI, such as "Claude" or "Codex".
    runsOn: "Runs on {{engine}}",
    onlyBuilder: "Only the builder can chat with {{agent}}. You see what it found.",
    cantStart: "Kinemate couldn't start {{agent}}.",
  },
  // How {{agent}} is doing now.
  status: {
    working: "Working",
    thinking: "Thinking",
    starting: "Starting {{agent}}",
    // Before why it stopped, such as "Stopped · Plan limit".
    stopped: "Stopped",
  },
  // The small bar at the foot of the 3D view while the chat is closed. A click on it opens the chat.
  news: {
    working: "{{agent}} is working",
    foundMoves: "{{agent}} found what moves",
    done: "{{agent}} is done",
    seeFound: "See what {{agent}} found",
  },
  // The note above the box when {{agent}} stopped before it was done.
  ended: {
    name: "Why it stopped",
    kept: "{{agent}} stopped here. What it found is kept.",
    // `time` is when the plan's limit starts again, such as "3:00 PM".
    goOn: "You can go on at {{time}}.",
    openUsage: "Open Usage",
    // The title of a window with the technical lines of what went wrong.
    details: "What went wrong",
    // How much of the plan's limit is used up.
    used: "{{percent}}% used",
  },
  // The box you write in.
  box: {
    // Grey words in the empty box. `followUp` is for a chat that goes on: another question after the first.
    hint: { first: "Ask {{agent}} about this machine", followUp: "Ask a follow-up" },
    // The same once the box is open. The person types the signs / and @.
    hintOpen: { first: "Ask {{agent}} about this machine, or type / for commands and @ for parts", followUp: "Ask a follow-up, or type / for commands and @ for parts" },
    working: "{{agent}} is working…",
    // The box and its bar, for screen readers. "Message" is a verb here: write to {{agent}}.
    message: "Message {{agent}}",
    ask: "Ask {{agent}}",
    send: "Send",
    // Stops the work {{agent}} does now.
    stop: "Stop",
    stopAgent: "Stop {{agent}}",
    // The list over the box after you type @: the parts and moving groups of the machine.
    things: { name: "Parts and groups", none: "No part or group has that name.", movingGroup: "Moving group", belt: "Belt", part: "Part", assembly: "Sub-assembly" },
    // What a message is about, as small chips over your words.
    chosen: { name: "Chosen for the message", remove: "Take off {{thing}}" },
  },
  // To talk instead of typing.
  voice: {
    speak: "Speak",
    // `keys` are the keys to press, such as "⌃⇧Space".
    speakKeys: "Speak ({{keys}})",
    // `page` is the text below, as a link.
    pickModel: "Pick a speech model in {{page}} first.",
    page: "Settings › Voice",
    writing: "Writing down what you said…",
    recording: "Recording",
    // Throws the recording away.
    cancel: "Throw away",
    use: "Use what I said",
  },
  // The commands you type after a /, such as /check. Their names are the same in every language.
  commands: {
    name: "Commands",
    none: "No command or skill has that name.",
    // A skill is a message you send often, saved under a name.
    noSkills: "No skills yet. When you ask {{agent}} to find what moves with the same words again and again, it offers to keep them as one.",
    // What each command does, in the list.
    about: {
      real: "Make it move like the real machine",
      // The cycle is all the machine does once. It repeats, so its end must fit its start.
      check: "Check that the cycle repeats cleanly",
      fill: "Fill the machine with pallets or parts",
      views: "Suggest views of the machine at work",
      tour: "Suggest a showcase tour",
    },
    // What each command writes in the box: the person sends it to {{agent}} as their own words.
    message: {
      real: "Make it move like the real machine, with real speeds and times. Ask me what you need to know.",
      // "Wrong" is a word {{agent}} reads in its own check, so it stays in English.
      check: "Check that the cycle repeats cleanly, and fix every Wrong line.",
      fill: "Ask me how many pallets or parts are in the machine at once, and add copies where the others wait.",
      views: "Suggest views that show this machine at work, such as each station and the whole machine.",
      tour: "Suggest a showcase tour that shows this machine at work, from the whole machine to each station and back.",
    },
  },
  // {{agent}} offers to save a message you sent often under a name, as a skill.
  skill: {
    name: "Skill",
    offer: "Turn this into a skill?",
    asked_one: "You asked this {{count}} time this week: “{{hint}}”",
    asked_other: "You asked this {{count}} times this week: “{{hint}}”",
    saving: "Saving skill",
    // `key` is the key / on the keyboard.
    saved: "Saved. Type {{key}} to use it.",
    notNow: "Not now",
    yes: "Yes",
  },
  // The model that answers next, and how hard it thinks.
  model: {
    name: "Model",
    // On the button: `model` is a name, and `effort` one of the words below.
    chosen: "Model and effort: {{model}}, {{effort}}",
    both: "Model and effort",
    search: "Search models",
    // The model the AI takes by itself.
    default: "Default model",
    usesDefault: "Uses its own default model.",
    // `ai` is the name of a program, such as "Claude Code". Kinemate asks it which models it has.
    asking: "Asking {{ai}} for its models…",
    none: "No model is called “{{words}}”.",
    // How hard the model thinks. More finds more, and costs more.
    effort: "Effort",
    // From least to most. `xhigh` is more than high.
    efforts: { low: "Low", medium: "Medium", high: "High", xhigh: "Extra", max: "Max" },
  },
  // Whether {{agent}} asks before it uses a tool, such as looking at a part or reading a web page.
  tools: {
    name: "Tool use",
    now: "Tool use: {{choice}}",
    choices: { no: "Auto", yes: "Ask first" },
    about: {
      no: "{{agent}} looks at parts and hands in without stopping. Its tools only read and ask.",
      // Allow and Deny are the two buttons of that name.
      yes: "You Allow or Deny each tool use before it runs.",
    },
  },
  // What you sent, in the chat.
  yours: {
    edit: "Edit",
    editName: "Edit your message",
    editAbout: "{{agent}} answers again from here. Later messages are removed.",
    sendEdited: "Send the edited message",
  },
  // One thing {{agent}} did, such as "Looking at Lift", with a mark for how it ended.
  tool: {
    done: "Done",
    failed: "Failed",
    show: "{{what}}: show in 3D",
    // Kinemate checks what {{agent}} hands in. This one had a mistake, so {{agent}} got it back.
    sentBack: "Kinemate found a mistake and sent it back to {{agent}} to correct.",
    // Buttons that show and hide what the mistake was.
    why: "Why",
    hideWhy: "Hide",
  },
  // What {{agent}} asks you, and your answers.
  ask: {
    asks: "{{agent}} asks",
    // It asks before it does something.
    asksFirst: "{{agent}} asks first",
    // `what` is what it wants to do, such as "Reading example.com".
    asksFirstWhat: "{{agent}} asks first: {{what}}",
    // Also on the small bar at the foot of the 3D view while the chat is closed.
    needsAnswer: "{{agent}} needs your answer",
    // The kind of the question, on a small chip. An approved step is a step of the motion that you said is right.
    kinds: { change: "Change", questions: "Questions", question: "Question", approvedStep: "Approved step", toolRequest: "Tool request" },
    // Which question of several, such as "1 of 3".
    place: "{{place}} of {{all}}",
    allow: "Allow",
    deny: "Deny",
    allowed: "You allowed it.",
    denied: "You denied it.",
    // `answer` is what the person answered.
    you: "You: {{answer}}",
    noAnswer: "No answer: {{agent}} goes with its best evidence.",
    // On a question or a request that nobody answered before {{agent}} stopped: it can't be answered any more.
    runEnded: "No answer: the run ended first.",
    // For everyone who watches while the builder has the choice.
    waiting: "Waiting for the builder.",
    waitingAnswer: "Waiting for the builder to answer.",
    // On the option {{agent}} would pick itself.
    recommended: "Recommended",
    options: "Answers",
    several: "Tick all that apply.",
    // The box for an answer in your own words.
    own: "Your own answer",
    ownHint: { alone: "Your answer", beside: "Or say it in your words", add: "Add your own words" },
    sendOwn: "Send your answer",
    // Sends the answers to one question. `sendAll` sends those of several questions.
    send_one: "Send answer",
    send_other: "Send {{count}} answers",
    sendAll: "Send answers",
    next: "Next",
    skip: "Skip",
    // To give no answer. "Your" is {{agent}}'s: the person says it to {{agent}}.
    skipGuess: "Skip, use your best guess",
    skipped: "Skipped: {{agent}} uses its best guess.",
    notSent: "Kinemate couldn't send your answer.",
  },
  // A change {{agent}} makes to the motion or to the tour, the film of the machine.
  change: {
    name: "{{agent}}’s change",
    wants: "{{agent}} wants to change the motion",
    asks: { motion: "{{agent}} asks to change the motion", tour: "{{agent}} asks to change the tour" },
    // `why` is {{agent}}'s own reason. In English its first letter is small, such as "Because the lift must wait."
    because: "Because {{why}}",
    accept: "Accept",
    reject: "Reject",
    undoOne: "Undo this change",
    // How many changes, in brackets.
    undoAll: "Undo all ({{changes}})",
    undoAllName: "Undo all of {{agent}}’s changes",
    notUndone: "Kinemate couldn't undo it.",
    // How it ended.
    undone: "Undone.",
    rejected: "You rejected it.",
    noAnswer: "No answer in time, so nothing changed.",
    // `why` is one of the two texts below, or a longer reason.
    notMade: "Not made: {{why}}",
    runEnded: "the run ended first.",
    noFit: "it didn't fit the cycle.",
  },
  // What a change does to one step, or to one thing that moves, in one short line: a name, then one or more facts
  // with commas between them, such as "Lift: time 0.6 → 0.4 s, to 25 → 20 mm". The arrow stands between how it was
  // and how it is now. Where `to` is how far, it has its unit, such as "20 mm" or "90°".
  changed: {
    line: "{{name}}: {{facts}}",
    // A step of the motion that is new. `what` is what it does, such as "Lift to 25 mm", `time` how long it takes, and `start` when it starts, such as "after Belt".
    newStep: "{{name}}: new step, {{what}}, {{time}}, {{start}}",
    removed: "{{name}}: step removed ({{what}})",
    // Both blanks are words such as "first" and "after Belt, wait 0.5 s".
    starts: "starts {{from}} → {{to}}",
    time: "time {{from}} → {{to}} s",
    // Where it moves to.
    to: "to {{from}} → {{to}}",
    // A belt runs until what it carries is at a station, a place where things stop.
    runsTo: "runs to {{station}}",
    runsToNone: "runs to no station",
    // Who holds a carried thing after it: a belt, a lift, "the ground" or "away".
    passes: "passes to {{from}} → {{to}}",
    showsUp: "shows up at {{station}}",
    stays: "stays where it is",
    // How a move speeds up and slows down. Both blanks are one of the words under `profiles`.
    profile: "{{from}} → {{to}} profile",
    // Air: as an air cylinder moves. Even: at one speed. Own: a curve the person drew.
    profiles: { air: "air", smooth: "smooth", even: "even", own: "own" },
    // The parts turn to glass while the step plays.
    seeThrough_one: "{{count}} part see-through while it plays",
    seeThrough_other: "{{count}} parts see-through while it plays",
    // What holds a carried thing when the cycle starts.
    startsOn: "starts on {{holder}}",
    // Something moves along with what it is mounted on.
    mountedOn: "now mounted on {{name}}",
    mountedOnNothing: "mounted on nothing now",
    // From how far on its way a lift or a pusher takes things along.
    carriesFrom: "carries from {{from}} → {{to}}",
    liftsFrom: "lifts from {{from}}",
    pushesFrom: "pushes from {{from}}",
    carriesNothing: "carries nothing now",
    // Where it stands when the cycle starts.
    startsAt: "starts at {{from}} → {{to}}",
    spins: "spins round and round now",
    turns: "turns back and forth now",
    // A pulley is a wheel that a belt turns. `diameter` is its size in mm.
    turnsWith: "turns with {{belt}} (pulley {{diameter}} mm)",
    ownSteps: "has steps of its own now",
    // A pin joins two parts so they turn against each other. `point` is where, such as "[10, 0, 25]".
    pinned: "pinned to {{name}} at {{point}} mm",
    pinMoved: "pinned to {{name}} at {{from}} → {{to}} mm",
    pinnedToNothing: "pinned to nothing now",
    point: "[{{x}}, {{y}}, {{z}}]",
    speed: "runs at {{speed}} mm/s",
    noSpeed: "no speed now",
    // Copies of a carried thing, such as more pallets. `copies` is a list, each written as `copyAt`, or as `copyOn` when it has a holder of its own.
    adds: "adds {{copies}}",
    copyAt: "{{name}} at {{station}}",
    copyOn: "{{name}} at {{station}} on {{holder}}",
    takesAway: "takes away {{copies}}",
    // What is different about one copy when the cycle starts: its station, what holds it, or its name.
    copyStartsAt: "{{name}} starts at {{from}} → {{to}}",
    copyStartsOn: "{{name}} starts on {{holder}}",
    copyNamed: "{{name}} has the name {{now}} now",
  },
  // What {{agent}} found on the machine and hands in, as a list.
  found: {
    name: "What moves",
    newest: "Newest proposal",
    // `when` is a day and a time.
    by: "Found {{when}} by {{person}}",
    // `proposal` is a file name, such as "p003".
    savedAs: "Saved as {{proposal}}.",
    belts: "Belts",
    movingGroups: "Moving groups",
    // Places where things stop.
    stations: "Stations",
    cycle: "First draft of the cycle",
    // How sure {{agent}} is of what it found. Nothing shows when it is sure.
    unsure: "unsure",
    fairlySure: "fairly sure",
    // What holds a carried thing at first, such as "on Pallet 1".
    on: "on {{holder}}",
  },
  // The views of the machine {{agent}} suggests, under its row in the chat. A view is where the camera stands.
  views: {
    name: "Views {{agent}} suggests",
    title: "Suggested views",
    // To save it with your views.
    add: "Add",
    addAll: "Add all",
    added: "Added",
    show: "Show “{{view}}” in 3D",
    addOne: "Add “{{view}}” to the saved views",
    takeOut: "Take “{{view}}” out of the saved views",
    // The person hid all parts of the view.
    nothingShows: "None of the parts of “{{view}}” shows now.",
    cantFrame: "None of its parts shows now, so it can't be framed.",
    leftOut: "Some views have no part that shows now, so they were left out.",
    tooMany: "A module keeps {{most}} views at most. Delete some first.",
  },
  // Your earlier chats on this computer.
  past: {
    title: "Past chats",
    here: "Past chats on this computer",
    // Before how many there are, such as "History · 12".
    history: "History",
    search: "Search chats",
    none: "No chats on this computer yet.",
    // No chat holds the words you searched for.
    noMatch: "No chat asked “{{words}}”.",
    count_one: "{{count}} chat",
    count_other: "{{count}} chats",
    // It stopped with no end, such as when the computer was switched off.
    didntEnd: "Didn't end",
    cantRead: "Kinemate couldn't read this chat.",
    // Shows again, one after the other, what {{agent}} looked at.
    replay: "Replay",
    stopReplay: "Stop",
    // To write more in this chat.
    continue: "Continue",
    continueAbout: "Go on in this chat",
    busyElsewhere: "{{agent}} is working in another chat",
    clear: {
      name: "Clear history",
      title: "Clear the history?",
      count_one: "{{count}} chat on this computer",
      count_other: "{{count}} chats on this computer",
      about: "Kinemate deletes every chat about this module from this computer, with every step {{agent}} took. What it handed in stays with the module, for everyone.",
      aboutWorking: "Kinemate deletes every chat about this module from this computer, with every step {{agent}} took, except the one still working. What it handed in stays with the module, for everyone.",
      submit: "Delete chats",
      done: "History cleared",
    },
    // `chat` is what the person asked first in it.
    delete: {
      name: "Delete chat: {{chat}}",
      title: "Delete this chat?",
      about: "Kinemate deletes “{{chat}}” from this computer, with every step {{agent}} took. What it handed in stays with the module, for everyone.",
      submit: "Delete chat",
      done: "Chat deleted",
    },
  },
  // A move you make by hand: the parts you pick slide, turn or run as a belt.
  move: {
    title: "New move",
    // After the word "About", on the button that shows `about`.
    info: "a new move",
    about: "Click parts in 3D or in the list to add them or take them away. Then give it steps on the timeline.",
    close: "Cancel the new move",
    name: "Name of the move",
    // The name of a move whose name the person left empty.
    unnamed: "Move",
    kind: "Kind",
    // What the move is: a straight way, a rotation, or a belt that runs. Not commands.
    kinds: { slide: "Slide", turn: "Turn", belt: "Belt" },
    // The direction it goes, and for a turn the line it turns about. X, Y and Z are the three axes of the drawing.
    way: { name: "Way", about: "The way it goes, along X, Y or Z, or straight out of a face you pick.", axis: "Axis it goes along" },
    turnsAbout: { name: "Turns about", about: "The axis it turns about, along X, Y or Z, or square to a face you pick.", axis: "Axis it turns about" },
    // Plus or minus: which of the two ways along the axis.
    sign: "Sign of the way",
    // The way comes from a face the person picked, not from an axis. A face is one flat or round side of a part.
    face: "Face",
    pickFace: "Pick face",
    // To go the other way round.
    flip: "Flip",
    // The point a turn goes about.
    pivot: {
      // `point` is one of the two texts below.
      at: "Pivot: {{point}}",
      point: "{{x}}, {{y}}, {{z}} mm",
      middle: "Middle of its parts",
      // After the word "About", on the button that shows `about`.
      info: "the pivot",
      about: "The point it turns about. Pick the face at the end of its pin or shaft: the pivot goes to that face's middle.",
      reset: "Back to the middle of its parts",
    },
    // How fast a belt runs. The run is the time of the step.
    speed: { name: "Speed", about: "How fast it carries. At 0, each thing takes the whole run to reach its station." },
    // How far it goes from one end to the other: the stroke of a slide in mm, the angle of a turn in degrees.
    stroke: { name: "Stroke", about: "How far it goes, end to end." },
    angle: { name: "Angle", about: "How far it turns, end to end." },
    // Where on its stroke the drawing shows it.
    drawnAt: { name: "Drawn at", about: "Where the drawing shows it, from 0 at one end to its whole stroke at the other. Drag the bar to set it." },
    // How far a turn goes, such as "90 °".
    degrees: "{{angle}} °",
    parts: "Parts",
    partsName: "Parts of the move",
    addParts: "Click parts in 3D or in the list to add them.",
    takeOut: "Take {{part}} out",
    make: "Make move",
    makeName: "Make the move",
    // Why a part can't join the move. `mover` is a belt or a moving group, by its name.
    cantJoin: {
      moves: "{{part}} moves with {{mover}} already.",
      holds: "{{part}} holds parts of {{mover}}, which moves on its own.",
      inside: "{{part}} is in {{holder}}, which is in this move already.",
    },
  },
} as const;
