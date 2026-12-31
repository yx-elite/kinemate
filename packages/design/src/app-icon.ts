import { markColors, palette } from "./tokens.ts";
import { MARK_UNITS, markNodes, type SvgNode, toSvg } from "./geometry.ts";

export type IconSystem = "mac" | "windows";

/** The app icon's canvas, in pixels: the size macOS and Windows build every other size from. */
export const ICON_CANVAS = 1024;

/**
 * Each system's icon. macOS draws its icons on a grid: an 824 px tile in the middle of the canvas,
 * with room round it for a soft shadow. Windows has no grid, but most of its icons keep a small margin:
 * a tile that fills the square looks bigger than its neighbours, so ours takes 90% of it. Its small
 * sizes (16 to 32 px) need a bigger mark than on macOS to stay readable.
 */
const SYSTEMS: Record<IconSystem, { tile: number; mark: number }> = {
  mac: { tile: 824, mark: 0.74 },
  windows: { tile: 920, mark: 0.8 },
};

/** How square the macOS tile's corners are: a superellipse, close to Apple's continuous corner. */
const ROUNDNESS = 5;
/** The Windows tile's corner, as a share of its side. */
const WINDOWS_CORNER = 200 / 1024;

/** The mark in its light colours (carbon, never lime on white) on a white tile. */
const MARK = markColors.light;
/** A hairline ring round the tile, as the app's light-mode cards have, so it holds its shape on a white desktop. Windows draws it stronger, so it still shows at 32 px. */
const RING = { mac: { width: 6, opacity: 0.14 }, windows: { width: 8, opacity: 0.2 } } as const;

/** The app icon: the mark on a white tile with a hairline ring, as an SVG file. */
export function appIconSvg(system: IconSystem): string {
  const { tile, mark } = SYSTEMS[system];
  const markSize = tile * mark;
  const at = (ICON_CANVAS - markSize) / 2;
  const margin = (ICON_CANVAS - tile) / 2;
  const mac = system === "mac";
  const ring = RING[system];
  const shape = (grow: number, attrs: SvgNode["attrs"]): SvgNode =>
    mac
      ? { tag: "path", attrs: { d: superellipse(ICON_CANVAS / 2, tile / 2 - grow), ...attrs } }
      : { tag: "rect", attrs: { x: margin + grow, y: margin + grow, width: tile - 2 * grow, height: tile - 2 * grow, rx: tile * WINDOWS_CORNER - grow, ...attrs } };
  return toSvg(
    [
      ...(mac ? [{ tag: "defs", attrs: {}, children: [shadowFilter()] } satisfies SvgNode] : []),
      shape(0, { fill: MARK.background, ...(mac && { filter: "url(#shadow)" }) }),
      shape(ring.width / 2, { fill: "none", stroke: palette.carbon, strokeOpacity: ring.opacity, strokeWidth: ring.width }),
      { tag: "g", attrs: { transform: `translate(${round(at)} ${round(at)}) scale(${round(markSize / MARK_UNITS)})` }, children: markNodes(MARK) },
    ],
    { viewBox: `0 0 ${ICON_CANVAS} ${ICON_CANVAS}`, title: "Kinemate" },
  );
}

/** Below the macOS tile, inside the canvas's margin: a long soft shadow and a short contact one. */
function shadowFilter(): SvgNode {
  const layer = (blur: number, drop: number, name: string): SvgNode[] => [
    { tag: "feGaussianBlur", attrs: { in: "SourceAlpha", stdDeviation: blur, result: `${name}-blur` } },
    { tag: "feOffset", attrs: { in: `${name}-blur`, dy: drop, result: `${name}-moved` } },
    { tag: "feComponentTransfer", attrs: { in: `${name}-moved`, result: name }, children: [{ tag: "feFuncA", attrs: { type: "linear", slope: 0.22 } }] },
  ];
  return {
    tag: "filter",
    attrs: { id: "shadow", x: "-20%", y: "-20%", width: "140%", height: "140%" },
    children: [
      ...layer(12, 12, "soft"),
      ...layer(2.5, 3, "contact"),
      { tag: "feMerge", attrs: {}, children: ["soft", "contact", "SourceGraphic"].map((from) => ({ tag: "feMergeNode", attrs: { in: from } }) satisfies SvgNode) },
    ],
  };
}

/** A superellipse round `centre` with this half side, as a path of 360 points. */
function superellipse(centre: number, half: number): string {
  const points = Array.from({ length: 360 }, (_, step) => {
    const angle = (step / 360) * 2 * Math.PI;
    const along = (value: number) => Math.sign(value) * Math.abs(value) ** (2 / ROUNDNESS);
    return `${round(centre + half * along(Math.cos(angle)))} ${round(centre + half * along(Math.sin(angle)))}`;
  });
  return `M${points.join(" L")} Z`;
}

const round = (value: number) => Math.round(value * 100) / 100;
