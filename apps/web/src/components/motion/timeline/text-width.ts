/** About how wide a letter is, as a share of its size, where nothing can measure it. */
const LETTER = 0.56;
const known = new Map<string, number>();
let brush: CanvasRenderingContext2D | null | undefined;
let family = "";

/** How wide `words` are in the app's font at `size` px, in the weight of a bar's words. Measured once for each, and kept: no layout is read. */
export function textWidth(words: string, size: number): number {
  const key = `${size}|${words}`;
  const found = known.get(key);
  if (found !== undefined) return found;
  if (brush === undefined && typeof document !== "undefined") {
    brush = document.createElement("canvas").getContext("2d");
    family = getComputedStyle(document.body).fontFamily;
  }
  if (!brush) return words.length * LETTER * size;
  brush.font = `500 ${size}px ${family}`;
  const width = brush.measureText(words).width;
  known.set(key, width);
  return width;
}
