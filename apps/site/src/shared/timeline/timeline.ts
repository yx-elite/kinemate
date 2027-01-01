// Runs a timeline that <Timeline> drew: its playhead, the step that fills up, and the numbers beside the rows.
import { $, $$ } from "../dom.ts";
import { onDrag } from "../drag.ts";
import { filled } from "../language/language.ts";

/** How a row of the cycle moves: its value at each of `rate` moments in a second. */
type Cycle = { cycle: number; rate: number; rows: readonly { id: string; at?: readonly number[]; unit?: string }[] };
type Hand = {
  now: () => number;
  seek: (to: number) => void;
  toggle: () => void;
  /** Which moment is under the pointer, where the timeline leans in a picture. */
  timeAt?: (event: PointerEvent) => number;
};

/** Fills a running step up to the playhead, and marks it as running or done. */
export function fillBar(bar: HTMLElement, fill: HTMLElement, from: number, to: number, now: number) {
  const runs = now >= from && now < to;
  if (runs) fill.style.transform = `translateX(${(((now - from) / (to - from) - 1) * 100).toFixed(2)}%)`;
  if (runs !== bar.hasAttribute("data-run")) bar.toggleAttribute("data-run", runs);
  if (now >= to !== bar.hasAttribute("data-done")) bar.toggleAttribute("data-done", now >= to);
}

/** Gives back how to put a playhead at a part of the cycle. It is moved, not laid out: that would make the browser lay out the page with every picture. */
export function playhead(head: HTMLElement) {
  let wide = 0,
    at = 0;
  const lay = () => {
    head.style.transform = `translateX(${(at * wide).toFixed(1)}px)`;
  };
  head.style.left = "0";
  new ResizeObserver(([{ contentRect }]) => {
    wide = contentRect.width;
    lay();
  }).observe(head.parentElement!);
  return (part: number) => {
    at = part;
    lay();
  };
}

export type Timeline = ReturnType<typeof runTimeline>;
/** `moment` is what a screen reader says for the playhead. */
export function runTimeline(el: HTMLElement, { cycle, rate, rows }: Cycle, moment: string) {
  const head = playhead($("[data-head]", el)),
    time = $("[data-time]", el),
    ruler = $("[data-ruler]", el),
    bars = $$("[data-from]", el).map((bar) => ({ bar, fill: $(".k-fill", bar), from: Number(bar.dataset.from), to: Number(bar.dataset.to) })),
    values = rows.flatMap(({ id, at, unit }) => (at ? [{ at, unit, el: $(`[data-row="${id}"] [data-value]`, el) }] : []));
  let tenth = "";
  return {
    el,
    ruler,
    /** Its words must be written again. */
    refresh() {
      tenth = "";
    },
    draw(now: number, plays: boolean) {
      head(now / cycle);
      for (const { bar, fill, from, to } of bars) fillBar(bar, fill, from, to, now);
      const words = now.toFixed(1);
      if (words === tenth) return;
      tenth = words;
      time.textContent = words;
      for (const one of values) one.el.textContent = `${one.at[Math.min(Math.round(now * rate), one.at.length - 1)]}${one.unit}`;
      // A screen reader would read every tenth of a second aloud.
      if (plays) return;
      ruler.setAttribute("aria-valuenow", words);
      ruler.setAttribute("aria-valuetext", filled(moment, { time: words }));
    },
    /** Takes the playhead by hand: a drag on the field, and the arrow keys. */
    byHand({ now, seek, toggle, timeAt }: Hand) {
      const under = (event: PointerEvent) => {
          const { left, width } = ruler.getBoundingClientRect();
          return ((event.clientX - left) / width) * cycle;
        },
        to = (event: PointerEvent) => seek((timeAt ?? under)(event));
      onDrag(ruler.parentElement!, { at: ({ target }) => !(target as Element).closest("button"), start: to, move: to });
      ruler.addEventListener("keydown", (event) => {
        if (event.key === " ") {
          event.preventDefault();
          return toggle();
        }
        const by = { ArrowRight: 0.1, ArrowUp: 0.1, ArrowLeft: -0.1, ArrowDown: -0.1, PageUp: 1, PageDown: -1, Home: -cycle, End: cycle }[event.key];
        if (by === undefined) return;
        event.preventDefault();
        seek(Math.round((now() + by) * 10) / 10);
      });
    },
  };
}
