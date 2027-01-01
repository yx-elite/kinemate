// A pinned scene: its stage stays in the window while the page scrolls on, and the scroll itself moves what is on it, forwards and backwards. Near each
// step it goes slowly, so the step can be read, but it never stands quite still. As a scene comes and goes, its title and its stage move at different speeds.
import { $, $$, pointsTo } from "../dom.ts";
import { clamp, ease, mix } from "../math.ts";
import { follow, type Where } from "../scroll/follow.ts";
import { gliding, standsStill } from "../scroll/glide.ts";
import { moves } from "../scroll/moves.ts";
import { canPin } from "../window.ts";

/** In window heights: how long the scroll is from each step to the next one, how long the scene still stays at the last, and how far after the first and the
    last one a press on it lands. Every other one is whole at its place. */
type Plan = {
  ways: readonly number[];
  stays: number;
  lands: number;
  /** The scene says itself which step its picture shows, with what `runScene` gives back. */
  names?: "itself";
};
const sum = (all: readonly number[]) => all.reduce((one, more) => one + more, 0);

/** How fast the scene still goes at a step, as a share of its mean speed. */
const SLOW = 0.25;
/** Where the scene is: 0 at the first step, 1 at the second, 1.5 half on the way to the third. It leaves each step slowly, and comes to the next one slowly. */
function stepAt({ ways }: Plan, at: number) {
  let from = 0;
  for (const [i, way] of ways.entries()) {
    const there = (at - from) / way;
    if (there < 1) return i + mix(ease(there), there, SLOW);
    from += way;
  }
  return ways.length;
}

/** How far the stage stays behind the page while its scene comes and goes, in window heights. */
export const STAGE = [0.5, 0.42] as const;

/** Runs the scene of `box`, with the head that <SceneNames> or <SceneTitles> drew. `draw` hears where it is, in steps. In a narrow window the scene stays as the page has it.
    Gives back how to show the title and the marks of a step. */
export function runScene(box: HTMLElement, plan: Plan, draw: (step: number, where: Where) => void) {
  const pin = $(".scene-pin", box),
    stage = $(".scene-stage", box),
    head = $(".scene-head", box),
    buttons = $$("button", head),
    marks = $$(".scene-mark", head),
    words = $$("[data-words]", head);
  const { ways, stays, lands } = plan,
    /** Where a press on each step lands. */
    starts = [0, ...ways].map((_, i) => sum(ways.slice(0, i)) + (i && i < ways.length ? 0 : lands));
  buttons.forEach((one, i) =>
    one.addEventListener("click", () => scrollTo({ top: scrollY + box.getBoundingClientRect().top + starts[i] * pin.clientHeight, behavior: "smooth" })),
  );
  box.style.setProperty("--long", `${(sum(ways) + stays + 1) * 100}svh`);
  standsStill({
    el: box,
    long: () => (canPin() ? box.offsetHeight - pin.clientHeight : 0),
    first: () => starts[0] * pin.clientHeight,
    counts: 0.07,
  });

  // Coming: the title comes up late, the stage later still. Going: the title leaves first, and the stage stays a little behind the page.
  moves(head, box, 0.26, -0.3);
  moves(stage, box, ...STAGE);
  let now = -1;
  function name(step: number) {
    const next = Math.round(step);
    marks.forEach((one, i) => one.style.setProperty("--part", String(clamp(step - i + 1))));
    if (next === now) return;
    now = next;
    pointsTo(buttons, buttons[next], "step");
    words.forEach((one, i) => {
      one.toggleAttribute("data-on", i === next);
      one.style.setProperty("--off", i < next ? "-1" : "1");
    });
  }
  follow(
    box,
    () => pin.clientHeight,
    (where) => {
      if (!canPin()) return draw(0, { ...where, come: 0, at: 0, go: 1 });
      const step = stepAt(plan, where.at);
      head.style.opacity = String(1 - clamp(where.go / 0.55));
      // While the page glides over it, the scene only moves with the page. What it shows changes once the page lands.
      if (gliding()) return;
      if (!plan.names) name(step);
      draw(step, where);
    },
  );
  return name;
}
