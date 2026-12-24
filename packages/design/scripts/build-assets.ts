import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { appIconSvg } from "../src/app-icon.ts";
import { bannerSvg } from "../src/banner.ts";
import { backgroundTiles } from "../src/tiles.ts";
import { lockupSvg } from "../src/lockup.ts";
import { kebabCase, markNodes, toSvg, VIEWBOX } from "../src/geometry.ts";
import { displayFont, markColors, palette, uiColors, type UiColors } from "../src/tokens.ts";

const COMMAND = "pnpm --filter @kinemate/design assets";
const BRAND_COLORS = ["carbon", "lime", "stone", "paper"] as const;
const packageDir = path.join(import.meta.dirname, "..");

function uiVars(colors: UiColors, indent: string): string[] {
  return Object.entries(colors).map(([name, value]) => `${indent}--km-${kebabCase(name)}: ${value};`);
}

/**
 * A dark island on a light page: the cards and menus over a dark 3D stage (the `menu` recipe), and
 * a lone control there (`on-stage`), while the stage says its background is dark (`data-tone` on
 * <html>), and a card that says so itself (`dark-island`). They take the dark colours, so their words and lines show on the dark that glows through
 * them.
 */
const DARK_ISLAND = ':root[data-tone="dark"] :is(.menu, .on-stage),\n.dark-island';

// Dark applies when chosen, or when the system is dark and light was not chosen, and on a dark island.
function themeCss(): string {
  return [
    ":root {",
    ...BRAND_COLORS.map((name) => `  --km-${name}: ${palette[name]};`),
    `  --km-grid: ${markColors.dark.grid.color};`,
    ...uiVars(uiColors.light, "  "),
    "  color-scheme: light;",
    "}",
    "",
    `:root[data-theme="dark"],\n${DARK_ISLAND} {`,
    ...uiVars(uiColors.dark, "  "),
    "  color-scheme: dark;",
    "}",
    "",
    "@media (prefers-color-scheme: dark) {",
    "  :root:not([data-theme=\"light\"]) {",
    ...uiVars(uiColors.dark, "    "),
    "    color-scheme: dark;",
    "  }",
    "}",
    "",
    "@theme inline {",
    ...BRAND_COLORS.map((name) => `  --color-${name}: var(--km-${name});`),
    `  ${displayFont.cssVar}: var(${displayFont.cssVar});`,
    "}",
    "",
  ].join("\n");
}

const icon = toSvg(
  [
    { tag: "rect", attrs: { width: 100, height: 100, rx: 22, fill: markColors.dark.background } },
    { tag: "g", attrs: { transform: "translate(15 15) scale(0.7)" }, children: markNodes(markColors.dark) },
  ],
  { viewBox: VIEWBOX, title: "Kinemate" },
);

const outputs: Record<string, string> = {
  "theme.css": themeCss(),
  ...Object.fromEntries(
    Object.entries(markColors).map(([theme, colors]) => [
      `assets/mark-${theme}.svg`,
      toSvg(markNodes(colors), { viewBox: VIEWBOX, title: "Kinemate" }),
    ]),
  ),
  "assets/icon.svg": icon,
  "assets/app-icon-mac.svg": appIconSvg("mac"),
  "assets/app-icon-windows.svg": appIconSvg("windows"),
  "assets/banner-dark.svg": bannerSvg("dark"),
  "assets/banner-light.svg": bannerSvg("light"),
  "../../apps/web/src/app/icon.svg": icon,
  // The desktop app's start screen is drawn before the web app is there, so it has its own.
  "../../apps/desktop/start/theme.css": themeCss(),
  "../../apps/desktop/start/logo-dark.svg": lockupSvg("dark"),
  "../../apps/desktop/start/logo-light.svg": lockupSvg("light"),
  ...Object.fromEntries(Object.entries(backgroundTiles).map(([file, content]) => [`../../apps/web/public/tiles/${file}`, content])),
};

const stale = Object.entries(outputs).filter(([file, content]) => {
  const target = path.join(packageDir, file);
  return !existsSync(target) || readFileSync(target, "utf8").replaceAll("\r\n", "\n") !== content;
});

if (process.argv.includes("--check")) {
  if (stale.length > 0) {
    console.error(`Generated files differ from src:\n${stale.map(([file]) => `  ${file}`).join("\n")}\nRun \`${COMMAND}\`.`);
    process.exitCode = 1;
  } else {
    console.log(`All ${Object.keys(outputs).length} generated files match src.`);
  }
} else {
  for (const [file, content] of stale) {
    const target = path.join(packageDir, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content);
    console.log(`Wrote ${file}`);
  }
  if (stale.length === 0) console.log("Generated files already match src.");
}
