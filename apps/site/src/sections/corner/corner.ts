// One small thing of glass for the way through the page. At the top it is a pill in the middle of the window, a mouse and the word "Scroll": it goes to
// what comes next. With the first bit of scrolling it draws together into a drop, runs along the foot of the window to the corner, and its mouse turns
// into an arrow: now it goes back to the top. Down the page it is out of the way: it comes when somebody scrolls up a little, and stands at the end.
// The keyboard always finds it. Phones have only the arrow, and with less motion it only fades.
import { $, $$ } from "../../shared/dom.ts";
import { onScroll } from "../../shared/scroll/follow.ts";
import { glide, placeOf } from "../../shared/scroll/glide.ts";
import { calm, narrow, phone } from "../../shared/window.ts";
import { DROP, GAP, LONG, makeDrop } from "./drop.ts";
import { placePill } from "./place.ts";
import type { Later } from "./words.ts";
import "./corner.css";

/** How far somebody scrolls up before it comes, and down before it goes, so a small movement never makes it flicker. In pixels. */
const COMES = 60,
  GOES = 24;
/** What may reach into the corner, and how near it may come, in pixels. */
const ASIDE_FOR = "#look .scene-words button, .compare-tag, .compare-line i",
  NEAR = 30;

/** `next`: where the page goes on after its first screen. `pressAgain`: the longest words under the key, which it stands beside. */
export function startCorner(next: () => number, words: Later, pressAgain: string) {
  const root = document.documentElement,
    foot = $(".foot"),
    drop = makeDrop(words.scroll),
    { button, lay } = drop;
  /** Whether it is the drop in the corner, or the pill. */
  let right = scrollY > 6 || narrow.matches,
    on = false,
    moves = false,
    /** Whether the first view has room for the pill. */
    room = false,
    /** Whether the corner is beside the page's column. */
    free = true,
    /** How high the page is, how far down it reaches the footer, and where the page turned last. */
    all = 0,
    edge = 0,
    turn = scrollY,
    later = 0;

  function says() {
    button.setAttribute("aria-label", right ? words.top : words.next);
    button.toggleAttribute("data-right", right);
    button.toggleAttribute("data-moves", moves);
  }
  const show = (to: boolean) => {
    on = to;
    button.toggleAttribute("data-on", on);
  };
  /** To the other side: along the foot when it is seen, else it is simply there. */
  function goes(to: boolean) {
    right = to;
    clearTimeout(later);
    const there = () => {
      moves = false;
      drop.stands(right);
      says();
    };
    if (!on || !room) return there();
    if (calm) {
      // It fades out on one side and in on the other.
      button.removeAttribute("data-on");
      later = window.setTimeout(() => {
        there();
        show(on);
      }, 220);
      return;
    }
    moves = true;
    says();
    drop.goes(to);
    later = window.setTimeout(() => {
      moves = false;
      turn = scrollY;
      says();
      draw();
    }, LONG + 20);
  }

  /** It steps aside for what reaches into the corner, a little before they meet. */
  let sees: IntersectionObserver | undefined;
  function stepsAside() {
    sees?.disconnect();
    button.removeAttribute("data-aside");
    if (narrow.matches) return;
    const there = new Set<Element>();
    sees = new IntersectionObserver(
      (all) => {
        for (const { isIntersecting, target } of all) there[isIntersecting ? "add" : "delete"](target);
        button.toggleAttribute("data-aside", there.size > 0);
      },
      { rootMargin: `${-(innerHeight - GAP - DROP - NEAR)}px ${4 - GAP}px 0px ${-(root.clientWidth - GAP - DROP - 2)}px` },
    );
    for (const one of $$(ASIDE_FOR)) sees.observe(one);
  }
  function size() {
    // Where it stands on the column, or near the last icon of the footer, it goes up over the footer at the end. On a phone the footer leaves the corner free.
    free = phone.matches || parseFloat(getComputedStyle(foot).paddingRight) >= GAP + DROP + 16;
    all = root.scrollHeight;
    edge = foot.getBoundingClientRect().top + scrollY + GAP - 14;
    const pill = placePill(drop.left(), pressAgain);
    room = pill.room && !narrow.matches;
    drop.lays(pill.lies, right);
    stepsAside();
    draw();
  }
  const draw = onScroll(() => {
    const y = Math.max(0, scrollY),
      high = innerHeight;
    return () => lays(y, high);
  });
  function lays(y: number, high: number) {
    const top = y <= (right ? 2 : 6);
    if (room && top === right) {
      const comes = top && !on;
      goes(!top);
      if (comes) show(true);
      turn = y;
    } else if (!room && !right) goes(true);
    if (moves) return;
    // It comes after a little way up, and goes with a little way down.
    turn = on ? Math.min(turn, y) : Math.max(turn, y);
    const atTop = narrow.matches ? y < high * 1.5 : y <= 2,
      atEnd = y >= all - high - 40;
    if (!right || atEnd) turnsTo(true, y);
    else if (atTop) turnsTo(false, y);
    else if (on ? y - turn > GOES : turn - y > COMES) turnsTo(!on, y);
    lay.style.transform = free || !right || y + high <= edge ? "" : `translateY(${Math.round(edge - y - high)}px)`;
  }
  /** Shows or hides it, and counts the way from here. */
  function turnsTo(to: boolean, y: number) {
    turn = y;
    if (to !== on) show(to);
  }
  button.addEventListener("click", () => glide(right ? placeOf("top")! : next()));
  says();
  addEventListener("resize", size);
  new ResizeObserver(size).observe(document.body);
  void document.fonts.ready.then(size);
  size();
}
