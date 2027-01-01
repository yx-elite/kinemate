import { $ } from "../../shared/dom.ts";
import { onDrag } from "../../shared/drag.ts";
import { clamp } from "../../shared/math.ts";
import { calm } from "../../shared/window.ts";
import type { MakeFact } from "./facts.ts";

/** How long the cycle is, in ms, where it starts, how far a key moves it, and how often a screen reader hears of it, in parts of the cycle. */
const CYCLE = 6000,
  STARTS = 0.4,
  STEP = 0.05,
  TOLD = 0.05,
  END = 0.9999;

/** The scale of a cycle that runs on, with the internet or without. The browser moves the playhead by itself, so it costs next to nothing. */
export const offline: MakeFact = (stage, free) => {
  const net = $(".fact-switch", stage),
    line = $(".fact-scale", stage),
    head = $("u", line).animate([{ transform: "none" }, { transform: "translateX(100%)" }], { duration: CYCLE, iterations: Infinity }),
    at = () => (Number(head.currentTime) / CYCLE) % 1;
  let runs = false,
    timer = 0;
  const tell = () => line.setAttribute("aria-valuenow", (Math.round(at() / TOLD) * TOLD * 100).toFixed(0));
  function put(next: number) {
    head.currentTime = clamp(next, 0, END) * CYCLE;
    tell();
  }
  function go(on: boolean) {
    clearInterval(timer);
    if (!on) return head.pause();
    head.play();
    timer = window.setInterval(tell, CYCLE * TOLD);
  }
  const turnNet = (on: boolean) => net.setAttribute("aria-checked", String(on));
  net.addEventListener("click", () => turnNet(net.getAttribute("aria-checked") !== "true"));
  // The playhead stays under the pointer, with no steps. The cycle waits while somebody holds it, and runs on from there.
  const pull = ({ clientX }: PointerEvent) => {
    go(false);
    put((clientX - line.getBoundingClientRect().left) / line.clientWidth);
  };
  onDrag(line, { at: () => true, start: pull, move: pull, done: () => go(runs) });
  line.addEventListener("keydown", (event) => {
    const way = { ArrowRight: STEP, ArrowUp: STEP, ArrowLeft: -STEP, ArrowDown: -STEP }[event.key];
    if (!way) return;
    event.preventDefault();
    put(at() + way);
  });
  go(false);
  put(STARTS);
  return {
    plays: () => {
      turnNet(true);
      setTimeout(() => free() && turnNet(false), 1300);
      return 4600;
    },
    sees: (on) => {
      runs = on && !calm;
      go(runs);
    },
  };
};
