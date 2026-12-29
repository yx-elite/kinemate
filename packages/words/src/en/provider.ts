/**
 * Choosing an AI, checking it and signing in. `program` is the name of an AI program, such as Claude Code or Codex.
 * Names stay as they are.
 */
export const provider = {
  // The AI that {{agent}} runs on: one choice of several.
  name: "AI provider",
  runsOn: "{{agent}} runs on your own {{program}}.",
  notSetUp: "Not set up yet. Pick the AI that runs {{agent}}.",
  // The AI you use in one line, in the side panel, its menu and Settings.
  line: {
    checking: "Checking the AI…",
    // To set one up: a link, and what the line says while you have none.
    setUp: "Set up AI",
    // `program` is its name, often with its version, such as "Claude Code 2.1.337".
    ready: "{{program}} · ready",
    problem: "{{program}} · needs attention",
  },
  // The small menu of the AI: its title, and the line under it.
  menu: { title: "AI", notSetUp: "AI not set up", choose: "Choose how Kinemate connects to the AI." },
  // A way to the AI, listed beside programs such as Codex: you pay with a key instead of a plan.
  apiKey: "API key",
  // How an AI is doing, in a word or two.
  state: {
    name: "Status",
    // A tag on the AI you use now.
    active: "Active",
    checking: "Checking…",
    ready: "Ready",
    signedIn: "Signed in",
    // It gets in with an API key, not with a sign-in.
    withKey: "API key",
    missing: "Not installed",
    "signed-out": "Not signed in",
    "too-old": "Needs an update",
    problem: "Needs attention",
  },
  // One line under the status.
  detail: {
    withKey: "Runs with your API key from the keychain.",
    // `account` is an email address.
    signedInAs: "Signed in as {{account}}.",
    signedIn: "Signed in. Run a full test any time.",
  },
  testAgain: "Test again",
  testing: "Testing…",
  // The spoken name of the turning ring beside "Testing…".
  testingRing: "Testing",
  // To choose this AI.
  use: "Use {{program}}",
  // Looks once more whether the program is there, after you installed it or signed in.
  checkAgain: "Check again",
  copyCommand: "Copy {{command}}",
  // The API key of an AI. `service` is whose key it is, such as OpenAI. The keychain is where the computer keeps passwords.
  key: {
    name: "{{service}} API key",
    paste: "Paste your {{service}} API key",
    field: "Your API key",
    check: "Check key",
    about: "Saved in your keychain once it passes a test.",
    kept: "Kept in this computer's keychain, never in a file.",
    saved: "Saved in your keychain",
    // Two buttons: from now on the AI gets in with your key, or with your sign-in.
    use: "Use key",
    useSignIn: "Use sign-in",
    useInstead: "Use an API key instead",
    remove: "Remove key",
    removeAsk: "Remove your API key?",
    removeAbout: "Kinemate deletes it from this computer's keychain.",
    removed: "API key removed",
    // What happens to the AI without the key.
    thenStops: "The AI stops working until you set it up again.",
    thenKeeps: "{{program}} keeps its own sign-in.",
    thenGoesBack: "{{program}} goes back to its own sign-in.",
  },
  // The AI model {{agent}} runs on, such as "Opus 5.5".
  model: {
    name: "Model",
    // The bar is the row under the chat, with the box you write in.
    about: "You can also change it in the chat.",
    noList: "{{program}} can't list its models, so it picks one itself.",
    ownDefault: "Its own default",
    asking: "Asking {{program}}…",
  },
  // Where one AI differs from the others.
  notes: {
    // "Ask first" is a choice in the chat: {{agent}} asks before it changes something.
    webSearch: { name: "Web search", about: "Ask first doesn't cover web search on {{program}}." },
    // Services are the companies whose models OpenCode can use. `command` is a command to copy.
    services: { name: "Services", about: "Add services with {{command}}" },
  },
  signIn: {
    browser: "Finish signing in in your browser.",
    // The spoken name of the turning ring beside it.
    waiting: "Waiting",
    timedOut: "Sign-in timed out after 5 minutes. Sign in again.",
    // Under the Sign in button. `command` is a command to copy.
    orRun: "Or open a terminal and run {{command}}",
  },
  signOut: {
    name: "Sign out",
    ask: "Sign out of {{program}}?",
    about: "Runs {{command}}.",
    warning: "Also signs you out in the terminal and other apps.",
    done: "Signed out of {{program}}",
  },
  // The checks of an AI, one line each with a tick.
  checks: {
    name: "Checks",
    // What a line says once its check is done, and before it starts.
    done: {
      installed: "{{program}} is installed",
      "signed-in": "You are signed in",
      "test-question": "Test question answered",
      "key-works": "The key works",
      "key-saved": "The key is saved in your keychain",
    },
    // What it says while the check runs.
    running: {
      installed: "Looking for {{program}}…",
      "signed-in": "Checking that you are signed in…",
      "test-question": "Asking a test question…",
      "key-works": "Trying the key…",
      "key-saved": "Saving the key…",
    },
    allPassed_one: "{{count}} check passed",
    allPassed_other: "{{count}} checks passed",
    // The spoken name of a line's icon. `failed` shows as a word too.
    state: { passed: "Passed", failed: "Failed", running: "Running", waiting: "Not started" },
  },
  // On the first start: what the AI you picked still needs.
  nextStep: "Next step",
  howToInstall: "How to install",
  howToUpdate: "How to update",
  // The dialog that lists every AI over the 3D view. `name` is the button that opens it.
  connect: {
    name: "Connect AI",
    title: "Which AI runs {{agent}}?",
    about: "Use one you already have.",
    later: "Change it later in Settings",
  },
  // One line over the chat's box while the AI can't run.
  stopped: {
    missing: "{{program}} is not installed",
    "signed-out": "{{program}} is signed out",
    "too-old": "{{program}} needs an update",
    // You clicked Sign in, and the sign-in page is open in the browser.
    signingIn: "Finish in your browser",
  },
} as const;
