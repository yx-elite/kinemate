export const palette = {
  carbon: "#0B0B0C",
  lime: "#C6F432",
  stone: "#E7E7E4",
  paper: "#F5F5F4",
  white: "#FFFFFF",
} as const;

export type MarkTheme = "dark" | "light" | "lime";

export type MarkColors = {
  curve: string;
  accent: string;
  hole: string;
  grid: { color: string; opacity: number };
  text: string;
  background: string;
};

const { carbon, lime, paper, white } = palette;

export const markColors = {
  dark: { curve: paper, accent: lime, hole: carbon, grid: { color: "#34312F", opacity: 1 }, text: paper, background: carbon },
  light: { curve: carbon, accent: carbon, hole: white, grid: { color: "#E7E5E4", opacity: 1 }, text: carbon, background: white },
  lime: { curve: carbon, accent: carbon, hole: lime, grid: { color: carbon, opacity: 0.13 }, text: carbon, background: lime },
} as const satisfies Record<MarkTheme, MarkColors>;

type LimeFree<T> = T extends typeof lime ? never : { [K in keyof T]: LimeFree<T[K]> };
markColors.light satisfies LimeFree<typeof markColors.light>;

export const captionColor = "#A8A29E";

export type UiMode = "light" | "dark";

/**
 * Colours for the app's surfaces and text. Cool greys only, and lime is the one bright colour.
 * `bg` is the sidebar and the frame round the page, `panel` a flat ground on a page, `shell` the main page. In dark mode
 * the main page is darkest and the sidebar lightest, so the work (and later the 3D model) stands out most.
 */
export type UiColors = {
  bg: string;
  panel: string;
  shell: string;
  surface: string;
  hover: string;
  line: string;
  lineStrong: string;
  /** The lines between rows inside a card: as faint on the card's sheet in dark mode as `line` is on white. */
  divider: string;
  ink: string;
  muted: string;
  /** The main button and what is switched on or chosen: black on light, white on dark. */
  primary: string;
  onPrimary: string;
  /** What is live: the playhead, the step that runs now, work in progress. Lime, but carbon on light, where lime can't be seen. */
  live: string;
  onLive: string;
  /**
   * The rows of the motion timeline, so a glance tells one row's steps from its neighbour's: six hues, taken in turn by
   * the rows that move, and a cool grey for what is only carried along. They say "which row", never good or bad.
   */
  rowViolet: string;
  rowTeal: string;
  rowCoral: string;
  rowBlue: string;
  rowPink: string;
  rowCyan: string;
  rowGrey: string;
  /** Status text and icons: dark enough to read as small text. */
  ok: string;
  busy: string;
  bad: string;
  /** Status dots: brighter, because a dot is too small to read as dark. */
  okDot: string;
  busyDot: string;
  badDot: string;
  /** The ground of the welcome page's film, near its light and far from it. The film is painted on it, so it can't change alone. */
  filmLit: string;
  filmFar: string;
};

export const uiColors = {
  light: {
    bg: "#E6E8EC",
    panel: "#F6F7F9",
    shell: "#F6F7F9",
    surface: white,
    hover: "#E3E6EB",
    line: "#DFE2E7",
    lineStrong: "#B5BCC7",
    divider: "#DFE2E7",
    ink: carbon,
    muted: "#5C626D",
    primary: carbon,
    onPrimary: paper,
    live: carbon,
    onLive: paper,
    rowViolet: "#7C54E6",
    rowTeal: "#0D9C88",
    rowCoral: "#DE5F36",
    rowBlue: "#1F7FDB",
    rowPink: "#D6438B",
    rowCyan: "#0F94B5",
    rowGrey: "#6C7583",
    ok: "#218358",
    busy: "#AB6400",
    bad: "#CE2C31",
    okDot: "#30A46C",
    busyDot: "#F5A524",
    badDot: "#E5484D",
    filmLit: "#FAFAFB",
    filmFar: "#DEE1E7",
  },
  dark: {
    bg: "#222428",
    panel: "#181A1E",
    shell: "#0B0D11",
    surface: "#181A1E",
    hover: "#292D35",
    line: "#262930",
    lineStrong: "#464D59",
    divider: "#363A42",
    ink: paper,
    muted: "#A9B0BC",
    primary: paper,
    onPrimary: carbon,
    live: lime,
    onLive: carbon,
    rowViolet: "#9B7BF7",
    rowTeal: "#17B6A0",
    rowCoral: "#F2805B",
    rowBlue: "#3D9DF5",
    rowPink: "#EC6CA9",
    rowCyan: "#2FBBDD",
    rowGrey: "#98A1AF",
    ok: "#3DD68C",
    busy: "#F59E0B",
    bad: "#F87171",
    okDot: "#30A46C",
    busyDot: "#F5A524",
    badDot: "#E5484D",
    filmLit: "#34363C",
    filmFar: "#131417",
  },
} as const satisfies Record<UiMode, UiColors>;

