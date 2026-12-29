/** The Look page: scene, materials, factory and quality, the colour picker and the names of colours. */
export const look = {
  // The panel beside the machine. Its title is `pages.look`.
  close: "Close the look settings",
  // Names the three tabs for screen readers: Scene, Materials and Quality.
  tabs: "Settings",
  // The settings most people never need, folded away.
  advanced: "Advanced",
  // Names the small "i" beside a setting, for screen readers. `setting` is its name, such as "Lighting".
  about: "About {{setting}}",
  // At the foot of the panel: whether what you see is saved.
  saved: "Saved",
  saving: "Saving…",
  // The builder is the one person who changes the machine now. Everyone else can only try a look.
  onlyBuilder: "Only the builder can save",

  // A short note on the 3D view while the visual style is Ray traced: a picture that takes some seconds, made each time the view stands still.
  rays: {
    // The view moves, or has just stopped.
    waiting: "Ray traced · starts when the view rests",
    // Something shows that a ray traced picture can't have, so the usual view stays.
    selected: "Ray traced · clear the selection to start",
    cut: "Ray traced · remove the section to start",
    // The handles on the factory's floor show while its settings are open.
    factory: "Ray traced · close Factory settings to start",
    // The first picture is on its way.
    drawing: "Ray traced · drawing…",
    // A picture shows, and a finer one is on its way.
    finer: "Ray traced · {{percent}}%",
    done: "Ray traced · done in {{seconds}} s",
    failed: "Ray tracing failed. Realistic shows instead.",
    // Saves the picture as a file.
    save: "Save image",
  },

  // What stands round the machine: its background and its light.
  scene: {
    title: "Scene",
    reset: "Reset scene",
    // How the machine is drawn: in its colours with plain shading, as a line drawing, as in a photo, or as a photo-like still that takes some seconds to draw.
    style: "Visual style",
    styles: { shaded: "Shaded", outline: "Outline", realistic: "Realistic", raytraced: "Ray traced" },
    // Under the pictures, which can't be chosen then. A graphics chip is the part of a computer that draws 3D.
    styleNoChip: "Other styles need a graphics chip",
    // Under the pictures too. WebGPU is how a browser gives a page the whole graphics chip; its name stays as it is.
    raysNoChip: "Ray traced needs WebGPU and a newer graphics chip",
    background: "Background",
    backdrops: {
      // The app's own light or dark ground.
      page: "Default",
      // The studio of a photographer, with an empty wall that bends into the floor.
      studio: "Studio",
      "studio-soft": "Soft studio",
      "studio-dark": "Dark studio",
      "studio-dark-soft": "Soft dark",
      factory: "Factory",
      // A photo of the room that lights the machine.
      scene: "Room",
      // A colour you pick yourself.
      colour: "Custom",
    },
    // The colour of the background you pick yourself.
    backgroundColour: "Colour",
    // Opens the settings of the factory.
    factory: "Factory settings",
    lighting: "Lighting",
    lightingInfo: "The room that lights the machine.",
    rooms: {
      studio: "Studio",
      workshop: "Workshop",
      warehouse: "Warehouse",
      // Short for laboratory.
      lab: "Lab",
      // A big, high room, such as a sports hall. Not a corridor.
      hall: "Hall",
      "photo-studio": "Photo studio",
    },
    // The strongest light, as the sun is. The four choices say where it comes from.
    mainLight: "Main light",
    suns: {
      // From above.
      overhead: "Top",
      // From just over the floor, as in the morning.
      morning: "Low",
      side: "Side",
      // From behind the machine.
      backlit: "Back",
    },
    brightness: "Brightness",
    // Where the main light comes from round the machine, how high it stands and how strong it is.
    lightDirection: "Light direction",
    lightHeight: "Light height",
    lightStrength: "Light strength",
    lightColour: "Light colour",
    shadowSoftness: "Shadow softness",
    // How much the room shows in shiny metal.
    reflections: "Reflections",
    // A weak light from everywhere that makes the dark sides brighter. A photographer's word.
    fillLight: "Fill light",
    // How strong the colours of the whole picture are.
    colours: "Colours",
    coloursInfo: "Vivid has more contrast.",
    tones: { punchy: "Vivid", natural: "Natural" },
  },

  // The factory hall round the machine.
  factory: {
    reset: "Reset factory",
    space: "Space around machine",
    // How to change the space without the slider: small round handles lie on the floor of the 3D view.
    spaceInfo: "Or drag the round handles on the floor.",
    floor: "Floor",
    // What the floor is made of. Epoxy is a smooth, shiny paint for factory floors.
    floors: { concrete: "Concrete", epoxy: "Epoxy" },
    floorColour: "Floor colour",
    // Why the floor's colour may be grey: concrete has its own.
    epoxyOnly: "For an epoxy floor.",
    // A crane that runs under the roof of the hall.
    crane: "Overhead crane",
    layout: "Layout",
    layoutInfo: "Equipment on each side of the machine.",
    // The four sides of the machine, on a small plan seen from above. "Back" is the side behind it.
    sides: { back: "Back", left: "Left", right: "Right", front: "Front" },
    // In the middle of the plan, on a drawn machine. Keep it as short as you can: there is room for about 9 letters.
    machine: "MACHINE",
    // Under the plan, beside an arrow: that side is the front of the machine.
    machineFront: "Machine front",
    // What can stand on a side, in a menu.
    zones: {
      // Tall shelves for pallets.
      racks: "Racks",
      benches: "Workbenches",
      // Doors where trucks load and unload.
      dock: "Dock doors",
      // A wide opening in the wall that people and trucks pass through.
      gate: "Gate",
      open: "Empty floor",
    },
    // The same on the small plan, where there is little room.
    zonesShort: { racks: "Racks", benches: "Benches", dock: "Dock", gate: "Gate", open: "Empty" },
    // Whole halls to start from, in a menu.
    presets: "Presets",
    halls: {
      warehouse: "Warehouse",
      // Where people put products together.
      assembly: "Assembly",
      // Where trucks load and unload.
      dock: "Dock",
      empty: "Empty hall",
    },
    // How many shelves a rack has, one over the other.
    levels: "Shelf levels",
    // How much stands on the shelves.
    fill: "Fill level",
    fills: { empty: "Empty", half: "Half", full: "Full" },
    // Why the two settings above may be grey.
    racksOnly: "Place racks on a side first.",
  },

  // What the parts of the machine are made of.
  materials: {
    title: "Materials",
    info: "Assigned by colour. Click a part to change it and its copies.",
    reset: "Reset materials",
    resetPart: "Reset this part",
    resetParts: "Reset these parts",
    // While Kinemate reads the materials from the 3D model, for screen readers.
    finding: "Finding the materials",
    // What a part is made of, or how its surface looks.
    finish: "Finish",
    finishes: {
      aluminium: "Aluminium",
      steel: "Steel",
      // Metal so smooth that it shines like a mirror.
      polished: "Polished",
      paint: "Paint",
      plastic: "Plastic",
      rubber: "Rubber",
      glass: "Glass",
      // Metal floor plate with small raised bars, so nobody slips.
      "checker-plate": "Checker plate",
      // A beam of light you can see, as from a sensor or a lamp.
      "light-beam": "Light beam",
    },
    // One material in the list, by its colour and its finish, such as "Dark blue steel". `colour` is one of `look.colours`.
    named: {
      aluminium: "{{colour}} aluminium",
      steel: "{{colour}} steel",
      polished: "{{colour}} polished",
      paint: "{{colour}} paint",
      plastic: "{{colour}} plastic",
      rubber: "{{colour}} rubber",
      glass: "{{colour}} glass",
      "checker-plate": "{{colour}} checker plate",
      "light-beam": "{{colour}} light beam",
    },
    // On a dot beside a material: someone chose another one than Kinemate guessed.
    changed: "Changed",
    // Where a material comes from. "Its colour" is the colour the part has in the STEP file.
    guessed: "Assigned by colour",
    byHand: "Set manually",
    clear: "Reset material",
    selected: "Selected part",
    selectedInfo: "Applies to this part and its copies. Press Esc to see all materials.",
    // The same two while several parts are selected.
    selectedParts: "Selected parts",
    selectedPartsInfo: "Applies to these parts and their copies. Press Esc to see all materials.",
    // Where the material of the selected part comes from. It stands after the finish: "Steel · Same as its colour".
    from: {
      colour: "Same as its colour",
      // The part has several colours.
      colours: "From its colours",
      chosen: "Set for this part",
      these: "Set for these parts",
      copies_one: "Set for {{count}} copy",
      copies_other: "Set for all {{count}} copies",
      // A sub-assembly is a group of parts that belong together.
      assembly: "Same as its sub-assembly",
      // `assembly` is the name of another sub-assembly.
      named: "Same as {{assembly}}",
    },
    // In place of the finish, for a part with several colours.
    several: "Uses the materials of its colours",
    // The same for several parts that are not made of the same.
    different: "Different materials",
    colour: "Colour",
  },

  // How finely the 3D view draws the machine.
  quality: {
    title: "Quality",
    reset: "Reset quality",
    levels: {
      // Short for automatic: Kinemate picks one.
      automatic: "Auto",
      standard: "Standard",
      high: "High",
      ultra: "Ultra",
    },
    // Names the line that says what the picture is drawn at now, for screen readers.
    drawnAt: "Drawn at",
    // The computer has no chip that draws 3D.
    noChip: "No GPU: no shadows or reflections.",
    // The quality.
    lowers: "Lowered automatically when the view is slow.",
    // `level` is one of the levels above.
    now: "Now: {{level}}.",
    nowLowers: "Now: {{level}}. Lowered automatically when the view is slow.",
    nowLowered: "Now: {{level}}. Lowered because the view was slow.",
    floorShadow: "Shadow on the floor",
    sharpness: "Sharpness",
    shadowDetail: "Shadow detail",
  },

  // The window that opens when you click a colour.
  picker: {
    title: "Colour",
    // Names the three tabs for screen readers: the ways to pick a colour.
    by: "Pick by",
    tabs: { grid: "Grid", spectrum: "Spectrum", sliders: "Sliders" },
    // Names the grid of ready colours, for screen readers.
    grid: "Colours",
    // Over the colours the machine's parts have.
    machine: "On this machine",
    machineLabel: "Colours on this machine",
    // The three parts a colour on a screen is mixed from.
    parts: { red: "Red", green: "Green", blue: "Blue" },
    // Names the box where you type a number, for screen readers. `part` is Red, Green or Blue.
    range: "{{part}} from 0 to 255",
    // Names the box where you type a colour as a code, such as #A9B0B8. `colour` is what the colour is for, such as "Light colour".
    hex: "{{colour}} as hex",
    fromScreen: "Pick a colour from the screen",
  },

  // Everyday names of colours. They stand at the start of a line: "Dark blue steel".
  colours: {
    black: "Black",
    white: "White",
    grey: "Grey",
    darkGrey: "Dark grey",
    lightGrey: "Light grey",
    plain: { red: "Red", orange: "Orange", yellow: "Yellow", green: "Green", teal: "Teal", blue: "Blue", purple: "Purple", pink: "Pink" },
    // A dark orange is a brown.
    dark: { red: "Dark red", orange: "Brown", yellow: "Dark yellow", green: "Dark green", teal: "Dark teal", blue: "Dark blue", purple: "Dark purple", pink: "Dark pink" },
    light: { red: "Light red", orange: "Light orange", yellow: "Light yellow", green: "Light green", teal: "Light teal", blue: "Light blue", purple: "Light purple", pink: "Light pink" },
  },
} as const;
