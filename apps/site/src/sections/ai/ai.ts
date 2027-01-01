// Six keys on one block, and one of them is always the chosen one. Each finger has the key it is on, and a finger that moves on to the next key plays that
// one, as on a piano.
import { $, $$ } from "../../shared/dom.ts";
import { dots, type Light, ring } from "../../shared/dots/dots.ts";
import { drifts } from "../../shared/drift.ts";
import { cableLight } from "../../shared/key/cable.ts";
import { capLayers, motor, whenKeysSeen, PressKey } from "../../shared/key/press-key.ts";
import { moves } from "../../shared/scroll/moves.ts";
import { calmSection } from "../../shared/section/calm-section.ts";
import { calm, narrow } from "../../shared/window.ts";
import { media } from "../../site.ts";
import keys from "./keys.json";
import { rollingLine } from "./rolling-line.ts";
import { ROW_WIDE } from "./row.ts";

/** How far a cap is down, from 0 to 1: the chosen one, one under the pointer, one beside a pressed key, and in the wave that says these are keys. */
const DEEP = { chosen: 0.45, pointed: 0.07, beside: 0.1, wave: 0.3 };
/** The wave: when it starts, from key to key, and how long each stays down, in ms. */
const WAVE = { starts: 180, next: 75, stays: 120 };
/** The light runs from lamp to lamp in this time, in ms. */
const LAMP = 42;
/** For how long the blank key shows the place of a logo, in ms. */
const BLANK = 1500;

/** The colours of the logos, as red, green and blue. A wave from a key has those of its logo. Two logos have several: they go round from the right on, clockwise. */
const BLUE = [49, 134, 255],
  GREEN = [8, 185, 98],
  YELLOW = [250, 188, 18],
  ORANGE = [255, 130, 40],
  RED = [249, 69, 67];
const LIGHTS: Record<string, Light> = {
  "claude-code": "217 119 87",
  antigravity: ring(BLUE, BLUE, GREEN, YELLOW, ORANGE, RED),
  "gemini-cli": ring(BLUE, GREEN, YELLOW, RED),
};

/** One picture with its keys. */
function block(el: HTMLElement) {
  const name = el.dataset.block as keyof typeof keys,
    rounds = $$(".press-round", el),
    width = () => el.clientWidth;
  return {
    el,
    columns: name === "row" ? 6 : 3,
    buttons: $$<HTMLButtonElement>(".ai-key", el),
    lamps: $$(".ai-lamp", el),
    blank: $(".ai-blank", el),
    caps: $$(".press-cap", el).map((cap, i) => capLayers(cap, rounds[i], width)),
    light: cableLight(el, {
      cable: keys[name].cable,
      file: (look, size) => media(`ai/${name}-cable-${look}-${size}.webp`),
      sizes: name === "row" ? ROW_WIDE : "100vw",
    }),
  };
}
type Key = PressKey & { pointed?: boolean; waves?: boolean };

