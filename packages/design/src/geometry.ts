import type { MarkColors } from "./tokens.ts";

export type SvgNode = {
  tag:
    | "path"
    | "line"
    | "circle"
    | "rect"
    | "g"
    | "defs"
    | "mask"
    | "radialGradient"
    | "linearGradient"
    | "stop"
    | "filter"
    | "feGaussianBlur"
    | "feOffset"
    | "feComponentTransfer"
    | "feFuncA"
    | "feMerge"
    | "feMergeNode";
  attrs: Record<string, string | number>;
  children?: SvgNode[];
};

const DRAW_ORDER = ["handles", "curve", "startKey", "endKey"] as const;
export type MarkPart = (typeof DRAW_ORDER)[number];

export const MARK_UNITS = 100;
export const VIEWBOX = `0 0 ${MARK_UNITS} ${MARK_UNITS}`;
export const CURVE_D = "M16 82 C52 82 48 18 84 18";

export const GRID_STOPS = [16, 33, 50, 67, 84];

/** Lockup sizes as a share of the mark's size: the gap before the word, and the word's font size. */
export const LOCKUP = { gap: 16 / 60, fontSize: 38 / 60 } as const;
const MIN_GRID_STROKE = 1;

export function markParts(c: MarkColors): Record<MarkPart, SvgNode[]> {
  const handle = { stroke: c.accent, strokeWidth: 3, strokeLinecap: "round" };
  return {
    handles: [
      { tag: "line", attrs: { x1: 16, y1: 82, x2: 46, y2: 82, ...handle } },
      { tag: "line", attrs: { x1: 84, y1: 18, x2: 54, y2: 18, ...handle } },
      { tag: "circle", attrs: { cx: 46, cy: 82, r: 5.5, fill: c.accent } },
      { tag: "circle", attrs: { cx: 54, cy: 18, r: 5.5, fill: c.accent } },
    ],
    curve: [
      { tag: "path", attrs: { d: CURVE_D, fill: "none", stroke: c.curve, strokeWidth: 11, strokeLinecap: "round" } },
    ],
    startKey: [
      { tag: "path", attrs: { d: "M16 71 L27 82 L16 93 L5 82 Z", fill: c.curve } },
      { tag: "path", attrs: { d: "M16 78 L20 82 L16 86 L12 82 Z", fill: c.hole } },
    ],
    endKey: [
      { tag: "path", attrs: { d: "M84 7 L95 18 L84 29 L73 18 Z", fill: c.accent } },
      { tag: "path", attrs: { d: "M84 14 L88 18 L84 22 L80 18 Z", fill: c.hole } },
    ],
  };
}

export function markNodes(c: MarkColors): SvgNode[] {
  const parts = markParts(c);
  return DRAW_ORDER.flatMap((part) => parts[part]);
}

export function gridLines(c: MarkColors, strokeWidth: number): Array<[vertical: SvgNode, horizontal: SvgNode]> {
  if (strokeWidth < MIN_GRID_STROKE) {
    throw new RangeError(`Grid stroke width ${strokeWidth} is below ${MIN_GRID_STROKE}. Thinner lines vanish at small sizes.`);
  }
  const stroke = { stroke: c.grid.color, strokeOpacity: c.grid.opacity, strokeWidth };
  return GRID_STOPS.map((v) => [
    { tag: "line", attrs: { x1: v, y1: 90, x2: v, y2: 10, ...stroke } },
    { tag: "line", attrs: { x1: 10, y1: v, x2: 90, y2: v, ...stroke } },
  ]);
}

const CASE_SENSITIVE_ATTRS = new Set(["pathLength", "viewBox", "stdDeviation", "gradientUnits"]);

export function kebabCase(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function attrName(name: string): string {
  return CASE_SENSITIVE_ATTRS.has(name) ? name : kebabCase(name);
}

function element(node: SvgNode, depth: number): string {
  const indent = "  ".repeat(depth);
  const attrs = Object.entries(node.attrs)
    .map(([name, value]) => ` ${attrName(name)}="${value}"`)
    .join("");
  if (!node.children?.length) return `${indent}<${node.tag}${attrs}/>`;
  return [
    `${indent}<${node.tag}${attrs}>`,
    ...node.children.map((child) => element(child, depth + 1)),
    `${indent}</${node.tag}>`,
  ].join("\n");
}

export function toSvg(nodes: SvgNode[], opts: { viewBox: string; title?: string; style?: string }): string {
  const named = opts.title !== undefined;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${opts.viewBox}"${named ? ' role="img"' : ""}>`,
    ...(named ? [`  <title>${opts.title}</title>`] : []),
    ...(opts.style ? [`  <style>${opts.style.replaceAll("\n", "\n    ").trimEnd()}\n  </style>`] : []),
    ...nodes.map((node) => element(node, 1)),
    "</svg>",
    "",
  ].join("\n");
}
