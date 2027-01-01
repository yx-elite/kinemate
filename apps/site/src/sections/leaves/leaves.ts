import { $ } from "../../shared/dom.ts";

/** The card gives the keyboard back to what opened it, also after a click beside it. */
export function startLeaves() {
  const card = $("#leaves");
  let from: Element | null = null;
  card.addEventListener("beforetoggle", (event) => {
    if (event.newState === "open") from = document.activeElement;
  });
  card.addEventListener("toggle", (event) => {
    const lost = document.activeElement === document.body || card.contains(document.activeElement);
    if (event.newState === "closed" && lost && from instanceof HTMLElement) from.focus({ preventScroll: true });
  });
}
