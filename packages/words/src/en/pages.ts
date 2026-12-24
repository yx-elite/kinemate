/** The pages of a module, in the side panel and over the 3D view. */
export const pages = {
  overview: "Overview",
  // The machine in 3D, with its parts.
  model: "Model",
  // How the machine looks: its colours, light and background. Not how the app looks.
  look: "Look",
  // What moves on the machine, and when.
  motion: "Motion",
  // The saved versions of a module.
  versions: "Versions",
} as const;
