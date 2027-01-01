// Turns the machine after a drag or the arrow keys. This is the one thing on the laptop that needs 3D, so it loads with the first drag.
import { h } from "../../shared/dom.ts";
import { onDrag } from "../../shared/drag.ts";
import type { Live } from "../../shared/live/live.ts";
import { clamp } from "../../shared/math.ts";
import { calm } from "../../shared/window.ts";

/** Degrees for a pixel of the drag, and for a press of a key. */
const DRAG = { turn: -0.28, lift: 0.15 },
  KEY = { turn: 12, lift: 6 },
  /** How far up and down it goes. */
  LOW = -12,
  HIGH = 40,
  /** The share of the way left that it goes in one picture of the screen. */
  SOFT = calm ? 1 : 0.28;

/** `open` gets the live view there, and says whether it can. What comes back is called with the view once it is there, and with nothing when it goes. */
export function turnable(stage: HTMLElement, reset: string, open: () => Promise<boolean>) {
  let live: Live | undefined,
    turned = 0,
    lifted = 0,
    moving = false;
  const home = h("button", { class: "screen-home glass", type: "button", hidden: true }, reset);
  stage.append(home);
  const back = () => {
    turned = lifted = 0;
  };
  function step() {
    if (!live) {
      moving = false;
      return;
    }
    const [x, y] = [turned - live.turned, lifted - live.lifted];
    moving = Math.abs(x) + Math.abs(y) >= 0.05;
    live.turned += moving ? x * SOFT : x;
    live.lifted += moving ? y * SOFT : y;
    if (moving) requestAnimationFrame(step);
  }
  const go = () => {
    if (moving) return;
    moving = true;
    requestAnimationFrame(step);
  };
  function turn(by: number, up: number) {
    turned += by;
    lifted = clamp(lifted + up, LOW, HIGH);
    if (!live) return void open().then((can) => can || back());
    home.hidden = false;
    go();
  }
  home.addEventListener("click", () => {
    // The short way round.
    turned = Math.round(turned / 360) * 360;
    lifted = 0;
    home.hidden = true;
    go();
  });
  onDrag(stage, {
    at: ({ target }) => !(target as Element).closest("button"),
    // A finger that goes up or down scrolls the page, so it only turns.
    move: ({ pointerType }, x, y) => turn(x * DRAG.turn, pointerType === "touch" ? 0 : y * DRAG.lift),
  });
  stage.addEventListener("keydown", (event) => {
    const way = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
    if (!way || event.target !== stage) return;
    event.preventDefault();
    turn(way[0] * KEY.turn, way[1] * KEY.lift);
  });
  return (next?: Live) => {
    live = next;
    home.hidden = !live;
    if (live) go();
    else back();
  };
}
