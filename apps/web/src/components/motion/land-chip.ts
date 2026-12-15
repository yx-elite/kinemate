/** How long a number takes to drop from its part into the chat's box. */
const DROP_MS = 620;
/** How high the number rises over the higher of its two ends before it drops, in pixels. */
const RISE = 56;
/** How long to wait for the pin and the chip to show, before the chip only pops: a drop that starts late looks like a second one. */
const WAIT_MS = 300;

const shown = (element: Element | null): element is HTMLElement => element instanceof HTMLElement && getComputedStyle(element).visibility === "visible" && element.getBoundingClientRect().width > 0;
const middleOf = (rect: DOMRect) => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
/** Slow at both ends, like the panels' glide. */
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * Drops the number of a thing just added to the chat from its pin in 3D into its chip above the chat's
 * box, on a short arc, wherever that box stands: the card's or the dock's. The box may still move or
 * open wide on the way, so the number follows the chip as it goes. The chip shows once the number
 * lands, with a small pop. With no pin in sight, the chip only pops. Transform and opacity only.
 */
export function landChip(n: number, still: boolean) {
  const asked = performance.now();
  const look = (now: number) => {
    const late = now - asked >= WAIT_MS;
    const chip = document.querySelector<HTMLElement>(`[data-chip-ref="${n}"]`);
    const pin = document.querySelector(`[data-pin="${n}"] [data-pin-head]`);
    if (chip && (shown(pin) || late || still)) return start(chip, shown(pin) ? pin : null);
    if (now - asked < 2 * WAIT_MS) requestAnimationFrame(look);
  };
  const start = (chip: HTMLElement, pin: HTMLElement | null) => {
    const pop = () => !still && chip.animate([{ transform: "scale(0.6)", opacity: 0 }, { transform: "scale(1.08)", opacity: 1, offset: 0.6 }, { transform: "scale(1)", opacity: 1 }], { duration: 260, easing: "ease-out" });
    const badge = chip.querySelector<HTMLElement>("[data-ref-badge]");
    if (!pin || !badge || still) return void pop();
    const from = middleOf(pin.getBoundingClientRect());
    const ghost = pin.cloneNode(true) as HTMLElement;
    const size = pin.getBoundingClientRect().width;
    Object.assign(ghost.style, { position: "fixed", left: `${from.x - size / 2}px`, top: `${from.y - size / 2}px`, zIndex: "70", pointerEvents: "none", willChange: "transform", margin: "0" });
    ghost.setAttribute("aria-hidden", "true");
    document.body.append(ghost);
    chip.style.opacity = "0";
    const began = performance.now();
    const fly = (now: number) => {
      const t = Math.min(1, (now - began) / DROP_MS);
      const k = ease(t);
      // The chip may still move, as the box opens: aim at where it stands now.
      const to = middleOf(badge.getBoundingClientRect());
      const rise = { x: from.x + (to.x - from.x) * 0.25, y: Math.min(from.y, to.y) - RISE };
      const x = (1 - k) ** 2 * from.x + 2 * (1 - k) * k * rise.x + k ** 2 * to.x;
      const y = (1 - k) ** 2 * from.y + 2 * (1 - k) * k * rise.y + k ** 2 * to.y;
      const scale = 1 + (badge.getBoundingClientRect().width / size - 1) * k;
      ghost.style.transform = `translate(${x - from.x}px, ${y - from.y}px) scale(${scale})`;
      if (t < 1) return void requestAnimationFrame(fly);
      ghost.remove();
      chip.style.opacity = "";
      chip.animate([{ transform: "scale(1)" }, { transform: "scale(1.06)", offset: 0.4 }, { transform: "scale(1)" }], { duration: 220, easing: "ease-out" });
    };
    requestAnimationFrame(fly);
  };
  requestAnimationFrame(look);
}