export function startAi(box: HTMLElement) {
  const stage = $(".ai-stage", box),
    blocks = $$(".ai-block", box).map(block),
    /** The one this window shows. */
    now = () => blocks[narrow.matches ? 1 : 0],
    all: Key[] = blocks[0].buttons.map(() => new PressKey()),
    say = rollingLine($(".ai-say", box)),
    wave = dots(box, () => $$(".section-title, .section-text, .ai-say p:last-child", box));
  let chosen = 0;

  function depthOf(i: number, time: number) {
    const key = all[i],
      { columns, caps } = now(),
      row = Math.floor(i / columns),
      pressed = (n: number) => !!all[n]?.isDown(time) && Math.floor(n / columns) === row;
    if (key.isDown(time)) return 1;
    const own = i === chosen ? DEEP.chosen : key.pointed ? DEEP.pointed : 0;
    return caps[i].rest(Math.max(own, key.waves ? DEEP.wave : 0) + (pressed(i - 1) || pressed(i + 1) ? DEEP.beside : 0));
  }
  const wake = motor((time, ms) => {
    let busy = false;
    all.forEach((key, i) => {
      const { at, speed } = key;
      if (key.step(depthOf(i, time), ms, time)) busy = true;
      if (key.at !== at || speed) now().caps[i].draw(key);
    });
    return busy;
  });

  /** A light runs past the lamps and out inside the cable, once. */
  let lights: Animation[] = [];
  function shine(i: number) {
    for (const one of lights) one.cancel();
    lights = [];
    if (calm) return;
    const { lamps, light, columns } = now(),
      end = Math.floor(i / columns) * columns + columns - 1;
    for (let n = i + 1; n <= end; n++)
      lights.push(lamps[n].animate([{ opacity: 0 }, { opacity: 0.9, offset: 0.3 }, { opacity: 0 }], { duration: 150, delay: 40 + (n - i) * LAMP }));
    light.run(60 + (end - i) * LAMP);
  }
  let blankEnds = 0;
  function showBlank(on: boolean) {
    clearTimeout(blankEnds);
    for (const { blank } of blocks) blank.toggleAttribute("data-on", on);
    if (on) blankEnds = window.setTimeout(showBlank, BLANK, false);
  }
  function mark() {
    for (const { buttons, lamps } of blocks) {
      buttons.forEach((one, n) => {
        one.setAttribute("aria-checked", String(n === chosen));
        one.tabIndex = n === chosen ? 0 : -1;
      });
      lamps.forEach((one, n) => one.toggleAttribute("data-on", n === chosen));
    }
  }
  function choose(i: number) {
    const { named, how, of } = now().buttons[i].dataset;
    shine(i);
    showBlank(i === all.length - 1);
    if (i !== chosen) {
      chosen = i;
      mark();
      say(named!, how!);
    }
    wave(now().buttons[i], LIGHTS[of!]);
    wake();
  }
  const down = (i: number, by: string) => {
      all[i].down(by);
      wake();
    },
    up = (i: number, by: string) => {
      if (all[i].up(by)) wake();
    },
    /** A press with no finger. */
    tap = (i: number) => {
      all[i].tap();
      choose(i);
    };
  function point(i: number) {
    if (all.every((key, n) => !!key.pointed === (n === i))) return;
    all.forEach((key, n) => {
      key.pointed = n === i;
    });
    wake();
  }

  /** The key each finger is on, and whether it already chose it. A finger that only rests on a key may still scroll the page. */
  const fingers = new Map<number, { on: number; sure: boolean }>();
  function hearFingers({ el, buttons }: ReturnType<typeof block>) {
    const keyAt = ({ clientX: x, clientY: y }: PointerEvent) =>
      buttons.findIndex((one) => {
        const { left, right, top, bottom } = one.getBoundingClientRect();
        return x >= left && x < right && y >= top && y < bottom;
      });
    el.addEventListener("pointerdown", (event) => {
      el.setAttribute("data-by-hand", "");
      const on = keyAt(event);
      if (on < 0 || event.button) return;
      const sure = event.pointerType === "mouse";
      fingers.set(event.pointerId, { on, sure });
      down(on, `finger ${event.pointerId}`);
      if (!sure) return;
      el.setPointerCapture(event.pointerId);
      choose(on);
    });
    el.addEventListener("pointermove", (event) => {
      const mine = fingers.get(event.pointerId),
        on = keyAt(event),
        name = `finger ${event.pointerId}`;
      if (event.pointerType === "mouse") point(on);
      if (!mine || on === mine.on) return;
      if (mine.on >= 0) up(mine.on, name);
      Object.assign(mine, { on, sure: true });
      if (on < 0) return;
      down(on, name);
      choose(on);
    });
    /** A finger that begins to scroll the page lets go of its key, and chooses nothing. */
    const leaves = (event: PointerEvent, chooses: boolean) => {
      const mine = fingers.get(event.pointerId);
      fingers.delete(event.pointerId);
      if (!mine || mine.on < 0) return;
      up(mine.on, `finger ${event.pointerId}`);
      if (!chooses) return;
      if (!mine.sure) choose(mine.on);
      buttons[mine.on].focus({ preventScroll: true });
    };
    el.addEventListener("pointerup", (event) => leaves(event, true));
    el.addEventListener("pointercancel", (event) => leaves(event, false));
    el.addEventListener("pointerleave", () => point(-1));
    // A screen reader clicks with no pointer.
    buttons.forEach((one, i) => one.addEventListener("click", ({ detail }) => !detail && !all[i].held && tap(i)));
  }
  blocks.forEach(hearFingers);

  const letGo = () => all.forEach((_, i) => up(i, "key"));
  box.addEventListener("keydown", (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const { el, buttons, columns } = now(),
      on = buttons.indexOf(document.activeElement as HTMLButtonElement);
    el.removeAttribute("data-by-hand");
    if (on >= 0 && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      if (event.repeat) return;
      down(on, "key");
      return choose(on);
    }
    const rows = columns < all.length,
      way = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: rows ? columns : 0, ArrowUp: rows ? -columns : 0 }[event.key],
      number = Number(event.key) - 1,
      to = way && on >= 0 ? (on + way + all.length) % all.length : number;
    if (!all[to] || (event.repeat && !way)) return;
    event.preventDefault();
    buttons[to].focus({ preventScroll: true });
    tap(to);
  });
  box.addEventListener("keyup", (event) => {
    if (event.key === " ") event.preventDefault();
    if (event.key === "Enter" || event.key === " ") letGo();
  });
  box.addEventListener("focusout", letGo);

  /** Puts every cap in its place at once, in this size. */
  function place() {
    const { caps, light } = now(),
      time = performance.now();
    all.forEach((key, i) => {
      if (!key.speed) key.at = depthOf(i, time);
      caps[i].draw(key);
    });
    light.lay();
  }
  mark();
  place();
  new ResizeObserver(place).observe(box);
  // Once, when they first come into view, the keys go down and up in a row, a little.
  whenKeysSeen(
    () => now().el,
    stage,
    0.75,
    () =>
      all.forEach((key, i) => {
        const wave = (on: boolean) => () => {
            key.waves = on;
            wake();
          },
          starts = WAVE.starts + i * WAVE.next;
        setTimeout(wave(true), starts);
        setTimeout(wave(false), starts + WAVE.stays);
      }),
  );
  narrow.addEventListener("change", place);
  calmSection(box);
  moves(stage, box, -0.1, 0.1);
  drifts(stage, 7, 5);
}
