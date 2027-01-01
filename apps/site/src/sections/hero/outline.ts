// The outline of what a row moves, on the picture of the machine. In 3D the app's own mark does this.
import { jsonOf } from "../../shared/files.ts";
import { media } from "../../site.ts";

/** For each row the outline at each of `fps` moments in a second: where each loop starts, and its way from there. 0 means the one before stays. */
type Outlines = { fps: number; rows: Record<string, (number[][] | 0)[]> };
const SVG = "http://www.w3.org/2000/svg",
  /** The size of the picture they were drawn on. */
  BOX = "0 0 1520 988";

/** `changed` is called once the outlines are there. */
export function outlineOn(stage: HTMLElement, changed: () => void) {
  const svg = document.createElementNS(SVG, "svg"),
    path = document.createElementNS(SVG, "path");
  svg.setAttribute("viewBox", BOX);
  svg.setAttribute("class", "screen-mark");
  svg.append(path);
  stage.append(svg);
  let outlines: Outlines | undefined,
    comes: Promise<void> | undefined,
    drawn = "";
  const load = async () => {
    outlines = await jsonOf<Outlines>(media("hero/outlines.json"));
    changed();
  };
  return (row: string, now: number) => {
    if (row)
      comes ??= load().catch(() => {
        comes = undefined;
      });
    const steps = outlines?.rows[row];
    svg.toggleAttribute("data-on", !!steps);
    if (!steps) return;
    let at = Math.min(Math.round(now * outlines!.fps), steps.length - 1);
    while (at && !steps[at]) at--;
    if (drawn === `${row} ${at}`) return;
    drawn = `${row} ${at}`;
    path.setAttribute("d", (steps[at] as number[][]).map(([x, y, ...way]) => `M${x} ${y}l${way.join(" ")}z`).join(""));
  };
}
