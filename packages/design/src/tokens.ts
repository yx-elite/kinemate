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
 * `bg` is the rail, `panel` the side panel, `shell` the main page. In dark mode the main page is
 * darkest and the rail lightest, so the work (and later the 3D model) stands out most.
 */
export type UiColors = {
  bg: string;
  panel: string;
  shell: string;
  surface: string;
  hover: string;
  line: string;
  lineStrong: string;
  ink: string;
  muted: string;
  primary: string;
  onPrimary: string;
  /** Status text and icons: dark enough to read as small text. */
  ok: string;
  busy: string;
  bad: string;
  /** Status dots: brighter, because a dot is too small to read as dark. */
  okDot: string;
  busyDot: string;
  badDot: string;
};

export const uiColors = {
  light: {
    bg: "#E7E8EB",
    panel: "#F6F7F8",
    shell: "#F6F7F8",
    surface: white,
    hover: "#EDEEF1",
    line: "#DEDFE3",
    lineStrong: "#8A8C93",
    ink: carbon,
    muted: "#5F626A",
    primary: carbon,
    onPrimary: paper,
    ok: "#218358",
    busy: "#AB6400",
    bad: "#CE2C31",
    okDot: "#30A46C",
    busyDot: "#F5A524",
    badDot: "#E5484D",
  },
  dark: {
    bg: "#232428",
    panel: "#18191C",
    shell: "#0C0D0F",
    surface: "#18191C",
    hover: "#2C2D32",
    line: "#323338",
    lineStrong: "#7C7E86",
    ink: paper,
    muted: "#ACAEB6",
    primary: lime,
    onPrimary: carbon,
    ok: lime,
    busy: "#F59E0B",
    bad: "#F87171",
    okDot: lime,
    busyDot: "#F5A524",
    badDot: "#E5484D",
  },
} as const satisfies Record<UiMode, UiColors>;

uiColors.light satisfies LimeFree<typeof uiColors.light>;

/**
 * The lights of the 3D stage, the same in both themes: neutral white, so a model's own colours
 * stay true, a cooler fill light from the other side, and a cool grey from below.
 */
export const stageLights = { key: white, fill: "#E4EBF5", sky: white, ground: "#9AA0A6" } as const;

/**
 * The lines of the floor grid under a 3D model: the page's ink, faint. `thin` and `thick` are how
 * strong the small squares and the ten-times larger ones show.
 */
export const stageGrid = {
  light: { line: carbon, thin: 0.16, thick: 0.34 },
  dark: { line: paper, thin: 0.14, thick: 0.3 },
} as const satisfies Record<UiMode, { line: string; thin: number; thick: number }>;

/**
 * The mark on the selected part of a 3D model: the page's ink on a light stage and lime on a dark
 * one, like the focus outline.
 */
export const stageMark = { light: carbon, dark: lime } as const satisfies Record<UiMode, string>;

/**
 * The small picture of each scene in the light settings: the colour of its walls and of its floor.
 * Cool greys, lightest for the brightest room.
 */
export const sceneTiles = {
  studio: { wall: "#F4F5F7", floor: "#D9DBE0" },
  workshop: { wall: "#C2C7CF", floor: "#7F858F" },
  warehouse: { wall: "#D3D7DE", floor: "#9499A3" },
  lab: { wall: white, floor: "#E6E9EE" },
  hall: { wall: "#8F96A3", floor: "#5F6570" },
  "photo-studio": { wall: "#3A3D44", floor: "#17181B" },
} as const;

/**
 * The ready-made backgrounds behind a 3D model, as CSS. The studios are a stage with one soft pool
 * of light, up and left of the middle. The others are soft gradients. Each is the same in both
 * themes, because a builder picks it for everyone. `tone` says whether it is light or dark, so the
 * floor grid and the selection mark still show on it.
 */
const pool = (lit: string, edge: string) => `radial-gradient(120% 130% at 42% 30%, ${lit}, ${edge})`;
const sweep = (from: string, to: string) => `linear-gradient(160deg, ${from}, ${to})`;
export const backdrops = {
  studio: { css: pool(white, "#E4E7EC"), tone: "light" },
  "studio-grey": { css: pool("#EEF0F3", "#BFC5CE"), tone: "light" },
  "studio-dark": { css: pool("#2B2E34", "#0B0C0E"), tone: "dark" },
  mist: { css: sweep("#F1F4F8", "#D3DAE5"), tone: "light" },
  dawn: { css: sweep("#FFEBDD", "#F4D9E8"), tone: "light" },
  mint: { css: sweep("#E6F6E8", "#CFEDEE"), tone: "light" },
  sky: { css: sweep("#E3F0FF", "#DCDDFB"), tone: "light" },
} as const satisfies Record<string, { css: string; tone: UiMode }>;

/** The pastel people palette: backgrounds for the default profile pictures. Lime is never one of them. */
export const avatarPastels = ["#FFD6D6", "#FFE2C4", "#FFF0B8", "#D6F5DF", "#CDEFF0", "#D4E6FF", "#E4DCFF", "#FFD9EE"] as const;

/**
 * The pastel families for workspace covers: three neighbouring colours each, a step stronger than
 * the avatar pastels so they still show once blended. A cover uses one family, so it never clashes.
 * Lime is never one of them.
 */
export const coverFamilies = {
  lilac: ["#C8B4FF", "#E2C6FF", "#F6C4EC"],
  sky: ["#9FD3FF", "#B9C8FF", "#A6EEE8"],
  mint: ["#A9EBC4", "#A6EEE8", "#D4F2A8"],
  peach: ["#FFC09A", "#FFE29A", "#FFB4C4"],
  rose: ["#FFB4C4", "#F6C4EC", "#D6C0FF"],
  butter: ["#FFDA7E", "#FFE9A6", "#FFC9A0"],
  coral: ["#FFAE9E", "#FFC7A8", "#FFBCD0"],
  sage: ["#A9D49C", "#B5E8C2", "#EBDFA6"],
  periwinkle: ["#B3BDFF", "#CDB9FF", "#ABD6FF"],
  aqua: ["#97E3DF", "#B4EEC8", "#A9D9FF"],
  blush: ["#FFC4CF", "#FFD3B8", "#F8E3D6"],
} as const;

/** The pale tint every cover also blends in, so it stays light and airy. */
export const coverMist = "#F6F4FF";

coverFamilies satisfies LimeFree<typeof coverFamilies>;

export const displayFont = { cssVar: "--font-display", family: "Unbounded", weight: 600, tracking: "-0.02em" } as const;
