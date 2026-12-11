import { over, palette, stageGrid, uiColors, type UiMode } from "./tokens.ts";

/**
 * The square pictures on the background choices, drawn from the tokens. The web app shows them
 * from `public/tiles/`; `pnpm --filter @kinemate/design assets` writes them. Default and Custom
 * follow the theme, so they come in a light and a dark copy. A studio looks the same in both
 * themes, as its background does. Factory and Room are photos, not drawn here.
 */

const SIZE = 120;
const { carbon, paper, white } = palette;
const light = uiColors.light;
const dark = uiColors.dark;

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}">\n${body.trim()}\n</svg>\n`;

/**
 * The default stage: its own fill, and the floor grid seen from above at an angle, with the two axes
 * across it. The grid fades away toward the top.
 */
function defaultTile(mode: UiMode): string {
  // The stage fill, as `--fill-stage` in the web app's globals.css mixes it.
  const fill = mode === "light" ? light.hover : over(carbon, dark.surface, 0.45);
  const grid = stageGrid[mode];
  // A camera far back, looking down at the floor's middle from `pitch` degrees, with the grid turned
  // 45 degrees: the lines meet only a little, as a long lens sees them. `cell` is a square's size in
  // the middle of the picture.
  const [pitch, distance, step, cell, reach] = [32, 14, 0.5, 20, 8];
  const [down, along] = [Math.sin((pitch * Math.PI) / 180), Math.cos((pitch * Math.PI) / 180)];
  const focal = (cell * distance) / step;
  const project = (a: number, b: number) => {
    const [x, y] = [(a - b) * Math.SQRT1_2, (a + b) * Math.SQRT1_2];
    const depth = distance + y * along;
    return [SIZE / 2 + (focal * x) / depth, SIZE / 2 - (focal * y * down) / depth] as const;
  };
  const line = (a0: number, b0: number, a1: number, b1: number) => {
    const [x0, y0] = project(a0, b0);
    const [x1, y1] = project(a1, b1);
    return `M${x0.toFixed(1)} ${y0.toFixed(1)} L${x1.toFixed(1)} ${y1.toFixed(1)}`;
  };
  const thin: string[] = [];
  for (let at = -reach; at <= reach + 1e-9; at += step) thin.push(line(at, -reach, at, reach), line(-reach, at, reach, at));
  const axes = [line(0, -reach, 0, reach), line(-reach, 0, reach, 0)];
  return svg(`
<defs>
  <linearGradient id="fade${mode}" x1="0" y1="0" x2="0" y2="1"><stop offset="0.1" stop-color="${white}" stop-opacity="0"/><stop offset="0.45" stop-color="${white}"/></linearGradient>
  <mask id="far${mode}"><rect width="${SIZE}" height="${SIZE}" fill="url(#fade${mode})"/></mask>
</defs>
<rect width="${SIZE}" height="${SIZE}" fill="${fill}"/>
<g mask="url(#far${mode})" fill="none" stroke="${grid.line}">
  <path d="${thin.join(" ")}" stroke-opacity="${grid.thin * 0.7}" stroke-width="0.5"/>
  <path d="${axes.join(" ")}" stroke-opacity="${grid.thick * 0.8}" stroke-width="0.8"/>
</g>
`);
}

type Studio = { tone: UiMode; soft: boolean };