uiColors.light satisfies LimeFree<typeof uiColors.light>;

/**
 * The lights of the 3D stage, the same in both themes: neutral white, so a model's own colours
 * stay true, a cooler fill light from the other side, and a cool grey from below.
 */
export const stageLights = { key: white, fill: "#E4EBF5", sky: white, ground: "#9AA0A6" } as const;

/**
 * The outline style of a 3D model, a drawing of thin lines: the `line` itself, the faces between the lines and the
 * `ground` behind them. Faces are almost in the colour of the ground, so near things still stand out a little.
 */
export const stageOutline = {
  light: { line: "#1B2026", face: "#FFFFFF", ground: "#F1F3F5" },
  dark: { line: "#CFD8E3", face: "#11161B", ground: "#080B10" },
} as const satisfies Record<UiMode, { line: string; face: string; ground: string }>;

/** The factory at dusk, for the realistic style: the dark air at its far end, and the light of the lamps under its roof. */
export const stageDusk = { air: "#121518", lamp: "#FFFAF1" } as const;

/**
 * The colours a part is drawn in once its CAD colour, or someone's choice, says what it is made
 * of: two shades of bare aluminium, darker steel, polished metal, rubber, black plastic and white
 * plastic. Cool greys, as the stage's own. Then the two that are not solid: the faint tint of clear
 * glass, and the light of a beam, red as most sensor and laser light. Someone can give either another colour.
 */
export const stageMaterials = {
  aluminium: "#9AA0A6",
  aluminiumLight: "#B9BEC3",
  steel: "#7D838A",
  polished: "#D5D9DD",
  rubber: "#232527",
  black: "#1D1F21",
  white: "#E4E6E7",
  glass: "#DDE6E8",
  beam: "#FF3B30",
} as const;

/** Brass, of bushings and nuts on the Make page. */
export const brass = "#BFA05A";

/**
 * The lines of the floor grid under a 3D model: the page's ink, faint. `thin` and `thick` are how
 * strong the small squares and the ten-times larger ones show.
 */
export const stageGrid = {
  light: { line: carbon, thin: 0.16, thick: 0.34 },
  dark: { line: paper, thin: 0.14, thick: 0.3 },
} as const satisfies Record<UiMode, { line: string; thin: number; thick: number }>;

/**
 * The mark on the selected part of a 3D model, the same on every stage: it turns lime and glows. Lime
 * means the current item. `unfit` is the cool grey of the face marker over a face that can't be picked.
 * `glass` is the cool grey of a part drawn see-through, so you see what is behind it: never lime,
 * which stays the mark of the selected part. A mid grey, so its outline shows on a light stage and
 * on a dark one.
 */
export const stageMark = { lime, unfit: "#4B515B", glass: "#A9AFBA" } as const;

/**
 * Two revisions of a machine in one 3D view: what is the same is plain clay, and what changed wears its
 * status colour. `clay` is by theme, so the machine stands out from the stage but stays quiet.
 */
export const stageCompare = { clay: { light: "#B9C0CB", dark: "#5C636F" }, moved: "#D07A00", reshaped: "#D07A00", added: "#1A9457", removed: "#DB2028" } as const;

/**
 * The arrows that show which way things move on a Motion stage: chevrons riding along each belt, and
 * an arrow along a slide or turn while it moves. Blue, see-through and glowing, as in the product
 * prototype: the one place on the stage besides the view cube's Z axis where blue is used, so the
 * arrows never pass for the selection's lime. `core` is how much the arrow itself shows, `halo` its glow.
 */
export const stageArrow = { blue: "#3B82F6", core: 0.7, halo: 0.22 } as const;

/**
 * A cut through the machine: the faces it cuts through are filled in `cap`, a dark cool grey, flat
 * and unlit, darker than any metal, so a part reads as sliced, not hollow, and the cut stands out. The handle you drag the cut by is the page's ink on a
 * light stage and paper on a dark one, as a pin.
 */
export const stageCut = { cap: "#454B53", handle: { light: carbon, dark: paper } } as const;

/**
 * A numbered pin on a part in a 3D view, for a part the chat points at: the page's ink on a light
 * stage and paper on a dark one, like the main button. `lit` is the pin of the number under the
 * pointer in the chat: lime means the current item.
 */
