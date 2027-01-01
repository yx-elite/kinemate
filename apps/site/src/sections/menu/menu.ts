// The menu in the top bar. One panel for the three words: it opens on pointing, with a little patience, on a click and with the keyboard. From one word
// to the next its glass takes its new size, and what is on it changes softly. It closes as the page scrolls. On a phone it is one list.
// The languages have a small menu of their own beside them.
import { $, $$ } from "../../shared/dom.ts";
import { markIn } from "../../shared/mark/mark.ts";
import { calm } from "../../shared/window.ts";

/** How long the pointer waits on a word before the panel comes, before it changes to the next word (longer while the pointer goes down, and may
    only cross that word), and before the panel goes, in ms. */
const WAITS = { comes: 110, changes: 70, crosses: 260, goes: 280 };
/** As long as the styles take to close them, in ms. */
const SHUTS = { panel: 240, drop: 200 };
/** A click so soon after the panel opened by pointing means "open", in ms. */
const JUST_OPENED = 350;
/** How far the page may scroll under the open menu, in pixels. */
const SCROLLS = 6;

/** Calls `go` after `ms`, in place of what was waiting. */
function timer() {
  let id = 0;
  const stop = () => clearTimeout(id);
  return {
    stop,
    wait(ms: number, go: () => void) {
      stop();
      id = window.setTimeout(go, ms);
    },
  };
}
const byMouse = (event: PointerEvent) => event.pointerType === "mouse";
const goTo = (el: HTMLElement | undefined) => el?.focus({ preventScroll: true });
/** Up and down go from link to link, and from the first one back to what opened them. Says whether it was one of these keys. */
function walked({ key }: KeyboardEvent, links: HTMLElement[], from: HTMLElement) {
  const at = links.indexOf(document.activeElement as HTMLElement);
  if (key === "ArrowDown") goTo(links[(at + 1) % links.length]);
  else if (key === "ArrowUp") goTo(at > 0 ? links[at - 1] : from);
  else return false;
  return true;
}

/** One mark glides to the link under the pointer, or under the keyboard. */
function marks(part: HTMLElement) {
  const to = markIn(part);
  for (const link of $$("a", part)) {
    link.addEventListener("pointerenter", () => to(link));
    link.addEventListener("focus", () => link.matches(":focus-visible") && to(link));
  }
  part.addEventListener("pointerleave", () => to());
}
/** What a box opens under ends where it does: as far from the window's right side. */
const fromRight = (el: Element) => `${document.documentElement.clientWidth - el.getBoundingClientRect().right}px`;

/** Called with what opens. */
type Opens = (box: HTMLElement) => void;
/** The panel for the three words. */
function startPanel(opens: Opens) {
  const box = $(".menu"),
    glass = $(".menu-glass", box),
    words = $$<HTMLButtonElement>(".menu-words button"),
    parts = $$(".menu-part", box),
    links = parts.map((part) => $$<HTMLAnchorElement>("a", part)),
    pointing = timer(),
    shutting = timer();
  let on = -1,
    openedAt = 0;

  for (const part of parts) marks(part);

  /** The glass takes the size of what is on it. Every menu ends where the page's column does. */
  function place(i: number) {
    const { offsetWidth: wide, offsetHeight: high } = parts[i];
    box.style.right = fromRight($(".top .tap"));
    Object.assign(glass.style, { width: `${wide}px`, height: `${high}px` });
  }
  function open(i: number) {
    pointing.stop();
    if (i === on) return;
    const first = on < 0;
    on = i;
    shutting.stop();
    box.hidden = false;
    for (const image of $$<HTMLImageElement>("img", parts[i])) image.loading = "eager";
    // The panel comes down where it is. Only from one word to the next does it glide.
    box.toggleAttribute("data-still", first);
    place(i);
    if (first) {
      void box.offsetWidth;
      openedAt = performance.now();
      opens(box);
    }
    parts.forEach((part, n) => {
      part.toggleAttribute("data-on", n === i);
      part.toggleAttribute("data-past", n < i);
      part.inert = n !== i;
    });
    words.forEach((word, n) => word.setAttribute("aria-expanded", String(n === i)));
    box.setAttribute("data-open", "");
    requestAnimationFrame(() => box.removeAttribute("data-still"));
  }
  function shut() {
    pointing.stop();
    if (on < 0) return;
    on = -1;
    box.removeAttribute("data-open");
    for (const word of words) word.setAttribute("aria-expanded", "false");
    for (const part of parts) part.inert = true;
    shutting.wait(calm ? 0 : SHUTS.panel, () => {
      box.hidden = true;
      for (const part of parts) part.removeAttribute("data-on");
    });
  }

  words.forEach((word, i) => {
    word.addEventListener("pointerenter", (event) => {
      if (byMouse(event)) pointing.wait(on < 0 ? WAITS.comes : WAITS.changes, () => open(i));
    });
    word.addEventListener("pointermove", (event) => {
      const goesDown = event.movementY > Math.abs(event.movementX) * 0.4;
      if (byMouse(event) && on >= 0 && on !== i && goesDown) pointing.wait(WAITS.crosses, () => open(i));
    });
    word.addEventListener("click", (event) => {
      const byKey = !event.detail;
      if (on === i && (byKey || performance.now() - openedAt > JUST_OPENED)) return shut();
      open(i);
      if (byKey) goTo(links[i][0]);
    });
    word.addEventListener("keydown", (event) => {
      const way = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (way) {
        const next = (i + way + words.length) % words.length;
        goTo(words[next]);
        if (on >= 0) open(next);
      } else if (event.key === "ArrowDown") {
        open(i);
        goTo(links[i][0]);
      } else if (event.key === "Tab" && !event.shiftKey && on === i) goTo(links[i][0]);
      else return;
      event.preventDefault();
    });
  });
  for (const area of [$(".menu-words"), box])
    area.addEventListener("pointerleave", (event) => {
      if (byMouse(event)) pointing.wait(WAITS.goes, shut);
    });
  box.addEventListener("pointerenter", pointing.stop);
  // Left and right go to the next word. Tab walks on into the page.
  box.addEventListener("keydown", (event) => {
    const i = on,
      list = links[i],
      at = list.indexOf(document.activeElement as HTMLAnchorElement);
    if (walked(event, list, words[i])) return event.preventDefault();
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      const next = (i + (event.key === "ArrowRight" ? 1 : -1) + words.length) % words.length;
      open(next);
      goTo(links[next][0]);
    } else if (event.key === "Tab" && event.shiftKey && at === 0) goTo(words[i]);
    else if (event.key === "Tab" && !event.shiftKey && at === list.length - 1) {
      shut();
      goTo(words[i + 1] ?? $(".language-tap"));
    } else return;
    event.preventDefault();
  });
  return {
    box,
    tap: $(".menu-words"),
    isOpen: () => on >= 0,
    shut,
    /** The keyboard goes back to where it came from. */
    goBack: () => {
      if (box.contains(document.activeElement)) goTo(words[on]);
    },
  };
}

