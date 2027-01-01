import "./mark.css";
import { h } from "../dom.ts";

/** A soft mark behind the things in `group`. What comes back sends it to one of them, or away. It glides, but for its first place and a new size of the group. */
export function markIn(group: HTMLElement) {
  const mark = h("i", { class: "mark", "aria-hidden": "true" });
  let on: HTMLElement | undefined;
  group.prepend(mark);
  function lay(glides: boolean) {
    if (!on) return;
    const from = group.getBoundingClientRect(),
      // The group may itself be drawn larger or smaller, as on its way in.
      scale = group.offsetWidth / from.width || 1,
      { left, top } = on.getBoundingClientRect();
    if (!glides) mark.style.transition = "none";
    Object.assign(mark.style, {
      width: `${on.offsetWidth}px`,
      height: `${on.offsetHeight}px`,
      borderRadius: getComputedStyle(on).borderRadius,
      transform: `translate(${((left - from.left) * scale - group.clientLeft).toFixed(1)}px, ${((top - from.top) * scale - group.clientTop).toFixed(1)}px)`,
    });
    if (glides) return;
    void mark.offsetWidth;
    mark.style.transition = "";
  }
  const sizes = new ResizeObserver(() => lay(false));
  sizes.observe(group);
  for (const one of group.children) if (one !== mark) sizes.observe(one);
  return (to?: HTMLElement) => {
    const glides = !!on;
    on = to;
    mark.toggleAttribute("data-on", !!to);
    lay(glides);
  };
}
