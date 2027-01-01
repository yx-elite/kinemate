// The timeline of the section: rows that are found, then approved, and then run.
import { $, $$, say } from "../../shared/dom.ts";
import { filled } from "../../shared/language/language.ts";
import { fillBar, playhead } from "../../shared/timeline/timeline.ts";
import type { Later as TimelineWords } from "../../shared/timeline/words.ts";
import { barWith, cyclesPerHour, cycleWith, inSeconds, onRuler, ROWS, RULER } from "./cycle.ts";
import type { Later } from "./words.ts";

export function runPanel(panel: HTMLElement, words: Later, { play: start, pause }: TimelineWords) {
  const play = $("[data-play]", panel),
    count = $(".motion-count", panel),
    [time, hourly] = $$(".motion-total > *", panel),
    head = playhead($(".k-head", panel)),
    rows = $$(".motion-row", panel),
    bars = rows.flatMap((row, i) => $$(".k-bar", row).map((el, j) => ({ el, fill: $(".k-fill", el), of: ROWS[i].bars[j] }))),
    own = $(".motion-bar", panel);
  let long = 0;
  return {
    play,
    own,
    ruler: $(".k-ruler", panel),
    /** How many of the rows are found, and how many of those approved. */
    found(found: number, approved: number) {
      rows.forEach((row, i) => {
        row.toggleAttribute("data-found", i < found);
        row.toggleAttribute("data-yes", i < approved);
      });
      if (approved) count.textContent = filled(words.approved, { many: approved, all: ROWS.length });
      else if (found) count.textContent = filled(found === 1 ? words.foundOne : words.found, { many: found });
      else count.textContent = words.looking;
    },
    plays(on: boolean) {
      panel.toggleAttribute("data-plays", on);
      play.setAttribute("aria-label", on ? pause : start);
    },
    /** The playhead at `now`, while the step that changes takes `step` seconds. */
    draw(now: number, step: number) {
      head(now / RULER);
      for (const { el, fill, of } of bars) {
        const { from, to } = barWith(of, step);
        fillBar(el, fill, from, to, now);
      }
    },
    /** The step takes another time, and all that waits for it moves. */
    step(step: number) {
      if (step === long) return;
      long = step;
      for (const { el, of } of bars) {
        if (!of[2]) continue;
        const { from, to } = barWith(of, step);
        el.style.left = onRuler(from);
        el.style.width = `calc(${onRuler(to - from)} - 2px)`;
      }
      const cycle = cycleWith(step);
      say($("em", own), inSeconds(step));
      own.setAttribute("aria-valuenow", step.toFixed(1));
      own.setAttribute("aria-valuetext", filled(words.barNow, { step: step.toFixed(1), cycle: cycle.toFixed(1) }));
      say(time, inSeconds(cycle));
      say(hourly, filled(words.hourly, { cycles: cyclesPerHour(step) }));
    },
  };
}