/** A box that one button opens. */
function startDrop(tap: HTMLElement, box: HTMLElement, opens: Opens) {
  const name = tap.getAttribute("aria-label")!,
    shutting = timer(),
    isOpen = () => box.hasAttribute("data-open");
  function turn(open: boolean) {
    tap.setAttribute("aria-expanded", String(open));
    tap.setAttribute("aria-label", (open && tap.dataset.close) || name);
    box.inert = !open;
  }
  function open() {
    shutting.stop();
    box.hidden = false;
    void box.offsetWidth;
    box.setAttribute("data-open", "");
    turn(true);
    opens(box);
  }
  function shut() {
    if (!isOpen()) return;
    box.removeAttribute("data-open");
    shutting.wait(calm ? 0 : SHUTS.drop, () => {
      box.hidden = true;
    });
    turn(false);
  }
  tap.addEventListener("click", () => (isOpen() ? shut() : open()));
  return { box, tap, isOpen, open, shut, goBack: () => goTo(tap) };
}
/** The languages, under their icon and in line with its right edge. */
function startLanguages(opens: Opens) {
  const tap = $(".language-tap"),
    box = $(".language-menu"),
    links = $$("a", box),
    drop = startDrop(tap, box, (box) => {
      box.style.right = fromRight(tap);
      opens(box);
    });
  marks(box);
  tap.addEventListener("click", (event) => {
    // A click with no pointer is one of the keyboard.
    if (!event.detail && drop.isOpen()) goTo(links[0]);
  });
  for (const el of [tap, box])
    el.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" && !drop.isOpen()) drop.open();
      if (!drop.isOpen()) return;
      if (walked(event, links, tap)) event.preventDefault();
      // From the icon the browser itself goes on to what comes before or after it.
      else if (event.key === "Tab") {
        drop.goBack();
        drop.shut();
      }
    });
  return drop;
}

export function startMenu() {
  let from = 0;
  const opens: Opens = (box) => {
      from = scrollY;
      for (const one of all) if (one.box !== box) one.shut();
    },
    all = [startPanel(opens), startLanguages(opens), startDrop($(".menu-tap"), $(".menu-list"), opens)],
    opened = () => all.find((one) => one.isOpen());
  for (const { box, shut } of all)
    box.addEventListener("click", (event) => {
      if ((event.target as Element).closest("a")) shut();
    });
  addEventListener("keydown", (event) => {
    const one = event.key === "Escape" && opened();
    if (!one) return;
    one.goBack();
    one.shut();
  });
  addEventListener("scroll", () => Math.abs(scrollY - from) >= SCROLLS && opened()?.shut(), { passive: true });
  addEventListener("pointerdown", (event) => {
    const one = opened(),
      at = event.target as Node;
    if (one && !one.box.contains(at) && !one.tap.contains(at)) one.shut();
  });
  addEventListener("resize", () => opened()?.shut());
}