/** A studio: a wall that fades to the top, its floor, and a round podium with its shadow. A hard studio shows where the wall bends into the floor. */
function studioTile({ tone, soft }: Studio): string {
  const isLight = tone === "light";
  const wallTop = isLight ? white : dark.hover;
  const wallLow = isLight ? light.hover : dark.panel;
  const floor = isLight ? light.bg : dark.shell;
  const bend = isLight ? light.line : dark.line;
  const top = isLight ? [white, light.panel] : [dark.line, dark.bg];
  const side = isLight ? [light.line, light.lineStrong] : [dark.panel, dark.shell];
  const shadow = isLight ? light.lineStrong : carbon;
  const rim = isLight ? white : paper;
  const id = `${tone}${soft ? "s" : "h"}`;
  // Where the wall meets the floor: a soft studio melts it away, a hard one shows the bend.
  const meet = soft
    ? `<rect width="${SIZE}" height="${SIZE}" fill="url(#fade${id})"/>`
    : `<rect width="${SIZE}" height="${SIZE}" fill="url(#hard${id})"/>
<path d="M0 64 Q60 54 120 64" stroke="${bend}" stroke-width="1.2" fill="none" opacity="0.9"/>`;
  const wings = soft || !isLight ? "" : `<rect width="16" height="${SIZE}" fill="url(#wingL${id})"/><rect x="104" width="16" height="${SIZE}" fill="url(#wingR${id})"/>`;
  const spot = isLight ? "" : `<path d="M48 -4 H72 L104 84 H16 Z" fill="url(#spot${id})" filter="url(#blur${id})"/>`;
  return svg(`
<defs>
  <linearGradient id="fade${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${wallTop}"/><stop offset="0.55" stop-color="${wallLow}"/><stop offset="1" stop-color="${floor}"/></linearGradient>
  <linearGradient id="hard${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${wallTop}"/><stop offset="0.5" stop-color="${wallLow}"/><stop offset="0.5" stop-color="${floor}"/><stop offset="1" stop-color="${wallLow}"/></linearGradient>
  <linearGradient id="wingL${id}" x1="0" x2="1"><stop offset="0" stop-color="${bend}"/><stop offset="1" stop-color="${bend}" stop-opacity="0"/></linearGradient>
  <linearGradient id="wingR${id}" x1="1" x2="0"><stop offset="0" stop-color="${bend}"/><stop offset="1" stop-color="${bend}" stop-opacity="0"/></linearGradient>
  <linearGradient id="spot${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${paper}" stop-opacity="0.16"/><stop offset="1" stop-color="${paper}" stop-opacity="0"/></linearGradient>
  <linearGradient id="top${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top[1]}"/><stop offset="1" stop-color="${top[0]}"/></linearGradient>
  <linearGradient id="side${id}" x1="0" x2="1"><stop offset="0" stop-color="${side[1]}"/><stop offset="0.5" stop-color="${side[0]}"/><stop offset="1" stop-color="${side[1]}"/></linearGradient>
  <filter id="blur${id}" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>
</defs>
${meet}
${wings}
${spot}
<ellipse cx="60" cy="93" rx="47" ry="9" fill="${shadow}" opacity="${isLight ? 0.35 : 0.6}" filter="url(#blur${id})"/>
<path d="M18 84 v6 a42 9 0 0 0 84 0 v-6 a42 9 0 0 1 -84 0 Z" fill="url(#side${id})"/>
<ellipse cx="60" cy="84" rx="42" ry="9" fill="url(#top${id})"/>
<path d="M18 84 a42 9 0 0 0 84 0" stroke="${rim}" stroke-opacity="${isLight ? 0.9 : 0.22}" stroke-width="0.8" fill="none"/>
`);
}

/** A choice of your own colour: a colour wheel with a plus on it. The one picture with every hue, because it picks any colour. */
function customTile(mode: UiMode): string {
  const ui = uiColors[mode];
  const [cx, cy, radius] = [57, 55, 36];
  const wedges: string[] = [];
  const step = 5;
  for (let hue = 0; hue < 360; hue += step) {
    const at = (angle: number) => {
      const turn = ((angle - 90) * Math.PI) / 180;
      return `${(cx + radius * Math.cos(turn)).toFixed(2)} ${(cy + radius * Math.sin(turn)).toFixed(2)}`;
    };
    const colour = `hsl(${hue} 85% 62%)`;
    wedges.push(`<path d="M${cx} ${cy} L${at(hue)} A${radius} ${radius} 0 0 1 ${at(hue + step)} Z" fill="${colour}" stroke="${colour}" stroke-width="0.6"/>`);
  }
  return svg(`
<defs><radialGradient id="white${mode}"><stop offset="0" stop-color="${white}"/><stop offset="1" stop-color="${white}" stop-opacity="0"/></radialGradient></defs>
<rect width="${SIZE}" height="${SIZE}" fill="${ui.surface}"/>
${wedges.join("\n")}
<circle cx="${cx}" cy="${cy}" r="${radius}" fill="url(#white${mode})"/>
<circle cx="83" cy="81" r="12" fill="${ui.surface}" stroke="${ui.line}" stroke-width="1.5"/>
<path d="M83 75.5 V86.5 M77.5 81 H88.5" stroke="${ui.muted}" stroke-width="1.6" stroke-linecap="round"/>
`);
}

/** Every drawn tile, by the file name it is served under. */
export const backgroundTiles: Record<string, string> = {
  "default-light.svg": defaultTile("light"),
  "default-dark.svg": defaultTile("dark"),
  "studio.svg": studioTile({ tone: "light", soft: false }),
  "studio-soft.svg": studioTile({ tone: "light", soft: true }),
  "studio-dark.svg": studioTile({ tone: "dark", soft: false }),
  "studio-dark-soft.svg": studioTile({ tone: "dark", soft: true }),
  "custom-light.svg": customTile("light"),
  "custom-dark.svg": customTile("dark"),
};
