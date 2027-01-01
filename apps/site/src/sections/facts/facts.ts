// The facts play by themselves, one after the other and only in sight, once the page stands, until somebody points at one, touches it or comes to it with the keyboard. From then
// on it is theirs, and the others go on. With less motion nothing plays, and each click still works.
import { $, $$, moveDown } from "../../shared/dom.ts";
import { heavy } from "../../shared/heavy.ts";
import { onStand, scrolls } from "../../shared/scroll/follow.ts";
import { calmSection } from "../../shared/section/calm-section.ts";
import { ease, part } from "../../shared/math.ts";
import { calm, mouse } from "../../shared/window.ts";
import { files } from "./files.ts";
import { languages } from "./languages.ts";
import { offline } from "./offline.ts";
import { team } from "./team.ts";

/** `free` says whether nobody uses it. */
export type MakeFact = (
  stage: HTMLElement,
  free: () => boolean,
) => {
  /** Shows its thing once, and gives back how long that takes, in ms. */
  plays(): number;
  /** It is in sight, or not any more. */
  sees?(on: boolean): void;
};
const FACTS: Record<string, MakeFact> = { offline, files, team, languages };

/** How much of the section is in sight while it plays, and how soon it looks again while the page scrolls, in ms. */
const IN_SIGHT = 0.3,
  AGAIN = 200;

/** The cards come up with the scroll, one a little after the other: between which parts of the section's way in the first one does, how much later each other
    one, from how far under its place, and how much deeper each other one, in pixels. So never two of them come in sight, and are drawn, in one picture. */
const COMES = [0.25, 0.55] as const,
  LATER = 0.05,
  UNDER = 90,
  DEEPER = 80;
function comeUp(cards: HTMLElement, come: number) {
  ([...cards.children] as HTMLElement[]).forEach((card, i) => {
    moveDown(card, (UNDER + i * DEEPER) * (1 - ease(part(come, COMES[0] + i * LATER, COMES[1] + i * LATER))));
  });
}
/** Their edges shine near the mouse. A page that moves under a mouse that stands lights nothing: each edge would be drawn anew, again and again. */
function shines(cards: HTMLElement) {
  const edges = $$(".fact-edge", cards);
  edges.forEach((edge, i) => edge.style.setProperty("--turn", String(i)));
  if (!mouse.matches) return;
  cards.addEventListener("pointermove", ({ clientX, clientY }) => {
    if (scrolls()) return;
    const places = edges.map((edge) => edge.getBoundingClientRect());
    edges.forEach((edge, i) => {
      edge.style.setProperty("--near-x", `${clientX - places[i].left}px`);
      edge.style.setProperty("--near-y", `${clientY - places[i].top}px`);
    });
    cards.toggleAttribute("data-near", true);
  });
  cards.addEventListener("pointerleave", () => cards.toggleAttribute("data-near", false));
}

export function startFacts(box: HTMLElement) {
  const cards = $("ul", box),
    theirs = new Set<Element>(),
    all = $$("[data-fact]", box).map((el) => {
      for (const use of ["pointerenter", "pointerdown", "focusin"]) el.addEventListener(use, () => theirs.add(el), { once: true });
      const stage = $(".fact-stage", el);
      stage.setAttribute("data-works", "");
      return { el, fact: FACTS[el.dataset.fact!](stage, () => !theirs.has(el)) };
    });
  let next = 0,
    inSight = false,
    timer = 0;
  function turn() {
    clearTimeout(timer);
    if (!inSight || document.hidden || calm || theirs.size === all.length) return;
    if (scrolls()) {
      timer = window.setTimeout(turn, AGAIN);
      return;
    }
    while (theirs.has(all[next].el)) next = (next + 1) % all.length;
    timer = window.setTimeout(turn, all[next].fact.plays());
    next = (next + 1) % all.length;
  }
  function see() {
    for (const { fact } of all) fact.sees?.(inSight && !document.hidden);
    turn();
  }
  heavy(box, {
    sees(share) {
      if (inSight !== (inSight = share >= IN_SIGHT)) see();
    },
  });
  document.addEventListener("visibilitychange", see);
  // A light runs round each edge, once, as the page first stands here.
  let shone = calm;
  onStand(() => {
    if (!inSight || shone) return;
    shone = true;
    cards.toggleAttribute("data-shines", true);
    $(".fact-edge", cards.lastElementChild!).addEventListener("animationend", () => cards.toggleAttribute("data-shines", false));
  });
  // The row itself stays: Safari draws all that is in a thing that moves by itself at once, and not card by card.
  calmSection(box, (come) => comeUp(cards, come));
  shines(cards);
}
