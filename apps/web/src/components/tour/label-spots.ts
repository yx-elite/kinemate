type Point = { x: number; y: number };
type Rect = { left: number; top: number; width: number; height: number };

/** How wide and high a camera's badge is, drawn over the machine, and how high its label. In CSS pixels, as all here. */
export const BADGE = 24;
export const LABEL_HEIGHT = 22;
/** How far a label stands from the middle of its badge. */
const APART = 18;

export type LabelSide = "right" | "left" | "under" | "over";

function placeOn(side: LabelSide, { x, y }: Point, width: number): Rect {
  const [left, top] = {
    right: [x + APART, y - LABEL_HEIGHT / 2],
    left: [x - APART - width, y - LABEL_HEIGHT / 2],
    under: [x - width / 2, y + APART],
    over: [x - width / 2, y - APART - LABEL_HEIGHT],
  }[side] as [number, number];
  return { left: Math.round(left), top: Math.round(top), width, height: LABEL_HEIGHT };
}

/** The room to spare a label asks for before it goes back behind its camera. */
const SPARE = 10;
/** How far a label keeps from the cards on both sides of the stage. */
const TO_CARDS = 4;

/** Whether two rectangles lie less than `room` apart. */
const meet = (a: Rect, b: Rect, room: number) => a.left < b.left + b.width + room && b.left < a.left + a.width + room && a.top < b.top + b.height + room && b.top < a.top + a.height + room;

/**
 * Where the label of each of `cameras` stands, beside its badge at `at`, the most important camera first:
 * behind it, on the side it doesn't look to (`looks`), or on another where that covers a badge or a label
 * before it. A label that went to another side, `was`, stays there until there is a little room to spare
 * behind its camera, so it never jumps to and fro as the view turns. It never goes under a card beside the
 * stage while another side is free: the stage shows from `open.left` to `open.right`.
 */
export function labelSpots(cameras: readonly { at: Point; looks: "left" | "right"; width: number; was?: LabelSide }[], open = { left: -Infinity, right: Infinity }): { side: LabelSide; left: number; top: number }[] {
  const badges = cameras.map(({ at }): Rect => ({ left: at.x - BADGE / 2, top: at.y - BADGE / 2, width: BADGE, height: BADGE }));
  const taken: Rect[] = [];
  return cameras.map(({ at, looks, width, was }, own) => {
    const others = [...taken, ...badges.filter((_, of) => of !== own)];
    const free = (side: LabelSide, room = 0) => {
      const rect = placeOn(side, at, width);
      return rect.left >= open.left + TO_CARDS + room && rect.left + width <= open.right - TO_CARDS - room && !others.some((other) => meet(rect, other, room));
    };
    const behind: LabelSide = looks === "left" ? "right" : "left";
    const ways: LabelSide[] = [behind, "under", "over", looks];
    const side = was && was !== behind && free(was) && !free(behind, SPARE) ? was : (ways.find((way) => free(way)) ?? behind);
    const rect = placeOn(side, at, width);
    taken.push(rect);
    return { side, left: rect.left, top: rect.top };
  });
}
