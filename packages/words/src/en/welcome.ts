/** The first start: three short steps beside a film of a machine. */
export const welcome = {
  // The name of the page in the browser's tab.
  title: "Welcome · Kinemate",
  progress: "Step {{step}} of {{steps}}",
  next: "Continue",
  // One line on the film, beside each step.
  picture: {
    you: "Your STEP file, in motion.",
    ai: "{{agent}} finds what moves.",
    machine: "Your file stays on this computer.",
  },
  you: {
    title: "What should we call you?",
    text: "Your team sees this name and face.",
    name: "Display name",
    // To go on without a name.
    skip: "Skip",
  },
  ai: {
    title: "Which AI runs {{agent}}?",
    text: "Use one you already have.",
    later: "Set up later",
  },
  machine: {
    title: "Open your first machine",
    text: "A STEP file from any design program.",
    drop: "Drop your file here",
    // The line under it.
    choose: "or click to choose it",
    shared: "Open a shared folder",
    // To see the app before you open a machine.
    lookAround: "Look around first",
  },
  workspace: {
    title: "Name your workspace",
    name: "Workspace",
    // Inside the empty box. A workspace is often one line of a factory.
    example: "For example: Line 4",
    open: "Open machine",
  },
} as const;
