/** The first page, called Workspace on screen: your workspaces and folders. */
export const home = {
  // What Kinemate is, in one line, for the browser. No page shows it.
  description: "AI-assisted machine animation for STEP files.",
  // The first page of the app, with all workspaces.
  title: "Workspace",
  workspaces: "Workspaces",
  openFolder: "Open folder…",
  newWorkspace: "New workspace",
  // Before the first workspace.
  empty: {
    title: "No workspaces yet",
    detail: "A workspace is one folder for one machine.",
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
