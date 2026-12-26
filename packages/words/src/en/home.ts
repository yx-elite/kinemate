/** Home: your workspaces and folders. */
export const home = {
  // What Kinemate is, in one line, for the browser. No page shows it.
  description: "AI-assisted machine animation for STEP files.",
  // The first page of the app. Not the home folder of a computer.
  title: "Home",
  workspaces: "Workspaces",
  openFolder: "Open folder…",
  newWorkspace: "New workspace",
  // Before the first workspace.
  empty: {
    title: "No workspaces yet",
    detail: "A workspace is one folder for one machine. It holds the machine's modules, STEP files and saved versions. Create a workspace, or open one that a colleague shared.",
  },
  // One workspace, drawn as a folder.
  folder: {
    open: "Open {{name}}",
    cantRead: "Can't read workspace.json",
    // It has no modules yet.
    empty: "Empty",
    // It stays in front of the others.
    pinned: "Pinned",
  },
} as const;
