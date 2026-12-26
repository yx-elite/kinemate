/** The first start: three short steps beside a film of a machine. */
export const welcome = {
  // The name of the page in the browser's tab.
  title: "Welcome · Kinemate",
  progress: "Step {{step}} of {{steps}}",
  next: "Continue",
  // One line on the film, beside each step.
  picture: {
    you: "Your STEP file, in motion.",
    ai: "{{agent}} detects the motion.",
    machine: "Your file stays on this computer.",
  },
  you: {
    title: "Set up your profile",
    text: "Teammates see this name and picture.",
    name: "Display name",
    // To go on without a name.
    skip: "Skip",
  },
  ai: {
    title: "Choose your AI provider",
    text: "Use one you already have.",
    later: "Set up later",
  },
  machine: {
    title: "Open your first machine",
    text: "A STEP file from any CAD program.",
    drop: "Drop a STEP file here",
    // The line under it.
    choose: "or click to browse",
    shared: "Open a shared folder",
    // To see the app before you open a machine.
    lookAround: "Skip for now",
  },
  workspace: {
    title: "Name your workspace",
    name: "Workspace",
    // Inside the empty box. A workspace is often one line of a factory.
    example: "For example: Line 4",
    open: "Open machine",
  },
} as const;
