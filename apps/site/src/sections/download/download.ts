// The big key has nothing to do, for once. Its one answer: a light runs out inside the cable, and the logo draws itself.
import { $, $$ } from "../../shared/dom.ts";
import { dots } from "../../shared/dots/dots.ts";
import { drifts } from "../../shared/drift.ts";
import { cableLight } from "../../shared/key/cable.ts";
import { capLayers, motor, whenKeysSeen, PressKey } from "../../shared/key/press-key.ts";
import { moves } from "../../shared/scroll/moves.ts";
import { calmSection } from "../../shared/section/calm-section.ts";
import { calm, phone } from "../../shared/window.ts";
import { media } from "../../site.ts";
import key from "./key.json";
import { KEY_WIDE } from "./wide.ts";

/** How deep the key goes when somebody points at it, and in the one dip that says it is a key. */
const DEEP = { pointed: 0.05, dip: 0.42 };
/** When the dip starts and ends after the key came in sight, in ms. */
const DIP = [450, 640];
/** The light and the logo start this long after the press, in ms. */
const LATE = 60;

const inside = (el: Element, { clientX: x, clientY: y }: PointerEvent) => {
  const { left, right, top, bottom } = el.getBoundingClientRect();
  return x >= left && x < right && y >= top && y < bottom;
};

export function startDownload(box: HTMLElement) {
  const board = $(".download-key", box),
    hit = $<HTMLButtonElement>(".download-hit", board),
    cap = capLayers($(".press-cap", board), $(".press-round", board), () => board.clientWidth),
    light = cableLight(board, {
      cable: key.cable,
      file: (look, size) => media(`download/key-cable-${look}-${size}.webp`),
      sizes: phone.matches ? KEY_WIDE.phone : KEY_WIDE.window,
      ms: 1450,
    }),
    press = new PressKey(),
    wave = dots(box, () => $$(".section-title, .gets, .download-stays", box));
  let pointed = false,
    dips = false;
  const wake = motor((now, ms) => {
    const to = press.isDown(now) ? 1 : cap.rest(dips ? DEEP.dip : pointed ? DEEP.pointed : 0),
      busy = press.step(to, ms, now);
    cap.draw(press);
    return busy;
  });

  /** While the answer runs, more presses only move the key. */
  let answers: Animation[] = [];
  function answer() {
    if (calm || answers.some(({ playState }) => playState === "running")) return;
    for (const one of answers) one.cancel();
    wave(hit);
    light.run(LATE);
    answers = [
      $(".download-draws", board).animate(
        { strokeDashoffset: [100, 0] },
        { duration: 900, delay: LATE, fill: "backwards", easing: "cubic-bezier(.37, 0, .63, 1)" },
      ),
      $(".download-pops", board).animate(
        { transform: ["scale(0)", "scale(1)"] },
        { duration: 420, delay: 760, fill: "backwards", easing: "cubic-bezier(.34, 1.56, .64, 1)" },
      ),
    ];
  }
  const down = (who: string) => {
      press.down(who);
      wake();
    },
    up = (who: string) => {
      if (press.up(who)) wake();
    },
    nameOf = ({ pointerId }: PointerEvent) => `finger ${pointerId}`;
  hit.addEventListener("pointerdown", (event) => {
    board.setAttribute("data-by-hand", "");
    if (event.button) return;
    down(nameOf(event));
    if (event.pointerType !== "mouse") return;
    hit.setPointerCapture(event.pointerId);
    answer();
  });
  // A finger that begins to scroll the page lets go of the key, and there is no answer.
  hit.addEventListener("pointerup", (event) => {
    if (press.held && event.pointerType !== "mouse" && inside(hit, event)) answer();
    up(nameOf(event));
  });
  for (const ends of ["pointercancel", "lostpointercapture"] as const) hit.addEventListener(ends, (event) => up(nameOf(event)));
  const point = (on: boolean) => {
    pointed = on;
    wake();
  };
  hit.addEventListener("pointerenter", ({ pointerType }) => pointerType === "mouse" && point(true));
  hit.addEventListener("pointerleave", () => point(false));
  hit.addEventListener("keydown", (event) => {
    board.removeAttribute("data-by-hand");
    if ((event.key !== "Enter" && event.key !== " ") || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    if (event.repeat) return;
    down("key");
    answer();
  });
  hit.addEventListener("keyup", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    up("key");
  });
  hit.addEventListener("blur", () => up("key"));
  // A screen reader clicks with no pointer and no key.
  hit.addEventListener("click", ({ detail }) => {
    if (detail || press.isDown()) return;
    press.tap();
    wake();
    answer();
  });

  const place = () => {
    cap.draw(press);
    light.lay();
  };
  place();
  new ResizeObserver(place).observe(board);
  whenKeysSeen(
    () => board,
    hit,
    1,
    () =>
      DIP.forEach((ms, i) =>
        setTimeout(() => {
          dips = i === 0 && !press.held;
          wake();
        }, ms),
      ),
  );
  calmSection(box);
  moves(board, box, -0.14, 0.14);
  drifts(board, 9, 6);
}
