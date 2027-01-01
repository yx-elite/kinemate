/** How long a copy may stay longer than its flight, such as in a window that hid on the way: then it goes at once. */
const LATE_MS = 400;

type Point = { x: number; y: number };
export const middleOf = (rect: DOMRect): Point => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });

type Flight = {
  /** Where the middle of the copy starts. */
  from: Point;
  ms: number;
  /** How far it is, from 0 to 1, after a part of the time from 0 to 1. */
  ease: (part: number) => number;
  /** How high it rises over the higher of its two ends, in pixels. None flies straight. */
  rise?: number;
  /** Whether it ends as wide as `to`. Else it keeps its own size. */
  fits?: boolean;
  /** What `to` still glides in meanwhile: the copy heads straight for where `to` comes to rest there, not for where it is on its way. */
  glides?: Element | null;
};

/** How far `element` is moved by the transforms on it and around it, up to `within`. */
function movedIn(element: Element, within: Element): Point {
  const moved = { x: 0, y: 0 };
  for (let at: Element | null = element; at && at !== within; at = at.parentElement) {
    const { m41, m42 } = new DOMMatrix(getComputedStyle(at).transform);
    moved.x += m41;
    moved.y += m42;
  }
  return moved;
}

/**
 * Flies a copy of `what` over the page to the middle of `to`, as the chat does with a number that goes into its box and with
 * your words on their way from the box to Kinora. `to` may still move meanwhile, as a list scrolls or a card opens, so the
 * copy follows it. Done once it is there. The copy never stays on the page: not when `to` goes, nor when the page is too busy to draw.
 */
export function fly(what: HTMLElement, to: HTMLElement, { from, ms, ease, rise, fits, glides }: Flight): Promise<void> {
  const size = what.getBoundingClientRect();
  const copy = what.cloneNode(true) as HTMLElement;
  for (const name of ["id", "data-message", "data-chip-ref"]) copy.removeAttribute(name);
  // Outside its card it keeps the card's dark colours over a dark stage on a light page (`on-stage`).
  if (to.closest(".on-stage")) copy.classList.add("on-stage");
  Object.assign(copy.style, { position: "fixed", left: `${from.x - size.width / 2}px`, top: `${from.y - size.height / 2}px`, width: `${size.width}px`, maxWidth: "none", margin: "0", zIndex: "70", pointerEvents: "none", willChange: "transform", opacity: "1" });
  copy.setAttribute("aria-hidden", "true");
  document.body.append(copy);
  // From its first picture on, as the page may be busy until then.
  let began: number | undefined;
  return new Promise((resolve) => {
    const land = () => {
      clearTimeout(late);
      copy.remove();
      resolve();
    };
    const late = setTimeout(land, ms + LATE_MS);
    const step = (now: number) => {
      began ??= now;
      const part = Math.min(1, (now - began) / ms);
      if (!copy.isConnected) return;
      if (part === 1 || !to.isConnected) return land();
      const k = ease(part);
      const box = to.getBoundingClientRect();
      const end = middleOf(box);
      if (glides) {
        const moved = movedIn(to, glides);
        end.x -= moved.x;
        end.y -= moved.y;
      }
      const top = rise === undefined ? undefined : { x: from.x + (end.x - from.x) * 0.25, y: Math.min(from.y, end.y) - rise };
      const at = (axis: "x" | "y") => (top ? (1 - k) ** 2 * from[axis] + 2 * (1 - k) * k * top[axis] + k ** 2 * end[axis] : from[axis] + (end[axis] - from[axis]) * k);
      copy.style.transform = `translate(${at("x") - from.x}px, ${at("y") - from.y}px)${fits ? ` scale(${1 + (box.width / size.width - 1) * k})` : ""}`;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
