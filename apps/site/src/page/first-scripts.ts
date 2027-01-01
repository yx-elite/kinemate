// What a page must know before it draws its first picture: whether it is the one in the visitor's language, its look, the computer it is on, and whether
// it draws its own scrollbar. So nothing changes or moves later. Each is written into the page's head as text, and may use nothing from outside itself but
// what it is given.
import { asScript } from "../shared/as-script.ts";
import { kept, KEPT } from "../shared/kept.ts";
import { goSoftly, setLanguage } from "../shared/language/choice.ts";
import { inSite } from "../shared/language/language.ts";
import { OWN_BAR } from "../shared/window.ts";

/** The look somebody chose, and until then the one of their system. */
function setLook(kept: (name: string) => string | null, lookKey: string) {
  const own = kept(lookKey);
  if (own ? own === "dark" : matchMedia("(prefers-color-scheme: dark)").matches) document.documentElement.dataset.theme = "dark";
}
/** Which download fits. A tablet of the same maker calls itself a Mac, but has a touch screen. */
function setComputer() {
  const { userAgentData, platform, maxTouchPoints } = navigator as Navigator & { userAgentData?: { platform: string } },
    on = userAgentData?.platform ?? platform,
    mac = /^mac/i.test(on) && maxTouchPoints <= 1;
  document.documentElement.dataset.os = mac ? "mac" : /^win/i.test(on) ? "windows" : "other";
}
/** Should the page's own code never come, the browser's scrollbar comes back. */
function setBar(own: string) {
  const root = document.documentElement;
  if (!matchMedia(own).matches) return;
  root.setAttribute("data-bar", "");
  addEventListener("load", () => setTimeout(() => root.hasAttribute("data-started") || root.removeAttribute("data-bar"), 3000));
}
export const FIRST_SCRIPT = [
  asScript(setLanguage, kept, goSoftly, KEPT.language, KEPT.line, inSite("/")),
  asScript(setLook, kept, KEPT.look),
  asScript(setComputer),
  asScript(setBar, OWN_BAR),
].join(";");
