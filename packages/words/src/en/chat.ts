/**
 * The chat with Kinora: its box, its commands, what Kinora did, its questions and the changes it asks for.
 * The builder is the one person who may change the machine now, and only they can chat.
 */
export const chat = {
  // The title of the chat's card, and the button that opens it.
  title: "Chat",
  open: "Open chat",
  openWithPast: "Open chat and past chats",
  close: "Close chat",
  // To start an empty chat.
  new: "New chat",
  // While Kinemate reads a chat from the disk.
  reading: "Reading…",
  // The camera moves to each part {{agent}} looks at.
  follow: "Follow {{agent}}’s view",
  // The parts in front of what {{agent}} looks at turn to glass.
  seeThrough: "Make obstructing parts transparent",
  // Goes down to the newest words of the chat.
  toNewest: "Scroll to latest",
  // The chat's rows, for screen readers.
  rows: "What {{agent}} did",
  // To look at the machine and list all that moves on it. It is a button, and what you said once you clicked it.
  find: {
    name: "Detect motion",
    // `hint` is what the person wrote to help.
    withHint: "Detect motion: {{hint}}",
  },
  // What the card says before the first message.
  start: {
    name: "About {{agent}}",
    title: "Set up motion",
    about: "{{agent}} finds what moves on this machine.",
    // The same line before an AI is connected.
    connect: "Connect an AI and {{agent}} finds what moves.",
    // After either line: the way that needs no AI, the button "Add motion".
    byHand: "Or add motion yourself.",
    // Shows when you point at the button "Detect motion". Your message is what stands in the chat's box.
    hint: "Includes your message as a hint",
    // `engine` is the name of an AI, such as "Claude" or "Codex".
    runsOn: "Runs on {{engine}}",
    onlyBuilder: "Only the builder can chat with {{agent}}. You can view its results.",
    cantStart: "Kinemate couldn't start {{agent}}.",
  },
  // How {{agent}} is doing now.
  status: {
    working: "Working",
    thinking: "Thinking",
    // In place of "Thinking" while it writes the steps it is about to hand in, which can take minutes on a big machine.
    writing: "Writing the motion",
    starting: "Starting {{agent}}",
    // Before why it stopped, such as "Stopped · Plan limit".
    stopped: "Stopped",
  },
  // The small bar at the foot of the 3D view while the chat is closed. A click on it opens the chat.
  news: {
    working: "{{agent}} is working",
    foundMoves: "{{agent}} detected the motion",
    done: "{{agent}} is done",
    seeFound: "View detected motion",
  },
  // The note above the box when {{agent}} stopped before it was done.
  ended: {
    name: "Why it stopped",
    kept: "Results so far are kept.",
    // The same after "Stopped: the AI didn't respond for 10 minutes": the chat goes on with the next message.
    goesOn: "Results so far are kept. Your next message continues from here.",
    // `time` is when the plan's limit starts again, such as "3:00 PM".
    goOn: "You can continue at {{time}}.",
    openUsage: "Open Usage",
    // The title of a window with the technical lines of what went wrong.
    details: "Error details",
    // How much of the plan's limit is used up.
    used: "{{percent}}% used",
  },
  // The box you write in.
  box: {
    // Grey words in the empty box. `followUp` is for a chat that goes on: another question after the first.
    hint: { first: "Ask {{agent}} about this machine", followUp: "Ask a follow-up" },
    // The same once the box is open. The person types the signs / and @.
    hintOpen: { first: "Ask {{agent}}, / for commands, @ for parts", followUp: "Ask a follow-up, / for commands, @ for parts" },
    // The same while {{agent}} works: what you write then waits until it reads it.
    working: "Message {{agent}} while it works",
    // The box and its bar, for screen readers. "Message" is a verb here: write to {{agent}}.
    message: "Message {{agent}}",
    ask: "Ask {{agent}}",
    send: "Send",
    // Stops the work {{agent}} does now.
    stop: "Stop",
    stopAgent: "Stop {{agent}}",
    // The list over the box after you type @: the parts and moving groups of the machine.
    things: { name: "Parts and groups", none: "No matching parts or groups.", movingGroup: "Moving group", belt: "Belt", part: "Part", assembly: "Sub-assembly" },
    // What a message is about, as small chips over your words.
    chosen: { name: "Chosen for the message", remove: "Remove {{thing}}" },
  },
  // Messages you wrote while {{agent}} works, in a list over the box. It reads them between two steps of its work.
  waiting: {
    name: "Waiting messages",
    // When {{agent}} reads them. Short, as they stand beside a button in a slim panel: the same for one message and for several.
    next: "Read at the next step",
    after: "Sent when {{agent}} is done",
    // Some at the next step, and some only when it is done.
    inOrder: "Sent in this order",
    // {{agent}} waits for an answer to its question, or for Accept or Reject of its change.
    afterAnswer: "Read after your answer",
    afterDecision: "Read after you decide",
    held: "{{agent}} waits for your edit",
    // You pressed Stop, or the work failed.
    notSent: "Not sent yet",
    // How many of several.
    someNotSent: "{{count}} not sent yet",
    // The button: what ends first, then the messages go. `question` skips {{agent}}'s question, `change` rejects its change.
    send: { nothing: "Send", work: "Stop and send", question: "Skip and send", change: "Reject and send" },
    sendAll: "Send all",
    // What that button does, as its tooltip.
    tips: {
      work_one: "Stops {{agent}}, then sends your message",
      work_other: "Stops {{agent}}, then sends all messages",
      question_one: "Skips the question, then sends your message",
      question_other: "Skips the question, then sends all messages",
      change_one: "Rejects the change, then sends your message",
      change_other: "Rejects the change, then sends all messages",
    },
    // The arrow of one message, and what it does. The others follow at the next step.
    sendThis: "Send this message",
    thisFirst: {
      nothing: "Send this message first",
      work: "Stops {{agent}}, then sends this message first",
      question: "Skips the question, then sends this message first",
      change: "Rejects the change, then sends this message first",
    },
    edit: "Edit message",
    remove: "Remove message",
    // On the small bar at the foot of the 3D view while the chat is closed.
    count_one: "{{count}} message waiting",
    count_other: "{{count}} messages waiting",
    countNotSent_one: "{{count}} message not sent yet",
    countNotSent_other: "{{count}} messages not sent yet",
  },
  // To talk instead of typing.
  voice: {
    speak: "Speak",
    // `page` is the text below, as a link.
    pickModel: "Pick a speech model in {{page}} first.",
    page: "Settings › Voice",
    writing: "Transcribing…",
    recording: "Recording",
    // Throws the recording away.
    cancel: "Discard",
    use: "Use recording",
  },
  // The commands you type after a /, such as /check. Their names are the same in every language.
  commands: {
    name: "Commands",
    none: "No matching commands or skills.",
    // A skill is a message you send often, saved under a name.
    noSkills: "No skills yet. {{agent}} offers to save requests you repeat.",
    // What each command does, in the list.
    about: {
      real: "Set real speeds and times",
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
    offer: "Save as skill?",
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
    none: "No models match “{{words}}”.",
    // How hard the model thinks. More finds more, and costs more.
    effort: "Effort",
    autoEffort: "Auto",
    // From least to most. `xhigh` is more than high.
    efforts: { low: "Low", medium: "Medium", high: "High", xhigh: "Extra", max: "Max" },
  },
  // Whether {{agent}} asks before it uses a tool, such as looking at a part or reading a web page.
  tools: {
    name: "Tool use",
    now: "Tool use: {{choice}}",
    choices: { no: "Auto", yes: "Ask first" },
    about: {
      no: "Runs without asking. Tools can only read and ask questions.",
      // Allow and Deny are the two buttons of that name.
      yes: "You allow or deny each tool use.",
    },
  },
  // What you sent, in the chat.
  yours: {
    edit: "Edit",
    editName: "Edit your message",
    editAbout: "{{agent}} answers again from here. Later messages are removed.",
    sendEdited: "Send the edited message",
    // Puts the machine back to how it was just before this message. "Rewind" as you wind back a film.
    rewind: "Rewind to here",
    // In its place, on the button that can't work: the message is from before Kinemate kept a rewind point with each.
    noRewind: "No rewind point for this message",
  },
  // The small menu of "Rewind to here", and the line in the chat after it.
  rewind: {
    // `time` is when the message was sent, such as "2:41 PM".
    to: "Rewind to {{time}}",
    // The two choices: the machine and the chat, or only the machine.
    everything: "Rewind everything",
    keepChat: "Rewind, keep the chat",
    // Under the choices.
    saved: "Your current work is saved first.",
    // Before that line, when the person changed the machine by hand after the message.
    edits_one: "This also undoes {{count}} edit made by hand.",
    edits_other: "This also undoes {{count}} edits made by hand.",
    // In place of both lines, with the choices off.
    otherFile: "The module is on another STEP file since this message.",
    // While Kinemate stops {{agent}} first.
    going: "Rewinding",
    done: "Rewound to {{time}}",
    // The button on that line. `undoName` is its tooltip, and what a screen reader says.
    undo: "Undo rewind",
    undoName: "Undo rewind to {{time}}",
    cant: "Kinemate couldn't rewind.",
  },
  // One thing {{agent}} did, such as "Looking at Lift", with a mark for how it ended.
  tool: {
    done: "Done",
    failed: "Failed",
    // Kinemate checks what {{agent}} hands in. This one had a mistake, so {{agent}} got it back.
    sentBack: "Kinemate found an error. {{agent}} is correcting it.",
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
    noAnswer: "No answer: {{agent}} uses its best evidence.",
    // On a question or a request that nobody answered before {{agent}} stopped: it can't be answered any more.
    runEnded: "No answer: the run ended first.",
    // For everyone who watches while the builder has the choice.
    waiting: "Waiting for the builder.",
    waitingAnswer: "Waiting for the builder to answer.",
    // On the option {{agent}} would pick itself.
    recommended: "Recommended",
    options: "Answers",
    several: "Select all that apply.",
    // The box for an answer in your own words.
    own: "Custom answer",
    ownHint: { alone: "Your answer", beside: "Or type your own answer", add: "Add details" },
    sendOwn: "Send your answer",
    // Sends the answers to one question. `sendAll` sends those of several questions.
    send_one: "Send answer",
    send_other: "Send {{count}} answers",
    sendAll: "Send answers",
    next: "Next",
    skip: "Skip",
    // To give no answer.
    skipGuess: "Let {{agent}} decide",
    skipped: "Skipped: {{agent}} decides.",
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
    notMade: "Not applied: {{why}}",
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
    // After the first steps of a change of many steps.
    more_one: "and {{count}} more step",
    more_other: "and {{count}} more steps",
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
    showsUp: "appears at {{station}}",
    stays: "stays where it is",
    // How a move speeds up and slows down. Both blanks are one of the words under `profiles`.
    profile: "{{from}} → {{to}} profile",
    // Air: as an air cylinder moves. Constant: at one speed. Custom: a curve the person drew.
    profiles: { air: "air", smooth: "smooth", even: "constant", own: "custom" },
    // The parts turn to glass while the step plays.
    seeThrough_one: "{{count}} part transparent during the step",
    seeThrough_other: "{{count}} parts transparent during the step",
    // What holds a carried thing when the cycle starts.
    startsOn: "starts on {{holder}}",
    // Something moves along with what it is mounted on.
    mountedOn: "now mounted on {{name}}",
    mountedOnNothing: "no longer mounted",
    // From how far on its way a lift or a pusher takes things along.
    carriesFrom: "carries from {{from}} → {{to}}",
    liftsFrom: "lifts from {{from}}",
    pushesFrom: "pushes from {{from}}",
    carriesNothing: "no longer carries anything",
    // Where it stands when the cycle starts.
    startsAt: "starts at {{from}} → {{to}}",
    spins: "rotates continuously now",
    turns: "turns back and forth now",
    // A pulley is a wheel that a belt turns. `diameter` is its size in mm.
    turnsWith: "turns with {{belt}} (pulley {{diameter}} mm)",
    ownSteps: "now has its own steps",
    // A pin joins two parts so they turn against each other. `point` is where, such as "[10, 0, 25]".
    pinned: "pinned to {{name}} at {{point}} mm",
    pinMoved: "pinned to {{name}} at {{from}} → {{to}} mm",
    pinnedToNothing: "no longer pinned",
    point: "[{{x}}, {{y}}, {{z}}]",
    speed: "runs at {{speed}} mm/s",
    noSpeed: "speed removed",
    // Copies of a carried thing, such as more pallets. `copies` is a list, each written as `copyAt`, or as `copyOn` when it has a holder of its own.
    adds: "adds {{copies}}",
    copyAt: "{{name}} at {{station}}",
    copyOn: "{{name}} at {{station}} on {{holder}}",
    takesAway: "removes {{copies}}",
    // What is different about one copy when the cycle starts: its station, what holds it, or its name.
    copyStartsAt: "{{name}} starts at {{from}} → {{to}}",
    copyStartsOn: "{{name}} starts on {{holder}}",
    copyNamed: "{{name}} is now named {{now}}",
  },
  // What {{agent}} found on the machine and hands in, as a list.
  found: {
    name: "Detected motion",
    newest: "Newest proposal",
    // `when` is a day and a time.
    by: "Detected {{when}} by {{person}}",
    // `proposal` is a file name, such as "p003".
    savedAs: "Saved as {{proposal}}.",
    belts: "Belts",
    movingGroups: "Moving groups",
    // Places where things stop.
    stations: "Stations",
    cycle: "Draft cycle",
    // How sure {{agent}} is of what it found. Nothing shows when it is sure.
    unsure: "uncertain",
    fairlySure: "likely",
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
    addOne: "Add “{{view}}” to saved views",
    takeOut: "Remove “{{view}}” from saved views",
    // The person hid all parts of the view.
    nothingShows: "All parts of “{{view}}” are hidden.",
    cantFrame: "All its parts are hidden, so it can't be framed.",
    leftOut: "Some views were left out because all their parts are hidden.",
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
    noMatch: "No chats match “{{words}}”.",
    count_one: "{{count}} chat",
    count_other: "{{count}} chats",
    // It stopped with no end, such as when the computer was switched off.
    didntEnd: "Interrupted",
    cantRead: "Kinemate couldn't read this chat.",
    // Shows again, one after the other, what {{agent}} looked at.
    replay: "Replay",
    stopReplay: "Stop",
    // To write more in this chat.
    continue: "Continue",
    busyElsewhere: "{{agent}} is working in another chat",
    clear: {
      name: "Clear history",
      title: "Clear the history?",
      count_one: "{{count}} chat on this computer",
      count_other: "{{count}} chats on this computer",
      about: "Deletes all chats about this module from this computer. Saved proposals are kept.",
      aboutWorking: "Deletes all chats about this module from this computer, except the one still working. Saved proposals are kept.",
      // After one of these two, when one of the chats holds a rewind of the machine.
      rewinds: "Their rewinds can't be undone any more.",
      submit: "Delete chats",
      done: "History cleared",
    },
    // `chat` is what the person asked first in it.
    delete: {
      name: "Delete chat: {{chat}}",
      title: "Delete this chat?",
      about: "Deletes “{{chat}}” from this computer. Saved proposals are kept.",
      // After it, when the chat holds a rewind of the machine.
      rewinds: "Its rewinds can't be undone any more.",
      submit: "Delete chat",
      done: "Chat deleted",
    },
  },
  // A move you make by hand: the parts you pick slide, turn or run as a belt.
  move: {
    title: "New motion",
    // After the word "About", on the button that shows `about`.
    info: "new motion",
    about: "Click parts to add or remove them. Then add steps on the timeline.",
    close: "Cancel new motion",
    name: "Motion name",
    // The name of a move whose name the person left empty.
    unnamed: "Motion",
    kind: "Motion type",
    // What the move is: a straight way, a rotation, or a belt that runs. Not commands.
    kinds: { slide: "Slide", turn: "Turn", belt: "Belt" },
    // The direction it goes, and for a turn the line it turns about. X, Y and Z are the three axes of the drawing.
    way: { name: "Direction", about: "Along X, Y or Z, or normal to a face you pick.", axis: "Direction axis" },
    turnsAbout: { name: "Axis", about: "X, Y or Z, or normal to a face you pick.", axis: "Rotation axis" },
    // Plus or minus: which of the two ways along the axis.
    sign: "Direction sign",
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
      middle: "Centre of its parts",
      // After the word "About", on the button that shows `about`.
      info: "the pivot",
      about: "The point it rotates about. Pick the end face of its pin or shaft.",
      reset: "Reset to centre of parts",
    },
    // How fast a belt runs. The run is the time of the step.
    speed: { name: "Speed", about: "At 0, each item takes the whole run to reach its station." },
    // The furthest it can go from one end to the other: a slide in mm, a turn in degrees. How far it goes in one step is the step's own stroke or angle.
    stroke: { name: "Max stroke", about: "The limit for the stroke of its steps." },
    angle: { name: "Max angle", about: "The limit for the angle of its steps." },
    // Where on its stroke the drawing shows it.
    drawnAt: { name: "Drawn at", about: "Its position in the drawing, from 0 to the max stroke." },
    // How far a turn goes, such as "90 °".
    degrees: "{{angle}} °",
    parts: "Parts",
    partsName: "Parts in this motion",
    addParts: "Click parts to add them.",
    takeOut: "Remove {{part}}",
    make: "Add",
    makeName: "Add motion",
    // The same card for a motion that is there.
    edit: {
      title: "Edit motion",
      // After the word "About", on the button that shows `about`.
      info: "editing a motion",
      about: "Click parts to add or remove them.",
      close: "Cancel editing",
      saveName: "Save motion",
      // Why Slide, Turn and Belt are off.
      kindStays: "Steps or other motions use this type.",
      // Under its new stroke or angle: the one before, such as "was 50 mm".
      was: "was {{travel}}",
      // What its steps on the timeline do with the new stroke. `end` is the new stroke, such as "100 mm".
      follow_one: "{{count}} step now ends at {{end}}.",
      follow_other: "{{count}} steps now end at {{end}}.",
      // None of its steps went to the old end, so none changes.
      stay_one: "Its {{count}} step stays the same.",
      stay_other: "Its {{count}} steps stay the same.",
      followApproved_one: "{{count}} step now ends at {{end}}. Approve it again.",
      followApproved_other: "{{count}} steps now end at {{end}}. Approve them again.",
    },
    // Why a part can't join the move. `mover` is a belt or a moving group, by its name.
    cantJoin: {
      moves: "{{part}} already moves with {{mover}}.",
      holds: "{{part}} contains parts of {{mover}}, which has its own motion.",
      inside: "{{part}} is in {{holder}}, which is already in this motion.",
    },
  },
} as const;
