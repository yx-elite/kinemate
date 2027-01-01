/** The Library: machines to download and open in Kinemate. */
export const library = {
  title: "Library",
  about: "Machines to download and try. They come from GitHub.",
  // A quiet way in on the first start, beside the sample machine.
  browse: "Browse library",
  // The sections. A name shows only where there is more than one.
  sections: { kinemate: "From Kinemate" },
  // Names the button over a machine's tile that opens its details.
  details: "Details of {{name}}",
  // The button of a machine: one at a time, by how far it is.
  download: "Download",
  open: "Open",
  update: "Update",
  // What stands beside that button.
  state: {
    // Both are sizes, such as "8 MB of 16.5 MB".
    downloading: "{{done}} of {{size}}",
    unpacking: "Unpacking…",
    opening: "Opening…",
    here: "On this computer",
    // A newer edition waits. `size` is its download.
    update: "New edition · {{size}}",
    needsInternet: "Needs the internet",
  },
  // The details of one machine.
  facts: {
    model: "Type",
    parts: "Parts",
    motion: "Motion",
    // It has one cycle.
    included: "Included",
    // How many cycles it has, when there is more than one. The Motion page calls them so too.
    motions_one: "{{count}} cycle",
    motions_other: "{{count}} cycles",
    // The getting-started guide shows how to make it.
    inGuide: "Made in the guide",
    none: "Not yet",
    designs: "Designs",
    compare_one: "{{count}}",
    compare_other: "{{count}} to compare",
    edition: "Edition",
    author: "Made by",
    licence: "Licence",
    // How much of the disk it takes.
    onDisk: "On the disk",
  },
  remove: {
    name: "Remove download",
    title: "Remove this download?",
    // `size` is how much of the disk it takes, such as "80 MB".
    text: "This frees up to {{size}}. Your workspaces stay. You can download it again.",
    submit: "Remove",
    done: "Download removed",
  },
  // There is no list to show.
  offline: {
    title: "No connection to the library",
    detail: "Connect to the internet, then try again. Your own work needs no internet.",
  },
} as const;
