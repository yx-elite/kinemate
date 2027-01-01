// The scale at the left of the window. Its lines stand close together. Near the pointer they open like a wave, and the name of the nearest section shows.
import { $, $$, pointsTo, say } from "../../shared/dom.ts";
import { clamp } from "../../shared/math.ts";
import { onScroll } from "../../shared/scroll/follow.ts";
import { softly } from "../../shared/softly.ts";
import { calm } from "../../shared/window.ts";
import { EACH } from "./scale-band.tsx";

/** From line to line, in pixels. */
const GAP = 6;
/** The wave round the pointer: how many pixels it reaches, and how far it pushes the lines apart. */
const WAVE = { reach: 30, opens: 2.1 };
/** How long a line is, how much longer in the wave, and how much longer where somebody is, in pixels, and how strong, in parts of 1. */
const LINE = {
  section: { long: 15, grows: 25, strong: 0.5 },
  between: { long: 8, grows: 17, strong: 0.24 },
  here: { reach: 11, grows: 9, strong: 0.5 },
  near: 0.45,
  longest: 44,
};
/** The band is there from the first section, so far down the window, until the last one is so far up. */
const COMES = 0.3,
  GOES = 0.5;

/** How strong a wave is so far from its middle. */
const hill = (far: number, reach: number) => Math.exp(-((far / reach) ** 2));
/** How much of a hill lies between its middle and here, with its sign. A short formula that is off by less than a thousandth. */
function underHill(x: number) {
  const far = Math.abs(x),
    t = 1 / (1 + 0.47047 * far);
  return Math.sign(x) * (1 - (0.3480242 * t - 0.0958798 * t * t + 0.7478556 * t ** 3) * Math.exp(-far * far)) * (Math.sqrt(Math.PI) / 2);
}

export function startScaleBand() {
  const band = $(".band"),
    marks = $$(".band-mark", band),
    links = $$<HTMLAnchorElement>("a", band),
    name = $(".band-name", band),
    dot = $(".band-dot", band),
    sections = links.map(({ hash }) => $(hash)),
    long = (marks.length - 1) * GAP;
  let pointer = 0,
    shown = false,
    wide = 0,
    goal = 0;

  const nearest = () => links[Math.round(pointer / GAP / EACH)];
  function draw(open: number, at: number) {
    const reach = WAVE.reach,
      /** Where a line of the closed scale stands now. */
      place = (y: number) => y + open * WAVE.opens * reach * underHill((y - pointer) / reach);
    marks.forEach((mark, i) => {
      const y = i * GAP,
        of = i % EACH ? LINE.between : LINE.section,
        near = hill(y - pointer, reach) * open,
        here = hill(y - at, LINE.here.reach),
        line = i % EACH ? mark : (mark.firstElementChild as HTMLElement);
      mark.style.transform = `translateY(${place(y).toFixed(2)}px)`;
      line.style.scale = `${((of.long + near * of.grows + here * LINE.here.grows * (1 - open * 0.6)) / LINE.longest).toFixed(3)} 1`;
      line.style.opacity = clamp(of.strong + near * LINE.near + here * LINE.here.strong).toFixed(2);
    });
    const one = nearest(),
      says = one.ariaLabel!;
    say(name, says);
    name.style.opacity = open.toFixed(2);
    name.style.transform = `translate(${(-8 * (1 - open)).toFixed(1)}px, ${Math.round(place(links.indexOf(one) * EACH * GAP))}px)`;
    dot.style.transform = `translateY(${place(at).toFixed(2)}px)`;
  }
  const to = softly([0, 0], draw),
    go = (atOnce = calm, again = false) => to([wide, goal], atOnce, again);
  /** The wave is at the pointer at once. Only how far it is open comes softly. */
  function opens(y: number) {
    pointer = clamp(y, 0, long);
    wide = 1;
    go(calm, true);
  }
  function shuts() {
    wide = 0;
    go();
  }

  /** Where somebody is: the section in the middle of the window, and how far through it. */
  const where = onScroll(() => {
    const middle = innerHeight / 2,
      places = sections.map((one) => one.getBoundingClientRect()),
      at = places.findIndex(({ bottom }) => bottom > middle),
      on = at < 0 ? links.length - 1 : at,
      { top, height } = places[on],
      was = shown;
    shown = places[0].top < innerHeight * COMES && places.at(-1)!.bottom > innerHeight * GOES;
    return () => {
      band.toggleAttribute("data-on", shown);
      if (!shown) return;
      goal = clamp((on + clamp((middle - top) / height)) * EACH * GAP, 0, long);
      pointsTo(links, top <= middle ? links[on] : undefined, "true");
      go(calm || !was);
    };
  });

  band.addEventListener("pointermove", ({ clientY }) => opens(clientY - band.getBoundingClientRect().top));
  band.addEventListener("pointerleave", shuts);
  // The lines are thin, so a press anywhere on the band counts for the nearest section.
  band.addEventListener("click", ({ target }) => (target as Element).closest("a") || nearest().click());
  links.forEach((one, i) => {
    one.addEventListener("focus", () => one.matches(":focus-visible") && opens(i * EACH * GAP));
    one.addEventListener("blur", shuts);
  });
  addEventListener("resize", where);
  where();
}
