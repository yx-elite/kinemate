/**
 * The Model page and what every page with the 3D view shares: the stage and its bar, the panels, the
 * parts, views, the section, placement and the Display card. `part` is the name of a part, which stays as
 * it is, `mover` the name of a belt or moving group, `revision` the number of a STEP file, such as
 * "rev01", and `version` that of a saved version, such as "v003". The builder is the person who may change
 * the module now. Overview, Look and Motion are the names of pages.
 */
export const model = {
  // What the 3D view shows and how to move in it, for screen readers.
  preview: "3D preview of {{revision}}: drag to turn, right-drag to move, scroll or pinch to zoom",

  // In the middle of the stage while there is no 3D view: a title, a line under it and maybe a button.
  waiting: {
    // The parts tree is the list of the parts, each under the sub-assembly it is in.
    noFileDetail: "Import one on the Overview page. Its parts tree shows here within seconds.",
    toOverview: "Go to Overview",
    versionGone: "This version's STEP file is gone",
    versionGoneDetail: "Someone deleted it from the module's folder. The version can't show or come back.",
    treeFailed: "Kinemate couldn't read the parts tree",
    stopped: "Processing stopped",
    // The 3D model is being made.
    onItsWay: "3D model on its way",
    treeNotRead: "The parts tree of {{revision}} hasn't been read yet.",
    readTree: "Read the parts tree",
    // For everyone but the builder, whose own Kinemate does the work.
    treeByBuilder: "The parts tree of {{revision}} shows once the builder's Kinemate has read it.",
    noModel: "No 3D model yet",
    notProcessed: "{{revision}} hasn't been processed.",
    modelByBuilder: "It shows once the builder's Kinemate has processed {{revision}}.",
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
    // To let the camera go under the floor and look up.
    belowFloor: "Turn below the floor",
    // The showcase tour: a film of the machine, made of shots.
    playTour: "Play the tour",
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
    still: "still",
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
    // The cards beside the 3D view: parts, details and chat. The choices are "Both sides", "Floating" and "All right".
    panels: "Panels",
    panelsAbout: "Where they stand. Drag a panel by its title to move just that one.",
    // In place of one of the ready-made layouts: you put the panels somewhere yourself.
    panelsOwn: "Your own",
    // The lines on the floor under the machine.
    grid: "Floor grid",
    // The cards let the machine shine through.
    seeThrough: "See-through",
    seeThroughAbout: "Frosted cards. Off is lighter for a slow computer.",
    arrows: "Motion arrows",
    // A move is a slide or a turn of a part of the machine.
    arrowsAbout: "Which way belts and long moves go.",
    arrowSize: "Arrow size",
    arrowSizes: { small: "Small", medium: "Medium", large: "Large" },
    // The names that stand on the machine in 3D.
    labels: "Labels",
    // A station is a place where the machine does something, such as pressing.
    labelsAbout: "Names of belts, moving groups and stations.",
    smallParts: "Hide small parts",
    smallPartsAbout: "Hides parts smaller than this. Only on this browser.",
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
    about: "The builder saves them for everyone. Press Shift and a view's number to go there.",
    none: "No saved views yet.",
    find: "Find a view",
    noneFound: "No view has that name.",
    nameField: "Name of the view",
    // The name a view gets when nobody types one.
    newName: "View {{number}}",
    save: "Save view",
    notReady: "The view can be saved once the model shows.",
    // A mark on a view that also cuts the machine open.
    withSection: "with a section",
    rename: "Rename {{view}}",
    newNameFor: "New name for {{view}}",
    delete: {
      one: "Delete {{view}}",
      action: "Delete view",
      title: "Delete {{view}}?",
      about: "A saved camera view of this module.",
      what: "It is gone for everyone who opens this module. Undo brings it back.",
      done: "Deleted {{view}}",
    },
  },
  // The handle of a row you put in order, such as a view or a shot of the tour.
  grip: { move: "Move {{name}}", how: "Drag, or use the arrow keys" },

  // The Placement card: how the machine stands in the world. Three short questions, each with its answer beside it.
  placement: {
    name: "Placement",
    onlyYou: "Only you see this. The builder can save it for everyone.",
    up: "Which way is up",
    upAbout: "The axis of the drawing that points to the sky.",
    // The answer Kinemate took from the STEP file.
    upFromFile: "From the file",
    upAxis: "Up axis",
    axes: { z: "Z points up", y: "Y points up" },
    front: "Which side is the front",
    frontAbout: "The side of the machine people work at.",
    frontSide: "Front side",
    // Takes the side the camera looks at now.
    useView: "Use this view",
    turnCamera: "Turn the camera to look at a side of the machine, not from above or below.",
    // To click on a flat face of the machine in 3D.
    clickFace: "Click a face",
    floor: "Where the floor is",
    floorAbout: "The flat face the machine stands on, such as the bottom of its feet.",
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
      move: "Way it moves",
    },
    ask: {
      floor: "Click a flat face the machine stands on.",
      front: "Click a face on the front of the machine.",
      cut: "Click a face to cut along.",
      // The move goes straight out of the face, at a right angle.
      move: "Click a face the move goes square to.",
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
    pick: "Pick a face",
    pickAnother: "Pick another face",
    remove: "Remove the section",
    // Before the number that says where the cut is, for a slanted cut, which is on no axis: how far along its own way. There is little room.
    along: "Along",
    // The name of the field with that number. `axis` is X, Y or Z.
    at: "Section at {{axis}}",
    atSlant: "Section at Along",
  },

  // A note over the 3D view while it shows a saved version or another STEP file. Current is the module as it is now, as the menu beside its name calls it.
  viewing: {
    version: "Viewing {{version}}",
    file: "Viewing STEP file {{revision}}",
    // Stands before one of the next three.
    readOnly: "Read-only",
    versionAbout: "A saved version never changes.",
    versionSame: "The module is just like this now.",
    fileAbout: "Not the STEP file in use.",
    back: "Back to current",
    backToChange: "Go back to Current to change it.",
    backToSave: "Go back to Current to save a version.",
  },
  // A note over the 3D view while you try colours or light on the Look page that aren't saved. `why` is a whole sentence.
  trying: {
    note: "Trying a look. {{why}}",
    onlyBuilder: "Only the builder can save it.",
    // To go back to the saved look.
    reset: "Reset",
  },

  // The menu that opens from the module's name: what the stage can show.
  switch: {
    menu: "What the stage shows",
    // The button, for screen readers. `shown` is one of the next five, or "Viewing STEP file rev01".
    label: "{{module}}. Showing: {{shown}}",
    version: "Viewing {{version}}, read-only",
    // The module as it is now, not an old version.
    current: "Current",
    currentSameAs: "Current, same as {{version}}",
    currentChanged: "Current, with changes no version keeps",
    currentHint: "The module as it is now, with changes no version keeps yet",
    // Beside "Current": the module has changes that are in no version.
    changed: "Changed",
    none: "No versions yet. Save one to go back to it later.",
    all: "All versions",
    save: "Save version…",
    files: "STEP files",
    // On the STEP file the module is on now.
    inUse: "In use",
  },

  // The panels beside the 3D view. They stand on its left or right side, or float over it.
  panels: {
    // Their names, on a strip at the side: the list of parts, the details of the chosen part, step or shot, and the chat with {{agent}}.
    parts: "Parts",
    part: "Part",
    // One step of the machine's motion.
    step: "Step",
    // One shot of the camera in the tour.
    shot: "Shot",
    chat: "Chat",
    // `panel` is one of those names. Fold: to put it away at the side.
    open: "Open {{panel}}",
    fold: "Fold {{panel}}",
    foldThis: "Fold the panel",
    leftNames: "Left panels",
    rightNames: "Right panels",
    // The places a panel can go to, in its menu and on the box where it will land while you drag it.
    left: "Left side",
    right: "Right side",
    floating: "Floating",
    topHalf: "Top half",
    bottomHalf: "Bottom half",
    beside: "Beside {{panel}}, as a tab",
    // Two panels on one side: each gets half of it, or they share it and one shows at a time.
    split: "Split the side in half",
    share: "Share a place with {{panel}}",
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
    partsDetail: "They show once the STEP file is read.",
    part: "No part chosen",
    // A row of the list of parts.
    partDetail: "Click a part of the machine, or a row of the parts.",
    step: "No step chosen",
    stepDetail: "Click a step or a shot on the timeline to see and change it.",
    // Before the machine has any motion.
    motionDetail: "Ask {{agent}} to find what moves. Its steps show on the timeline.",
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
    keep: "Keep",
    filters: { all: "All", visible: "Showing", hidden: "Hidden" },
    noneNamed: "No part named “{{words}}”.",
    // No part shows, or none is hidden.
    noneHere: "No part here.",
    // One row that holds the fasteners of a sub-assembly: bolts, nuts and washers.
    fasteners: "Fasteners",
    // The buttons of a row, for screen readers. `part` is its name, such as "Leg 870" or "Leg 870 ×4" for four copies.
    openPart: "Open {{part}}",
    closePart: "Close {{part}}",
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
    open: "Open",
    close: "Close",
    openInside: "Open all inside",
    // To fold the whole list down to its title, and back.
    fold: "Fold the parts",
    unfold: "Show the parts",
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
    about: "Kinemate thinks these may be fasteners. One answer covers all copies of a part.",
    list: "Parts to check",
    copies_one: "{{count}} copy",
    copies_other: "{{count}} copies",
    // The name of a Yes and No choice, for screen readers.
    ask: "Is {{part}} a fastener",
    askThis: "Is it a fastener",
  },

  // The card of the chosen part: facts, one to a line, each with its name before it.
  part: {
    name: "Selected part",
    unselect: "Clear the selection",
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
    // A bolt, a nut or a washer. The answers under it say who said so.
    fastener: "Fastener",
    yesBuilder: "Yes, the builder said",
    noBuilder: "No, the builder said",
    maybe: "Maybe, not checked yet",
    yesByName: "Yes, by its name",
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
    changeMaterial: "Change its material",
    markFastener: "Mark as fastener",
    notFastener: "Not a fastener",
    // Marks all that moves with the part.
    showMover: "Show {{mover}}",
    // A move is a slide or a turn you make by hand.
    makeMove: "Make this move",
    // A new shot of the tour's camera, which goes along with the part or looks at it.
    followShot: "Follow in a new shot",
    showShot: "Show in a new shot",
    addToChat: "Add to chat",
    addMover: "Add {{mover}} to chat",
    // The part's name in the STEP file, which often is its number at the company.
    copyNumber: "Copy part number",
    copiedNumber: "Copied {{number}}",
    notCopied: "Kinemate couldn't copy the part number.",
    // Opens a list of the six sides under it: from which side the camera looks at the machine.
    lookFrom: "Look from",
  },
  sides: { front: "Front", back: "Back", left: "Left", right: "Right", top: "Top", bottom: "Bottom" },
} as const;
