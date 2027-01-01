// Where the pill lies in the first view: on the mat beside the words under the key, on one line with them. In a wide, low window the key stands there, and
// it goes to the foot. All places are in the page, without what scrolling moves.
import { $, h } from "../../shared/dom.ts";
import { WIDE } from "../hero/layout.ts";
import { PILL } from "./drop.ts";

/** How far the words under the key may step aside, and where the pill lies when that isn't enough, in pixels. */
const ASIDE = 24,
  AT_FOOT = 6,
  /** The room between the pill and the words of the first view. */
  ROOM = 24;
/** The mat's front edge in the picture of the desk: its height at one place, and how much it falls for a point to the right. */
const EDGE = { x: 1437, y: 1775, falls: 0.0545 };

function widthOf(words: string, like: HTMLElement) {
  const pen = h("canvas").getContext("2d")!;
  pen.font = getComputedStyle(like).font;
  return pen.measureText(words).width;
}

/** `left` is where the pill's left end stands, and `longest` the longest words under the key. Gives back how far over the window's foot it lies, and whether the first view has room for it. */
export function placePill(left: number, longest: string) {
  const words = $(".hero-words"),
    last = $(".hero-film", words),
    desk = $(".desk"),
    say = $(".desk-say", desk),
    line = $("span", say),
    hero = desk.offsetParent as HTMLElement;
  // The words under the key get longer while the machine runs, and then they give way by a few pixels.
  const give = Math.ceil(Math.max(0, desk.offsetLeft + say.offsetLeft + widthOf(longest, say) / 2 + 16 - left)),
    fits = give <= ASIDE;
  desk.style.setProperty("--give", `${fits ? give : 0}px`);
  // In a small window the pill goes up a little, so the mat's edge never cuts it.
  const scale = desk.offsetWidth / WIDE.width,
    edge = desk.offsetTop + (EDGE.y + EDGE.falls * ((left - desk.offsetLeft) / scale - EDGE.x)) * scale,
    beside = desk.offsetTop + say.offsetTop + line.offsetTop + line.offsetHeight / 2 + PILL / 2,
    lies = fits ? Math.round(innerHeight - Math.min(beside, edge - 4)) : AT_FOOT;
  const moved = getComputedStyle(words).translate === "none" ? 0 : words.offsetHeight / 2,
    isBeside = words.offsetLeft + last.offsetLeft + last.offsetWidth + ROOM <= left,
    isUnder = innerHeight - lies - PILL - (words.offsetTop - moved + last.offsetTop + last.offsetHeight) >= ROOM;
  return { lies, room: hero.offsetHeight <= innerHeight + 2 && (isBeside || isUnder) };
}
