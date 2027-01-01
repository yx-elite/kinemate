import { $$ } from "../../shared/dom.ts";
import { markIn } from "../../shared/mark/mark.ts";

type Choice = {
  /** What of a button the mark lies behind. */ marks?: (button: HTMLElement) => HTMLElement;
  /** Is told each choice. */ hears?: (i: number) => void;
};
/** Some buttons of which one is chosen, with a mark that glides to it. */
export function choice(group: HTMLElement, { marks = (button) => button, hears = () => undefined }: Choice = {}) {
  const buttons = $$<HTMLButtonElement>("button", group),
    mark = markIn(group);
  let now = buttons.findIndex((one) => one.getAttribute("aria-pressed") === "true");
  function to(i: number) {
    now = i;
    buttons.forEach((one, n) => one.setAttribute("aria-pressed", String(n === i)));
    mark(marks(buttons[i]));
    hears(i);
  }
  const after = (i: number, by = 1) => (i + by + buttons.length) % buttons.length;
  buttons.forEach((one, i) => {
    one.addEventListener("click", () => to(i));
    one.addEventListener("keydown", (event) => {
      const way = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!way) return;
      event.preventDefault();
      buttons[after(i, way)].focus({ preventScroll: true });
      to(after(i, way));
    });
  });
  mark(marks(buttons[now]));
  return { to, next: () => to(after(now)), now: () => now };
}
