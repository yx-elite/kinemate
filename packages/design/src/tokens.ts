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

export const displayFont = { cssVar: "--font-display", family: "Unbounded", weight: 600, tracking: "-0.02em" } as const;
