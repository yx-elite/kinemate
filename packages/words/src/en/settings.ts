export const settings = {
  title: "Settings",
  profile: { name: "Profile" },
  ai: { name: "AI settings" },
  // Talking to Kinora. Not the language of the app.
  voice: { name: "Voice" },
  usage: { name: "Usage" },
  workspaces: { name: "Workspaces" },
  // How the app itself looks. Not the module page Look, which is about the machine.
  appearance: {
    name: "Appearance",
    about: "How Kinemate looks on this computer.",
    display: { title: "Display", about: "Theme, panels and text size." },
    theme: {
      name: "Theme",
      about: "Applies right away on this computer.",
      light: "Light",
      dark: "Dark",
      system: "Same as system",
      notSaved: "The theme was not saved. {{why}}",
    },
    seeThrough: { name: "See-through", about: "Frosted cards over the 3D view. Off is lighter." },
    // The cards beside the 3D view, such as the list of parts.
    panels: {
      name: "Panels",
      about: "Where they stand on the 3D pages. Drag a title or a name to move one.",
      sides: "Both sides",
      float: "Floating",
      // All of them on the right side. Not "everything is fine".
      right: "All right",
    },
    textSize: { name: "Text size", about: "The words in the panels beside the 3D view.", small: "Small", larger: "Larger" },
    language: {
      name: "Language",
      about: "Buttons, menus and messages. Part names stay as they are.",
      auto: "Same as this computer",
      notSaved: "The language was not saved. {{why}}",
    },
  },
  about: { name: "About" },
} as const;
