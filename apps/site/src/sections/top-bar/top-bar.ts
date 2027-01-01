import { $ } from "../../shared/dom.ts";
import { onScroll } from "../../shared/scroll/follow.ts";

const MOVED = 6;
/** The bar gets its glass once the page moved under it. */
export function startTopBar() {
  const bar = $(".top");
  onScroll(() => {
    const moved = scrollY > MOVED;
    return () => bar.toggleAttribute("data-moved", moved);
  })();
}
