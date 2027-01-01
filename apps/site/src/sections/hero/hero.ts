// The first view: a picture of a laptop and one small key. Press the key, and the machine on the laptop runs. The timeline under it is real: drag its
// playhead and the machine follows, point at a row and its part lights up. All of that is one short clip and outlines, so it runs on any computer.
import { $, $$ } from "../../shared/dom.ts";
import type { Live } from "../../shared/live/live.ts";
import { laidOn, styled } from "../../shared/perspective.ts";
import { runTimeline } from "../../shared/timeline/timeline.ts";
import type { Later as TimelineWords } from "../../shared/timeline/words.ts";
import { narrow } from "../../shared/window.ts";
import { CELL } from "./cell.ts";
import { startKey } from "./key.ts";
import { cornersOf, deskNow, SCREEN } from "./layout.ts";
import { runMachine } from "./machine.ts";
import { outlineOn } from "./outline.ts";
import { turnable } from "./turn.ts";
import type { Later } from "./words.ts";
import { startZoom } from "./zoom.ts";

/** Starts the first view. Gives back how far down the page goes on after it. */
export function startHero(words: Later, ofTimeline: TimelineWords) {
  const top = $("#top"),
    desk = $(".desk", top),
    screen = $(".screen", desk),
    stage = $(".screen-stage", screen),
    hints = $$("[data-hint]", top),
    plays = $$("[data-play]", top),
    rows = $$("[data-row]", top),
    /** One on the laptop's screen, and on a phone one under the picture. Both show the same moment. */
    lines = $$("[data-line]", top).map((el) => runTimeline(el, CELL, ofTimeline.moment)),
    outline = outlineOn(stage, () => draw());
  let live: Live | undefined,
    lit = "",
    leans = new DOMMatrix(),
    runs = false;

  function draw() {
    if (runs !== machine.plays) {
      runs = machine.plays;
      dress();
    }
    for (const line of lines) line.draw(machine.now, runs);
    outline(live ? "" : lit, machine.now);
  }
  function dress() {
    for (const { el, refresh } of lines) {
      el.toggleAttribute("data-plays", runs);
      refresh();
    }
    for (const button of plays) button.setAttribute("aria-label", runs ? ofTimeline.pause : ofTimeline.play);
    key.says(runs);
  }
  const mark = () => live?.mark(CELL.rows.find(({ id }) => id === lit)?.part ?? []);
  const machine = runMachine(screen, words, {
      changed: draw,
      say(text) {
        for (const hint of hints) {
          hint.textContent = text;
          hint.toggleAttribute("data-gone", !text);
        }
      },
      opened(next) {
        live = next;
        screen.toggleAttribute("data-live", !!live);
        turned(live);
        mark();
        draw();
      },
    }),
    turned = turnable(stage, words.reset, machine.open),
    key = startKey(top, words, machine.toggle);

  /** Lays the app on the laptop's screen, in the picture this window shows. */
  function place() {
    const on = deskNow(),
      scale = desk.clientWidth / on.width,
      corners = cornersOf(on, scale);
    leans = laidOn(corners, SCREEN.width, SCREEN.height);
    screen.style.transform = styled(leans);
    screen.style.setProperty("--z", ((corners[1][0] - corners[0][0]) / SCREEN.width).toFixed(3));
    screen.setAttribute("data-on", "");
    for (const line of lines) line.refresh();
    draw();
  }
  /** The moment under the pointer on the laptop. The screen leans in the picture, which goes with the mouse and comes nearer as the page scrolls, so the pointer goes back through all of that. */
  function timeAt(ruler: HTMLElement, { clientX, clientY }: PointerEvent) {
    const from = desk.offsetParent!.getBoundingClientRect(),
      { transform, translate } = getComputedStyle(desk),
      at = new DOMMatrix(translate === "none" ? "" : `translate(${translate.replace(" ", ",")})`)
        .multiply(new DOMMatrix(transform))
        .multiply(leans)
        .inverse()
        .transformPoint({ x: clientX - from.left - desk.offsetLeft, y: clientY - from.top - desk.offsetTop });
    return ((at.x / at.w - ruler.offsetLeft) / ruler.clientWidth) * CELL.cycle;
  }

  for (const line of lines)
    line.byHand({
      now: () => machine.now,
      seek: machine.seek,
      toggle: machine.toggle,
      timeAt: screen.contains(line.el) ? (event) => timeAt(line.ruler, event) : undefined,
    });
  for (const button of plays) button.addEventListener("click", machine.toggle);
  for (const button of $$("[data-back]", top)) button.addEventListener("click", () => machine.seek(0));
  for (const el of [$(".desk-hit", desk), screen, ...lines.map(({ el }) => el)])
    for (const near of ["pointerenter", "focusin"]) el.addEventListener(near, machine.prepare, { once: true });

  function choose(id: string) {
    if (id === lit) return;
    lit = id;
    for (const row of rows) row.toggleAttribute("data-lit", row.dataset.row === id);
    mark();
    draw();
  }
  for (const row of rows) {
    const id = row.dataset.row!,
      name = $("button", row),
      byKeyboard = () => name.matches(":focus-visible");
    row.addEventListener("pointerenter", ({ pointerType }) => pointerType === "mouse" && choose(id));
    row.addEventListener("pointerleave", ({ pointerType }) => pointerType === "mouse" && choose(byKeyboard() ? id : ""));
    name.addEventListener("focus", () => byKeyboard() && choose(id));
    name.addEventListener("blur", () => choose(""));
    // A finger has no way to point, so its tap lights the part.
    name.addEventListener("click", (event) => {
      if ((event as PointerEvent).pointerType !== "mouse" && event.detail) choose(lit === id ? "" : id);
    });
  }

  new ResizeObserver(place).observe(desk);
  narrow.addEventListener("change", place);
  new IntersectionObserver(([{ isIntersecting }]) => {
    if (!isIntersecting && !live) machine.pause();
  }).observe(desk);
  place();
  key.catchUp();
  return startZoom(top);
}
