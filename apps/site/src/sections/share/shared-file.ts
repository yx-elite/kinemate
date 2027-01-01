// The real shared file, in the place of the film. It turns and plays without a line to anywhere, and it may fill the screen.
//
// Full screen, by our button or the file's own: the window then grows to the whole screen, and every section above grows with it, which would move this one
// out of sight. So the page keeps the section where it was. On a phone the small window has no room for the file's own buttons, so there it fills the screen
// from the start, and its X closes it.
import { $, h } from "../../shared/dom.ts";
import { stopOthers, stopsForOthers } from "../../shared/one-at-a-time.ts";
import { power } from "../../shared/power.ts";
import { smallScreen } from "../../shared/window.ts";
import { media } from "../../site.ts";
import type { Later } from "./words.ts";

/** The file draws its first picture in this time after it loaded, in ms. Until then the film stands. */
const DRAWS = 700;

/** `opens` is called as the file opens, and `closed` once it is gone. */
export function sharedFile(box: HTMLElement, words: Later, opens: () => void, closed: () => void) {
  const root = document.documentElement,
    stage = $(".share-stage", box),
    pane = $(".share-window", box),
    bar = $(".share-top", pane),
    inside = $(".share-in", pane),
    open = $<HTMLButtonElement>(".share-open", box),
    close = $<HTMLButtonElement>(".share-close", box),
    big = $<HTMLButtonElement>(".share-big", box),
    note = $(".share-note", box);
  let page: HTMLIFrameElement | undefined,
    /** Where the section stood: in the page, and in the window. */
    inPage = 0,
    inWindow = 0,
    /** The file fills the window without the browser's own full screen. */
    fills = false;
  const inFullScreen = () => stage.contains(document.fullscreenElement),
    isBig = () => fills || inFullScreen(),
    place = () => Math.round(box.getBoundingClientRect().top + scrollY);

  function remember() {
    inPage = place();
    inWindow = box.getBoundingClientRect().top;
  }
  /** Puts the section back where it was, after the window changed its size. */
  function keep() {
    if (!page) return;
    if (place() !== inPage) {
      scrollTo({ top: scrollY + box.getBoundingClientRect().top - inWindow, behavior: "instant" });
      inPage = place();
    }
    draw();
  }
  /** The file, and how much of its top lies under the bar: its own buttons stand below that (docs/share.md). In full screen nothing does. */
  const address = (full: boolean) =>
    `${media("share/palletizing-cell.html")}#top=${full ? 0 : Math.max(0, bar.offsetTop + bar.offsetHeight - inside.offsetTop)}`;
  /** The two buttons over the file, and what they say. */
  function draw() {
    const on = fills || document.fullscreenElement === pane,
      says = on ? words.leaveFullScreen : words.fullScreen,
      onlyClose = fills && smallScreen.matches;
    if (on !== pane.hasAttribute("data-full")) {
      pane.toggleAttribute("data-full", on);
      // The file may lie on another address, so this is all the page tells it.
      page?.contentWindow?.location.replace(address(on));
    }
    $("span", big).textContent = says;
    big.setAttribute("aria-label", says);
    close.hidden = !page || (on && !onlyClose);
    big.hidden = !page || onlyClose;
  }
  /** Where the browser has no full screen for a page, such as on an iPhone, the file fills the window instead. The rest of the page waits. */
  function fill(yes: boolean) {
    if (yes === fills) return;
    fills = yes;
    root.toggleAttribute("data-share-full", yes);
    for (let one: Element = pane; one !== document.body; one = one.parentElement!)
      for (const other of one.parentElement!.children) if (other !== one) other.toggleAttribute("inert", yes);
    draw();
  }
  function shrink() {
    fill(false);
    if (inFullScreen()) void document.exitFullscreen().catch(() => undefined);
  }
  async function grow() {
    if (isBig()) return shrink();
    remember();
    if (document.fullscreenEnabled) await pane.requestFullscreen().catch(() => fill(!!page));
    else fill(true);
  }

  function shut() {
    if (!page) return;
    shrink();
    pane.removeAttribute("data-file");
    page.remove();
    page = undefined;
    draw();
    open.disabled = false;
    note.textContent = words.size;
    closed();
  }
  function shutByHand() {
    shut();
    open.focus({ preventScroll: true });
  }
  const me = {
    /** Out of sight the file closes, but not while it fills the screen. */
    stop: () => {
      if (!isBig()) shut();
    },
  };
  const escape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !fills) return;
    if (smallScreen.matches) return shutByHand();
    fill(false);
    big.focus({ preventScroll: true });
  };
  function show() {
    if (page) return;
    if (power() === "none") {
      note.textContent = words.cannot;
      return;
    }
    const mine = h("iframe", { src: address(false), title: words.fileTitle, allow: "fullscreen" });
    page = mine;
    stopOthers(me);
    remember();
    opens();
    open.disabled = true;
    note.textContent = words.opening;
    draw();
    mine.addEventListener("load", () =>
      setTimeout(() => {
        if (mine !== page) return;
        // The keys of a file on another address never reach the page.
        mine.contentDocument?.defaultView?.addEventListener("keydown", escape);
        mine.setAttribute("data-on", "");
        note.textContent = words.opened;
      }, DRAWS),
    );
    pane.setAttribute("data-file", "");
    inside.append(mine);
    if (smallScreen.matches) fill(true);
  }

  stopsForOthers(me);
  open.addEventListener("click", show);
  close.addEventListener("click", shutByHand);
  big.addEventListener("click", () => void grow());
  addEventListener("keydown", escape);
  addEventListener("scroll", () => page && !isBig() && place() === inPage && remember(), { passive: true });
  addEventListener("resize", keep);
  document.addEventListener("fullscreenchange", keep);
  return { isOpen: () => !!page, leave: me.stop };
}
