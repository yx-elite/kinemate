/**
 * Reaching the AI that {{agent}} runs on. `program` is the name of an AI program, such as Claude Code or Codex, and
 * `service` the name of a company or its AI, such as OpenAI. Names stay as they are.
 */
export const ai = {
  // The setup checks: is the program there, are you signed in, does it answer?
  problems: {
    missing: "Kinemate can't find {{program}} on this computer.",
    signedOut: "{{program}} is installed, but you are not signed in.",
    keyRejected: "This key was rejected.",
    keyNotValid: "{{service}} says this API key isn't valid.",
    notAnthropicKey: "This isn't an Anthropic API key. It starts with sk-ant-.",
    usageLimit: "You reached your {{program}} usage limit.",
    // `time` is a time today, such as "3:00 PM".
    resetsAt: "It resets at {{time}}.",
    // `time` is a weekday and a time, such as "Monday 3:00 PM".
    resetsOn: "It resets on {{time}}.",
    billing: "Your API account has no credit.",
    tooOld: "Kinemate doesn't support your version of {{program}}.",
    update: "Update {{program}} to version {{version}} or newer.",
    updateFrom: "Update {{program}} to version {{version}} or newer. This one is {{found}}.",
    keychain: "The keychain didn't let Kinemate save or read your key.",
    failed: "Something went wrong.",
    noSavedKey: "No API key is saved in your keychain. Enter it again.",
    noKey: "No API key is saved. Add yours in Settings.",
    testKeyFirst: "Test the key before Kinemate saves it.",
    takesNoKey: "This AI takes no API key.",
    noCheck: '{{program}} has no "{{check}}" check.',
    notAsAsked: "{{program}} gave an unexpected answer: {{words}}",
    noAnswer: "{{program}} couldn't answer.",
    noAnswerWithin: "{{program}} didn't answer within {{seconds}} seconds.",
    stoppedWithoutAnswer: "{{program}} stopped without an answer.",
    ended: "{{program}} ended.",
    programEnded: "The program ended.",
    refusedRequest: "{{program}} refused the request.",
    unsure: "{{program}} didn't say if you are signed in.",
    notSignedOutWithin: "{{program}} didn't sign out within {{seconds}} seconds.",
    notSignedOut: "{{program}} couldn't sign out.",
    stillSignedOut: "{{program}} finished, but you are still not signed in.",
    stoppedBeforeSignIn: "{{program}} stopped before you signed in.",
  },
  // A check that passed says what it found.
  passed: {
    signedIn: "Signed in",
    // `plan` is the name of a plan, such as "ChatGPT Plus".
    signedInWith: "Signed in with {{plan}}",
    signedInWithKey: "Signed in with an {{service}} API key",
    withYourKey: "With your API key",
    withYourServiceKey: "With your {{service}} API key",
    claudePlan: "Claude subscription",
    keySaved: "Saved in your keychain",
    keyNowSaved: "Key saved in your keychain",
    answered: "Answered in {{seconds}} s",
    answeredFor: "Answered in {{seconds}} s · US ${{usd}}",
    // The price is Kinemate's own estimate.
    answeredForAbout: "Answered in {{seconds}} s · about US ${{usd}}",
    // `where` is the text `runsOn` or `runsOnVariable` below.
    answeredElsewhere: "Answered in {{seconds}} s · {{where}}. Web search may not work there.",
  },
  // `host` is an internet address, such as "api.example.com".
  runsOn: "Runs on {{host}} (from your {{program}} settings)",
  // An environment variable is a setting of the computer or its terminal that programs read, such as ANTHROPIC_BASE_URL.
  runsOnVariable: "Runs on {{host}} (from an environment variable)",
  // Your settings or an environment variable name this address, but not the key for it, so it is not used.
  runsNotOn: "Doesn't run on {{host}}: its key is missing",
  // The one thing to do next: a button, or words with a command to copy after them.
  fixes: {
    install: "Install {{program}}",
    signIn: "Sign in",
    newKey: "Get a new key",
    addCredit: "Add credit",
    run: "Open a terminal and run",
    runInside: "Open a terminal, run {{command}} and sign in with",
  },
  // The keychain is where the computer keeps passwords.
  keychain: {
    save: "The keychain didn't let Kinemate save your API key.",
    read: "The keychain didn't let Kinemate read your API key.",
    delete: "The keychain didn't let Kinemate delete your API key.",
  },
  // Why a message to {{agent}} couldn't start, or ended early.
  run: {
    installFirst: "Kinemate can't find {{program}} on this computer. Install it, then try again.",
    signInFirst: "{{program}} is installed, but you are not signed in. Open a terminal, run {{command}}, then try again.",
    signInAgain: "{{program}} says you are not signed in. Sign in, then try again.",
    noPrice: "No price is known for {{model}}, so the spending limit can't work. Choose another model, or turn the limit off in Settings › AI.",
    noPriceForDefault: "No price is known for this AI's default model, so the spending limit can't work. Choose another model, or turn the limit off in Settings › AI.",
    // `why` is another program's own words.
    proposalNotSaved: "Kinemate couldn't save the proposal: {{why}}",
    notStopped: "Kinemate couldn't end the program: {{why}}",
    endedEarly: "{{program}} ended in the middle of the turn: {{why}}",
    // {{agent}} looks at the machine and changes its motion through a small program of Kinemate's own, its tools.
    toolboxMissing: "{{agent}}'s tools didn't start. Restart Kinemate. If it happens again, install it again.",
    refused: "The model refused the request.",
    tooLong: "The model reached its output limit for one answer.",
    tooManySteps: "{{agent}} took too many steps in one turn.",
    unknownEnd: "The turn ended for a reason Kinemate doesn't know: {{reason}}.",
    noReason: "{{program}} ended the turn without saying how.",
    withError: "{{program}} ended the turn with an error.",
    stoppedWithError: "{{program}} stopped with an error.",
    noThread: "{{program}} opened no thread.",
    noResume: "{{program}} can't resume a session.",
    noInstructions: "This version of {{program}} can't take {{agent}}'s instructions. Update {{program}}, then try again.",
  },
  // Why something in the chat with {{agent}} can't be done now.
  chat: {
    setUpFirst: "Set up the AI in Settings first.",
    writeFirst: "Type a message for {{agent}} first.",
    // `module` is the name of a part of the machine someone builds, such as "Infeed".
    busy: "{{agent}} is already working on {{module}}. Wait until it is done, or stop it first.",
    stillWorking: "{{agent}} is still working in this chat. Stop it first, then delete the chat.",
    messageRead: "{{agent}} has already read this message.",
    runEnded: "This run has ended.",
    ended: "This chat has ended.",
    startNew: "This chat has ended. Start a new one.",
    noSuchMessage: "That message isn't in this chat.",
    answeredAlready: "This change was answered already.",
    // After a question that nobody answered for 30 minutes.
    answeredLate: "Your answer came too late: {{agent}} went on without it.",
    nothingToUndo: "There is no change of {{agent}}'s left to undo in this chat.",
    // `names` are steps or camera shots, and `count` how many.
    undoClash_one: "Not undone: {{names}} changed after {{agent}}'s change, and that edit would be lost. Change it manually instead.",
    undoClash_other: "Not undone: {{names}} changed after {{agent}}'s change, and those edits would be lost. Change them manually instead.",
    // The person deleted the showcase tour that {{agent}} had changed.
    tourGone: "Not undone: you deleted the tour {{agent}} changed. Undo that first.",
    // A version was restored, or the module was updated to another STEP file, since that change.
    undoOutdated: "Not undone: {{agent}} made this change on an earlier version or STEP file.",
    // Rewind to here: the machine goes back to how it was just before one of the person's messages in this chat.
    noCheckpoint: "Can't rewind: Kinemate didn't keep the machine at this message.",
    otherStepFile: "Can't rewind: the module is on another STEP file since then.",
    rewindGone: "This rewind was undone already, or a newer one came after it.",
    // Stands for a message with no words that asked {{agent}} to find what moves.
    findWhatMoves: "Detect motion",
  },
  // What {{agent}} does now, one line in the chat for each step. "Step" and "shot" as on the timeline.
  doing: {
    overview: "Looking at the whole machine",
    lookingInside: "Looking inside {{part}}",
    lookingAt: "Looking at {{part}}",
    searching: 'Searching for "{{words}}"',
    onePlace: "Looking at the parts in one place",
    asking: "Asking you a question",
    handingIn: "Submitting the detected motion",
    // The first part of a big motion, which {{agent}} submits in several parts.
    handingInParts: "Submitting the motion in parts",
    readingCycle: "Reading the cycle",
    changingSteps_one: "Changing a step",
    changingSteps_other: "Changing {{count}} steps",
    addingSteps_one: "Adding a step",
    addingSteps_other: "Adding {{count}} steps",
    changingMotion: "Changing the motion",
    // Steps, groups and belts alike: only their names are known then.
    removing_one: "Removing an item from the motion",
    removing_other: "Removing {{count}} items from the motion",
    // The same steps again, such as for each of four more printers.
    repeatingSteps_one: "Repeating steps for one more round",
    repeatingSteps_other: "Repeating steps for {{count}} more rounds",
    // `what` is a name, or one or more of the lines under `group`.
    changing: "Changing {{what}}",
    askingApproved: "Asking to change a step you approved",
    playingFrom: "Playing the cycle from {{from}} s",
    playing: "Playing {{from}} to {{to}} s of the cycle",
    choosingStep: "Choosing step {{step}} on the timeline",
    choosingSteps_one: "Choosing {{count}} step on the timeline",
    choosingSteps_other: "Choosing {{count}} steps on the timeline",
    namingHides: "Naming what hides step {{step}}",
    suggestingViews_one: "Suggesting a view",
    suggestingViews_other: "Suggesting {{count}} views",
    planningTour: "Planning the tour",
    suggestingTour_one: "Suggesting a tour of {{count}} shot",
    suggestingTour_other: "Suggesting a tour of {{count}} shots",
    readingCamera: "Reading the camera line",
    changingShots_one: "Changing a shot",
    changingShots_other: "Changing {{count}} shots",
    addingShot: "Adding a shot",
    removingShot: "Removing a shot",
    // Out of the film of the tour, or in it again.
    hidingParts: "Changing what the tour hides",
    searchingWeb: "Searching the web",
    searchingWebFor: "Searching the web for {{words}}",
    // `site` is a website, such as "example.com".
    reading: "Reading {{site}}",
    readingPage: "Reading a web page",
    using: "Using {{tool}}",
  },
  // What {{agent}} asks before it changes a step you approved. `from` is what it is now, and `to` what it would be.
  approved: {
    // `step` is what the step does, such as "Pop-up to 100 mm", and `change` one or more of the lines below. `why` is {{agent}}'s own words.
    question: '{{agent}} asks to change a step you approved, "{{step}}": {{change}}. {{why}}',
    remove: "remove it",
    move: "move to {{from}} → {{to}}",
    run: "go to {{from}} → {{to}}",
    // Who holds a carried thing, such as a pallet: a belt, a moving group or the ground.
    pass: "who holds it {{from}} → {{to}}",
    at: "appear at {{from}} → {{to}}",
    time: "time {{from}} s → {{to}} s",
    profile: "profile {{from}} → {{to}}",
    axis: "its group's axis {{from}} → {{to}}",
    origin: "its group's origin {{from}} → {{to}}",
    travel: "its group's travel {{from}} → {{to}}",
    // Stands for something the step doesn't have yet.
    nothing: "nothing",
    // A point or a way in 3D.
    point: "({{x}}, {{y}}, {{z}})",
    // How a move speeds up and slows down, as the person drew it.
    ownProfile: "custom ({{up}}% accelerating, {{down}}% decelerating)",
    // With soft corners: each change of speed is an S-curve and not a straight ramp.
    ownSoftProfile: "custom ({{up}}% accelerating, {{down}}% decelerating, {{soft}}% S-curve)",
  },
  // What changes of a belt or a moving group. `id` is its name, or the word `it`.
  group: {
    it: "it",
    on: "what {{id}} is mounted on",
    carries: "what {{id}} carries",
    startsAt: "where {{id}} starts",
    spins: "whether {{id}} rotates continuously",
    drivenBy: "what drives {{id}}",
    pinnedTo: "what {{id}} is pinned to",
    speed: "the speed of {{id}}",
    copies: "the copies of {{id}}",
  },
} as const;
