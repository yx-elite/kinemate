/**
 * The Model page and what every page with the 3D view shares: the stage and its bar, the panels, the
 * parts, views, the section, placement and the Display card. `part` is the name of a part, which stays as
 * it is, `mover` the name of a belt or moving group, `revision` the number of a STEP file, such as
 * "rev01", and `version` that of a saved version, such as "v003". The builder is the person who may change
 * the module now. Overview, Look and Motion are the names of pages.
 */
export const model = {
  // What the 3D view shows and how to move in it, for screen readers.
  preview: "3D preview of {{revision}}: drag to rotate, right-drag to pan, scroll or pinch to zoom",

  // In the middle of the stage while there is no 3D view: a title, a line under it and maybe a button.
  waiting: {
    // The parts tree is the list of the parts, each under the sub-assembly it is in.
    noFileDetail: "Import one on the Overview page.",
    toOverview: "Go to Overview",
    versionGone: "This version's STEP file is missing",
    versionGoneDetail: "It was deleted from the module's folder. This version can't be viewed or restored.",
    treeFailed: "Kinemate couldn't read the parts tree",
    stopped: "Processing stopped",
    // The 3D model is being made.
    onItsWay: "Preparing the 3D model",
    treeNotRead: "The parts tree of {{revision}} hasn't been read yet.",
    readTree: "Read the parts tree",
    // For everyone but the builder, whose own Kinemate does the work.
    treeByBuilder: "It appears once the builder's Kinemate has read {{revision}}.",
    noModel: "No 3D model yet",
    notProcessed: "{{revision}} hasn't been processed.",
    modelByBuilder: "It appears once the builder's Kinemate has processed {{revision}}.",
    opening: "Opening the 3D model",
    cannotOpen: "Kinemate couldn't open the 3D model",
    cannotOpenDetail: "This browser couldn't show it. Reload to try again.",
    // To load the page again.
    reload: "Reload",
  },

  // The bar along the top. `back` leads to the workspace.
  nav: { back: "Back to {{workspace}}", pages: "Module pages" },

  // The bar at the foot of the stage. Its buttons show only an icon, and these are their names.
  bar: {
    // The whole bar: how you see the machine.
    name: "View",
    // To make the chosen part fill the screen.
    fitPart: "Fit selected part",
    fitParts: "Fit selected parts",
    // To let the camera go under the floor and look up.
    belowFloor: "Orbit below floor",
    // The showcase tour: a film of the machine, made of shots.
    playTour: "Play tour",
  },

  // Small see-through notes at the foot of the stage, with what the picture costs the computer. They change all the time and have little room.
  readouts: {
    name: "Measures",
    // How wide one square of the floor grid is. Only a screen reader hears the words round `length`, such as "100 mm".
    square: "1 square = {{length}}",
    squareHint: "One floor square",
    // fps is short for frames per second: how many pictures a second. `rate` is how many.
    fps: "{{rate}} fps",
    // In place of the frame rate while the picture stands still. Not "yet".
    still: "idle",
    // How many times the computer draws something for one picture. `draws` and `triangles` are how many.
    draws_one: "{{draws}} draw",
    draws_other: "{{draws}} draws",
    // The small flat faces the 3D model is made of. The number is in short, such as "2.8 M".
    triangles_one: "{{triangles}} triangle",
    triangles_other: "{{triangles}} triangles",
  },
  // The names of those numbers, also beside their switches on the Display card.
  counters: { fps: "Frame rate", draws: "Draws", triangles: "Triangles" },

  // The Display card: how the stage shows the machine to you.
  display: {
    name: "Display",
    // The cards beside the 3D view: parts, details and chat. The choices are "Both sides", "Floating" and "Right side".
    panels: "Panels",
    panelsAbout: "Drag a panel's title to move it.",
    // In place of one of the ready-made layouts: you put the panels somewhere yourself.
    panelsOwn: "Custom",
    // The lines on the floor under the machine.
    grid: "Floor grid",
    // The cards let the machine shine through.
    seeThrough: "Transparency",
    seeThroughAbout: "Frosted cards over the 3D view. Off is faster.",
    arrows: "Motion arrows",
    // A move is a slide or a turn of a part of the machine.
    arrowsAbout: "Direction of belts and long motions.",
    arrowSize: "Arrow size",
    arrowSizes: { small: "Small", medium: "Medium", large: "Large" },
    // The names that stand on the machine in 3D.
    labels: "Labels",
    // A station is a place where the machine does something, such as pressing.
    labelsAbout: "Names of belts, moving groups and stations.",
    smallParts: "Hide small parts",
    smallPartsAbout: "In this browser only.",
    // The size under which parts hide, or none.
    under: "Under {{size}} mm",
    off: "Off",
    hidden_one: "{{count}} part hidden",
    hidden_other: "{{count}} parts hidden",
  },

  // The Views card: ways to look at the machine that the builder saved. A view is where the camera stands.
  views: {
    name: "Views",
    title: "Saved views",
    about: "Saved for everyone. Press Shift and a number to open a view.",
    none: "No saved views yet.",
    find: "Find a view",
    noneFound: "No matching views.",
    nameField: "View name",
    // The name a view gets when nobody types one.
    newName: "View {{number}}",
    save: "Save view",
    notReady: "Views can be saved once the model is loaded.",
    // A mark on a view that also cuts the machine open.
    withSection: "with a section",
    rename: "Rename {{view}}",
    newNameFor: "New name for {{view}}",
    delete: {
      one: "Delete {{view}}",
      action: "Delete view",
      title: "Delete {{view}}?",
      about: "A saved camera view of this module.",
      what: "Deletes it for everyone who opens this module. Undo restores it.",
      done: "Deleted {{view}}",
    },
  },
  // The handle of a row you put in order, such as a view or a shot of the tour.
  grip: { move: "Move {{name}}", how: "Drag, or use the arrow keys" },

  // The Placement card: how the machine stands in the world. Three short questions, each with its answer beside it.
  placement: {
    name: "Placement",
    onlyYou: "Only you see this. The builder can save it for everyone.",
    up: "Up axis",
    // The answer Kinemate took from the STEP file.
    upFromFile: "From the file",
    upAxis: "Up axis",
    axes: { z: "Z points up", y: "Y points up" },
    front: "Front side",
    frontAbout: "The operator side of the machine.",
    frontSide: "Front side",
    // Takes the side the camera looks at now.
    useView: "Use this view",
    turnCamera: "Look at a side of the machine first, not from above or below.",
    // To click on a flat face of the machine in 3D.
    clickFace: "Pick face",
    floor: "Floor height",
    floorAbout: "The flat face the machine stands on.",
    floorAt: "{{height}} mm",
    // The answer when you chose no face, and the button that goes back to it.
    lowest: "Lowest point",
  },

  // The hint at the top of the stage while you click a face of the machine in 3D. Each kind has its name, what to click, and what was wrong with the last click.
  pick: {
    label: {
      floor: "Floor height",
      // The front side of the machine.
      front: "Front",
      cut: "Section",
      move: "Direction",
    },
    ask: {
      floor: "Click a flat face the machine stands on.",
      front: "Click a face on the front of the machine.",
      cut: "Click a face to cut along.",
      // The move goes straight out of the face, at a right angle.
      move: "Click a face. Its normal sets the direction.",
    },
    missed: {
      floor: "That face isn't flat. Click one that faces up or down.",
      front: "That face lies flat. Click one on a side of the machine.",
      cut: "Click a face on the machine.",
      move: "Click a face on the machine.",
    },
  },

  // The section: a cut through the machine, so you see inside. Not a part of a page.
  section: {
    name: "Section",
    none: "No section",
    // To show the other half of the machine.
    flip: "Flip",
    pick: "Pick face",
    pickAnother: "Pick another face",
    remove: "Remove section",
    // Before the number that says where the cut is, for a slanted cut, which is on no axis: how far along its own way. There is little room.
    along: "Normal",
    // The name of the field with that number. `axis` is X, Y or Z.
    at: "Section at {{axis}}",
    atSlant: "Section along normal",
  },

  // A note over the 3D view while it shows a saved version or another STEP file. Current is the module as it is now, as the menu beside its name calls it.
  viewing: {
    version: "Viewing {{version}}",
    file: "Viewing STEP file {{revision}}",
    // Stands before one of the next three.
    readOnly: "Read-only",
    versionAbout: "A saved version never changes.",
    versionSame: "Identical to the current module.",
    fileAbout: "Not the STEP file in use.",
    back: "Back to current",
    backToChange: "Go back to Current to change it.",
    backToSave: "Go back to Current to save a version.",
  },
  // A note over the 3D view while you try colours or light on the Look page that aren't saved. `why` is a whole sentence.
  trying: {
    note: "Look preview. {{why}}",
    onlyBuilder: "Only the builder can save it.",
    // To go back to the saved look.
    reset: "Reset",
  },

  // The menu that opens from the module's name: what the stage can show.
  switch: {
    menu: "Displayed version",
    // The button, for screen readers. `shown` is one of the next five, or "Viewing STEP file rev01".
    label: "{{module}}. Showing: {{shown}}",
    version: "Viewing {{version}}, read-only",
    // The module as it is now, not an old version.
    current: "Current",
    currentSameAs: "Current, same as {{version}}",
    currentChanged: "Current, with changes not in a version",
    currentHint: "Includes changes not saved in a version",
    // Beside "Current": the module has changes that are in no version.
    changed: "Changed",
    none: "No versions yet.",
    all: "All versions",
    save: "Save version…",
    files: "STEP files",
    // On the STEP file the module is on now.
    inUse: "In use",
  },

  // The panels beside the 3D view. They stand on its left or right side, or float over it.
  panels: {
    // Their names, on a strip at the side: the list of parts, the details of the chosen part, step, motion or shot, and the chat with {{agent}}.
    parts: "Parts",
    part: "Part",
    // One step of the machine's motion.
    step: "Step",
    // The motion you add or edit.
    motion: "Motion",
    // One shot of the camera in the tour.
    shot: "Shot",
    chat: "Chat",
    // `panel` is one of those names. Fold: to put it away at the side.
    open: "Open {{panel}}",
    fold: "Collapse {{panel}}",
    foldThis: "Collapse panel",
    leftNames: "Left panels",
    rightNames: "Right panels",
    // The places a panel can go to, in its menu and on the box where it will land while you drag it.
    left: "Left side",
    right: "Right side",
    floating: "Floating",
    topHalf: "Top half",
    bottomHalf: "Bottom half",
    beside: "Tab beside {{panel}}",
    // Two panels on one side: each gets half of it, or they share it and one shows at a time.
    split: "Split side",
    share: "Combine with {{panel}}",
    // The edges you drag, for screen readers.
    resize: "Resize the panel",
    resizeLeft: "Resize the left side",
    resizeRight: "Resize the right side",
    resizeHalves: "Resize the halves",
    resizeTree: "Resize the parts tree",
    resizeLook: "Resize the look settings",
    resizeChat: "Resize the chat",
    // On a phone, where each panel slides up from the foot of the screen.
    closeTree: "Close parts tree",
    closeLook: "Close look",
    closeChat: "Close chat",
  },
  // What a panel says while it has nothing to show: a title and a line under it.
  empty: {
    parts: "No parts yet",
    partsDetail: "They appear once the STEP file is read.",
    part: "No part selected",
    // A row of the list of parts.
    partDetail: "Click a part in the 3D view or the parts tree.",
    step: "No step selected",
    stepDetail: "Click a step or a shot on the timeline.",
    // Before the machine has any motion.
    motionDetail: "Ask {{agent}} to detect motion.",
  },

  // To hide parts in the 3D view and show them again, on buttons and in menus.
  show: {
    show: "Show",
    hide: "Hide",
    // Hides everything but the chosen part. "The rest" is all that was hidden this way.
    only: "Show only",
    rest: "Show the rest",
    all: "Show all",
    allParts: "Show all parts",
  },

  // The parts tree: every part in a list, under the sub-assembly it is in. A row opens to show what is inside it.
  tree: {
    name: "Parts tree",
    of: "Parts of {{revision}}",
    collapse: "Collapse all",
    search: "Search parts",
    found_one: "{{count}} found",
    found_other: "{{count}} found",
    // Which parts the search looks at: all of them, those that show in 3D, or the hidden ones.
    keep: "Filter",
    filters: { all: "All", visible: "Visible", hidden: "Hidden" },
    noneNamed: "No parts match “{{words}}”.",
    // No part shows, or none is hidden.
    noneHere: "No part here.",
    // One row that holds the fasteners of a sub-assembly: bolts, nuts and washers.
    fasteners: "Fasteners",
    // The buttons of a row, for screen readers. `part` is its name, such as "Leg 870" or "Leg 870 ×4" for four copies.
    openPart: "Expand {{part}}",
    closePart: "Collapse {{part}}",
    showPart: "Show {{part}}",
    hidePart: "Hide {{part}}",
    // Opens the row's menu.
    more: "More for {{part}}",
    moreFasteners_one: "More for {{count}} fastener",
    moreFasteners_other: "More for {{count}} fasteners",
    showFasteners_one: "Show {{count}} fastener",
    showFasteners_other: "Show {{count}} fasteners",
    hideFasteners_one: "Hide {{count}} fastener",
    hideFasteners_other: "Hide {{count}} fasteners",
    // Copies of one part, which share a row.
    showCopies_one: "Show {{count}} copy",
    showCopies_other: "Show {{count}} copies",
    hideCopies_one: "Hide {{count}} copy",
    hideCopies_other: "Hide {{count}} copies",
    // To show what is inside a row of the list, or put it away again.
    open: "Expand",
    close: "Collapse",
    openInside: "Expand all",
    // To fold the whole list down to its title, and back.
    fold: "Collapse parts tree",
    unfold: "Expand parts tree",
  },

  // The foot of the parts: what is hidden now. The number, the parts or the name in each is drawn bold.
  hidden: {
    name: "Hidden parts",
    // The name stands on a line of its own.
    only: "Showing only {{part}}",
    // `parts` is such as "4 parts", which you hid.
    parts_one: "{{parts}} hidden",
    parts_other: "{{parts}} hidden",
    // `number` is how many.
    fasteners_one: "{{number}} fastener hidden",
    fasteners_other: "{{number}} fasteners hidden",
    // Under "14 parts hidden": how many of those are fasteners.
    ofThem_one: "{{number}} is a fastener",
    ofThem_other: "{{number}} are fasteners",
    shown: "Fasteners shown",
    // Parts Kinemate isn't sure of.
    maybe_one: "{{number}} may be a fastener",
    maybe_other: "{{number}} may be fasteners",
  },
  // The builder says which parts are fasteners: bolts, nuts and washers.
  fasteners: {
    yes: "Yes",
    no: "No",
    // Opens the list of parts to answer for.
    check: "Check",
    title: "Check fasteners",
    about: "One answer applies to all copies of a part.",
    list: "Parts to check",
    copies_one: "{{count}} copy",
    copies_other: "{{count}} copies",
    // The name of a Yes and No choice, for screen readers.
    ask: "Is {{part}} a fastener",
    askThis: "Is it a fastener",
    askThese: "Are they fasteners",
  },

  // The card of the chosen part: facts, one to a line, each with its name before it.
  part: {
    name: "Selected part",
    // The card while several parts are chosen. Its title is such as "6 parts".
    names: "Selected parts",
    // Under the first names of them: how many other names there are.
    more_one: "{{count}} more",
    more_other: "{{count}} more",
    unselect: "Clear selection",
    // The link named a part this STEP file doesn't have.
    notHere: "Not in this revision",
    notHereDetail: "{{revision}} has no part with this path. It may be from another revision.",
    // Where the part is in the list of parts, such as "Line/Frame:1/Leg:2".
    path: "Path",
    // What it is: a part, or a sub-assembly, which holds parts.
    type: "Type",
    typePart: "Part",
    typeAssembly_one: "Sub-assembly of {{count}} part",
    typeAssembly_other: "Sub-assembly of {{count}} parts",
    // How many of this part the machine has.
    copies: "Copies",
    onlyOne: "The only one",
    oneOf: "One of {{all}}",
    // A button beside "One of 4", which selects all 4.
    selectAll: "Select all",
    // A bolt, a nut or a washer. The answers under it say who said so.
    fastener: "Fastener",
    fasteners: "Fasteners",
    yesBuilder: "Yes, set by the builder",
    noBuilder: "No, set by the builder",
    maybe: "Possibly, not checked yet",
    yesByName: "Yes, based on its name",
    // The sub-assembly it is in.
    parent: "Parent",
    // What it is made of. The link goes to the Look page.
    material: "Material",
    openInLook: "Open in Look",
    // To make the part fill the screen. There is little room.
    fit: "Fit",
  },

  // The menu of a part, from a right-click, and of the empty stage.
  menu: {
    of: "Menu of {{part}}",
    name: "Part menu",
    // Its title when the part moves with a belt or group.
    partIn: "{{part}} · in {{mover}}",
    material: "Open material in Look",
    changeMaterial: "Change material",
    markFastener: "Mark as fastener",
    notFastener: "Not a fastener",
    // The same for several parts at once.
    markFasteners: "Mark as fasteners",
    notFasteners: "Not fasteners",
    // Marks all that moves with the part.
    showMover: "Show {{mover}}",
    // A move is a slide or a turn you make by hand.
    makeMove: "Add motion",
    // Changes the slide, turn or belt the part moves with.
    editMove: "Edit motion",
    // A new shot of the tour's camera, which goes along with the part or looks at it.
    followShot: "Follow in a new shot",
    showShot: "Show in a new shot",
    addToChat: "Add to chat",
    // `count` is the most parts you can add at once.
    tooMany_one: "A message takes {{count}} part at most.",
    tooMany_other: "A message takes {{count}} parts at most.",
    addMover: "Add {{mover}} to chat",
    // The part's name in the STEP file, which often is its number at the company.
    copyNumber: "Copy part number",
    copiedNumber: "Copied {{number}}",
    notCopied: "Kinemate couldn't copy the part number.",
    // Opens a list of the six sides under it: from which side the camera looks at the machine.
    lookFrom: "View from",
  },
  sides: { front: "Front", back: "Back", left: "Left", right: "Right", top: "Top", bottom: "Bottom" },
} as const;