export const stagePin = {
  light: { disc: carbon, number: paper },
  dark: { disc: paper, number: carbon },
  lit: { disc: lime, number: carbon },
} as const;

/** `top` laid over `base` at `amount`, as CSS `color-mix` does. Both are `#RRGGBB`. */
export function over(base: string, top: string, amount: number): string {
  const channel = (hex: string, at: number) => Number.parseInt(hex.slice(1 + at * 2, 3 + at * 2), 16);
  const mixed = [0, 1, 2].map((at) => Math.round(channel(base, at) * (1 - amount) + channel(top, at) * amount));
  return `#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/**
 * The view cube in the corner of the 3D stage: its faces, its outline, the names on it, the compass
 * ring it stands on, and the piece under the pointer. Its axes are X red, Y green and Z blue, as in
 * every CAD program, so an engineer reads them at a glance: the axes are the one place blue is used.
 * The piece under the pointer is see-through lime, the live colour, with a solid lime edge. A light
 * seam runs between the face, bevel and corner tiles.
 */
export const viewCube = {
  axes: { x: "#DB4F47", y: "#3DAA6E", z: "#4A7FE2" },
  light: { face: "#F7F8FA", outline: "#B3B9C2", text: "#3A3F47", ring: "#F1F3F6", ringMark: "#8C929B", bevel: "#E6E9EE", seam: "#FFFFFF", pick: lime },
  // The same steps as the light cube, from the dark page's own colours: the bevel and the ring a
  // step darker than the face, the outline and the marks the strong line, and the seam the dark
  // theme's strong edge, paper at 16% (`--edge-strong` in the web app's globals.css).
  dark: {
    face: uiColors.dark.hover,
    outline: uiColors.dark.lineStrong,
    text: uiColors.dark.ink,
    ring: uiColors.dark.bg,
    ringMark: uiColors.dark.lineStrong,
    bevel: uiColors.dark.bg,
    seam: over(uiColors.dark.hover, paper, 0.16),
    pick: lime,
  },
} as const;

const wall = (lit: string, edge: string) => `radial-gradient(120% 90% at 40% 30%, ${lit}, ${edge})`;
/** The floor under a light studio is darker than it looks: the sun lights it almost white. */
const studioFloor = { light: "#A4AAB2", dark: "#C9CDD1" };
/** The paper of a ray traced machine on the page's own stage. */
export const stagePaper: Record<UiMode, string> = { light: "#E3E6EB", dark: "#15171B" };

/**
 * The ready-made backgrounds behind a 3D model. `css` is the wall, drawn behind the see-through 3D
 * view. The studios add a round floor under the machine, lit like it: seen at an angle its far edge
 * is a rounded line, and above it the wall fades slowly to the top. "studio-soft" and
 * "studio-dark-soft" melt the floor's edge away. Each looks the same in both themes,
 * because a builder picks it for everyone; `tone` says whether it is light or dark, so the floor
 * grid and the view cube still show on it.
 */
export const backdrops = {
  studio: { css: wall(white, "#ECEDEF"), paper: "#E9EBEE", tone: "light", floor: { colour: studioFloor.light, opacity: 0.75, soft: false } },
  "studio-soft": { css: wall(white, "#E4E6EA"), paper: "#DADDE2", tone: "light", floor: { colour: studioFloor.light, opacity: 0.9, soft: true } },
  "studio-dark": { css: wall("#26282C", "#0A0B0D"), paper: "#121316", tone: "dark", floor: { colour: studioFloor.dark, opacity: 0.45, soft: false } },
  "studio-dark-soft": { css: wall("#26282C", "#0A0B0D"), paper: "#1C1E22", tone: "dark", floor: { colour: studioFloor.dark, opacity: 0.45, soft: true } },
} as const satisfies Record<string, { css: string; /** The paper under and behind a ray traced machine. */ paper: string; tone: UiMode; floor?: { colour: string; opacity: number; soft: boolean } }>;

/**
 * The factory the 3D view can build around the machine, like a real hall: a grey concrete floor
 * with yellow lanes, steel columns and roof trusses, pale wall cladding with a darker foot, light
 * strips in the roof, and pallet racks with blue uprights, orange beams and boxes, with the
 * pallets, vehicles, safety items, doors and lamps of a real one. `haze` is the air far away, which
 * the far end of the hall fades into.
 */
export const stageFactory = {
  floor: "#A3A7AB",
  lane: "#E9B320",
  steel: "#7F8890",
  wall: "#D3D7DB",
  wallFoot: "#8E959C",
  roof: "#C4C9CE",
  skylight: "#F3F6F9",
  upright: "#2D5CA6",
  beam: "#E0692A",
  /** Cartons: kraft brown in a few shades, and a white one now and then. */
  boxes: ["#C49A68", "#B78D5C", "#D2AE7E", "#A97F52", "#C49A68", "#E6DFD2"],
  haze: "#CDD1D6",
  /** The soft patch on the floor under what stands in the hall, where less light reaches. */
  shade: "#15171B",
  /** Wooden pallets: new and pale, the usual, used and darker, and old and weathered grey. */
  woods: ["#CDAA7A", "#BA9263", "#A27F57", "#948C82"],
  /** Stretch film around a load: a pale, shiny cover. */
  film: "#E9EEF2",
  /** Rack base plates, guard rails' posts and other bare steel. */
  zinc: "#B4BAC0",
  /** Safety yellow, and the black of its stripes. */
  safety: "#F0B323",
  safetyBlack: "#1E1F21",
  /** Roller doors, their frame, and the dock's rubber bumpers. */
  shutter: "#9AA2AA",
  bumper: "#26282B",
  /** High-bay lamps: their dark housing and the light they give. */
  lampHousing: "#3A3F45",
  lampLight: "#FFF8EA",
  /** Dark steel: brackets, door frames' fittings, tools and the crane's hoist. */
  darkSteel: "#2E3237",
  /** Fire extinguishers on the columns. */
  extinguisher: "#C42B22",
  /** The green walkways on an epoxy floor, the tool cabinets, and the crane. */
  walkway: "#3E9A5C",
  cabinet: "#A11C19",
  crane: "#F2B517",
  /** The crane's machinery: the grey-blue paint of its motors, gearboxes and hoist, and the light grey of its control boxes. */
  craneMotor: "#5D666F",
  craneBox: "#B9BEC2",
  /** The crane's runway: the dark hot-rolled steel of its I-beams, rails and brackets. */
  runway: "#4D5155",
  /** Bright machined steel: the crane's wheels, sheaves and festoon rail; its forged hook, darker; and its wire rope. */
  machined: "#A4AAAF",
  forged: "#5A5F65",
  rope: "#8A9096",
  /** The yellow plastic of the crane's pendant control. */
  pendant: "#F5C21A",
  /** The tool cabinet's dark bar handles, and its castors' black rubber wheels. */
  cabinetHandle: "#2B2D31",
  castor: "#1C1D20",
  /** Workbenches: the blue-grey paint of the steel base, the light grey worktop, drawers and shelf, and the pegboard. */
  benchFrame: "#5E7591",
  benchTop: "#DCDFE2",
  benchSheet: "#D4D7DB",
  pegboard: "#E2E4E7",
  /** The grey anti-static mat on a worktop, and the aluminium profiles of the frame over it. */
  benchMat: "#7C8186",
  aluminium: "#C8CDD2",
  /** Small plastic parts bins on a workbench: blue, red and yellow. */
  bins: ["#173FA0", "#B41F1F", "#E8B00C"],
  /** Plain white, for pictures that carry their own colours: safety stripes and signs. */
  white: "#FFFFFF",
  /** The round handles you drag on the floor to move the racks: dark, with a light arrow. */
  handle: "#1B1D20",
  handleArrow: "#F5F5F4",
} as const;

/** The pastel people palette: backgrounds for the default profile pictures. Lime is never one of them. */
export const avatarPastels = ["#FFD6D6", "#FFE2C4", "#FFF0B8", "#D6F5DF", "#CDEFF0", "#D4E6FF", "#E4DCFF", "#FFD9EE"] as const;

/**
 * The AI providers' own brand colours, for their logos only (`provider-mark.tsx` in the web app): the
 * one place other makers' colours show in Kinemate. Lime stays the only bright colour of Kinemate's
 * own screens. Codex (OpenAI) and OpenCode have no colour logo, so theirs take the text colour. The
 * values come from Lobe Icons (`@lobehub/icons-static-svg` 1.107.0, MIT).
 */
export const providerColours = {
  /** Claude Code's spark. */
  claude: "#D97757",
  /** Gemini CLI's star: blue, with green, red and yellow fading in from three sides. */
  gemini: { blue: "#3186FF", green: "#08B962", red: "#F94543", yellow: "#FABC12" },
  /** Antigravity's arch: soft blurred patches of Google's colours inside its outline. */
  antigravity: { yellow: "#FFE432", red: "#FC413D", green: "#00B95C", blue: "#3186FF", amber: "#FBBC04", sky: "#749BFF", lemon: "#FFEE48" },
} as const;

export const displayFont = { cssVar: "--font-display", family: "Unbounded", weight: 600, tracking: "-0.02em" } as const;
