import { h } from "../dom.ts";
import { clamp } from "../math.ts";

/** A pane: its size and corner, how wide its edge is and how far that bends, and how soft what lies behind is, in pixels. */
export type Pane = { wide: number; high: number; corner: number; rim: number; bend: number; soft: number; melt: number };

/** A solid point of a picture. */
const point = (red: number, green: number, blue: number) => ((255 << 24) | (blue << 16) | (green << 8) | red) >>> 0;
/** One that looks straight through: red and green in the middle, and no edge. */
const STRAIGHT = point(128, 128, 0);
/** The edge is whole from a little inside the pane on, so it goes over into the middle softly. */
const WHOLE = 2.2;

/** A small picture of the edge, as an address. Red and green say how far each point looks aside, and blue how much of the edge it is. */
async function edgeOf({ wide, high, corner, rim }: Pane) {
  const canvas = h("canvas", { width: wide, height: high }),
    paper = canvas.getContext("2d", { willReadFrequently: true })!,
    map = paper.createImageData(wide, high),
    points = new Uint32Array(map.data.buffer),
    deep = Math.min(rim, Math.min(wide, high) / 2.4),
    round = Math.min(corner, wide / 2, high / 2),
    from = Math.ceil(Math.max(deep, round));
  points.fill(STRAIGHT);
  for (let y = 0; y < high; y++) {
    const atEnd = y < from || y >= high - from;
    for (let x = 0; x < wide; x++) {
      // Nothing bends in the middle.
      if (!atEnd && x === from && wide > 2 * from) x = wide - from;
      const [dx, dy, inside] = toEdge(x + 0.5, y + 0.5, wide, high, round),
        near = inside < 0 ? 0 : clamp(1 - inside / deep),
        // As thick glass: a quarter of a circle.
        aside = (1 - Math.sqrt(1 - near * near)) * 127;
      points[y * wide + x] = point(Math.round(128 - dx * aside), Math.round(128 - dy * aside), Math.round(255 * clamp(near * WHOLE)));
    }
  }
  paper.putImageData(map, 0, 0);
  // Packed beside the page, which would stop for it.
  const file = await new Promise<Blob | null>((done) => canvas.toBlob(done)),
    reader = new FileReader();
  return new Promise<string>((done) => {
    reader.onload = () => done(reader.result as string);
    reader.readAsDataURL(file!);
  });
}
/** The way from a point to the nearest edge, as a direction, and how far that is. */
function toEdge(x: number, y: number, wide: number, high: number, round: number): [number, number, number] {
  const ax = x - clamp(x, round, wide - round),
    ay = y - clamp(y, round, high - round);
  if (ax && ay) {
    const far = Math.hypot(ax, ay);
    return [ax / far, ay / far, round - far];
  }
  const right = wide - x,
    foot = high - y,
    inside = Math.min(x, right, y, foot);
  if (inside === x) return [-1, 0, inside];
  if (inside === right) return [1, 0, inside];
  return [0, inside === y ? -1 : 1, inside];
}

/** The filter of a pane: what lies behind it, a little soft, and bent at its edge. As few steps as it can have: the graphics chip does each of them again,
    for every pane in sight, in each picture of a moving page. Only where the middle is softer than that, the edge is a picture of its own over it. */
export async function bendFilter(id: string, pane: Pane) {
  const { wide, high, bend, soft, melt } = pane,
    box = `x="0" y="0" width="${wide}" height="${high}"`,
    apart = soft > 1,
    /** What the edge bends. */
    by = apart ? melt : soft,
    blur = (by: number, name: string) => (by ? `<feGaussianBlur in="SourceGraphic" stdDeviation="${by}" result="${name}"/>` : "");
  return `<filter id="${id}" filterUnits="userSpaceOnUse" ${box} color-interpolation-filters="sRGB">
<feImage href="${await edgeOf(pane)}" ${box} preserveAspectRatio="none" result="map"/>
${blur(by, "behind")}
<feDisplacementMap in="${by ? "behind" : "SourceGraphic"}" in2="map" scale="${bend}" xChannelSelector="R" yChannelSelector="G" result="bent"/>
${apart ? over(blur(soft, "soft")) : ""}</filter>`;
}
/** The bent edge over the softer middle. */
const over = (soft: string) => `<feColorMatrix in="map" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0" result="rim"/>
<feComposite in="bent" in2="rim" operator="in" result="edge"/>
${soft}<feMerge><feMergeNode in="soft"/><feMergeNode in="edge"/></feMerge>`;
