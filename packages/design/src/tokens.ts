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
  ok: string;
  busy: string;
  bad: string;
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
    ok: "#4D7C0F",
    busy: "#B45309",
    bad: "#DC2626",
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
  },
} as const satisfies Record<UiMode, UiColors>;

uiColors.light satisfies LimeFree<typeof uiColors.light>;

export const displayFont = { cssVar: "--font-display", family: "Unbounded", weight: 600, tracking: "-0.02em" } as const;
