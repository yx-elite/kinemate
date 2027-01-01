// From the first screen into the film. As the page scrolls on, one comes nearer to the laptop until its screen fills the window, and a silent preview of
// the film runs there. The picture only follows the scroll, forwards and backwards. The preview lies on the screen at its full size from early on and
// ends flat in the window, so it is sharp. The whole film plays only after a click, in the player. Phones, slow computers, people who asked for less
// motion and pages without this script get the plain film section instead.
import { $, $$, afterLoad } from "../../shared/dom.ts";
import { drifts } from "../../shared/drift.ts";
import { heavy } from "../../shared/heavy.ts";
import { clamp, ease, mix, part } from "../../shared/math.ts";
import { stopOthers, stopsForOthers } from "../../shared/one-at-a-time.ts";
import { laidOn, type Point, styled } from "../../shared/perspective.ts";
import { power, savesData, slowLine } from "../../shared/power.ts";
import { onScroll, onStand } from "../../shared/scroll/follow.ts";
import { gliding, placeOf, standsStill } from "../../shared/scroll/glide.ts";
import { kindFor } from "../../shared/video/best-kind.ts";
import { canPin, narrow } from "../../shared/window.ts";
import { media } from "../../site.ts";
import { cornersAt, endOf, type Window } from "./flight.ts";
import { cornersOf, SCREEN, WIDE } from "./layout.ts";
import { sharpDesk } from "./sharp-desk.ts";

/** The share of the scroll after which the film fills the window. It stays there for the rest, and a link lands a little into it. */
const FILLS = 0.7,
  LANDS = FILLS + 0.06;
/** Up to here the page stands at its top, in px. */
const TOP = 40;
/** Between which parts of the way the film comes over the app on the laptop. */
const FILM_COMES = [0.05, 0.22] as const;

/** The silent preview, which runs while it can be seen. */
function previewIn(video: HTMLVideoElement) {
  let comes = false,
    wants = false;
  const me = {
    /** Gets the best file this browser plays with its video chip, in the size of this screen. */
    load() {
      if (comes || savesData()) return;
      comes = true;
      const width = innerWidth * devicePixelRatio > 2000 && !slowLine() ? 2560 : 1920;
      void kindFor(width).then((kind) => {
        video.preload = "auto";
        video.src = media(`film/preview-${width}-${kind}.mp4`);
        if (wants) void video.play().catch(() => undefined);
      });
    },
    play() {
      if (wants || savesData()) return;
      wants = true;
      stopOthers(me);
      me.load();
      void video.play().catch(() => {
        wants = false;
      });
    },
    stop() {
      if (!wants) return;
      wants = false;
      video.pause();
    },
  };
  stopsForOthers(me);
  video.addEventListener("playing", () => video.setAttribute("data-on", ""));
  return me;
}

/** Gives back how far down the page goes on after the first screen: the film as large as the window, or its own section. */
export function startZoom(box: HTMLElement) {
  const root = document.documentElement,
    pin = $(".first-pin", box),
    desk = $(".desk", box),
    app = $(".screen", desk),
    words = $(".hero-words", box),
    cinema = $(".cinema", box),
    ground = $(".cinema-ground", cinema),
    foot = $(".cinema-foot", box),
    preview = previewIn($<HTMLVideoElement>("video", cinema)),
    drift = drifts(desk, -7, -5);
  let on = false,
    last = -1,
    sharp: ReturnType<typeof sharpDesk>;
  const long = () => box.offsetHeight - pin.clientHeight;

  const draw = onScroll(() => {
    if (!on) return;
    const { top, bottom } = box.getBoundingClientRect(),
      [width, height] = [pin.clientWidth, pin.clientHeight],
      p = clamp(-top / (long() * FILLS)),
      place = { x: desk.offsetLeft, y: desk.offsetTop, scale: desk.clientWidth / WIDE.width };
    return () => lays(p, bottom, { width, height }, place);
  });
  function lays(p: number, bottom: number, { width, height }: Window, { x, y, scale }: { x: number; y: number; scale: number }) {
    // While the page glides somewhere else, nothing starts.
    if (!gliding() && p > 0.06 && bottom > height * 0.3 && !document.querySelector("dialog[open]")) preview.play();
    else preview.stop();
    // While the film fills the window, the bar over it is clear and its words are light.
    shines(p > 0.9 && bottom > 64 && root.dataset.opening !== "");
    if (p === last) return;
    last = p;

    // As the film comes nearer the mouse no longer moves the desk.
    drift.by(1 - part(p, 0, 0.2));
    const start = cornersOf(WIDE, scale).map(([a, b]): Point => [a + x, b + y]),
      end = endOf({ width, height }),
      now = cornersAt(mix(p, ease(p), 0.6), start, end),
      lay = (corners: Point[]) =>
        laidOn(
          corners.map(([a, b]) => [a - x, b - y]),
          SCREEN.width,
          SCREEN.height,
        );
    const desks = lay(now).multiply(lay(start).inverse());
    desk.style.transform = p ? styled(desks) : "translate(0, 0)";
    if (p === 1) sharp?.hide();
    else if (p || sharp?.isShown()) sharp?.show(desks, x, y, scale);
    // Gone by its opacity: each element in there would take part in a visibility, and Safari draws it all anew on the way back.
    desk.style.opacity = p === 1 ? "0" : "";
    const lies = part(p, ...FILM_COMES);
    Object.assign(cinema.style, {
      transform:
        p === 1
          ? `translate(${Math.round(end.middle[0] - end.wide / 2)}px, ${Math.round(end.middle[1] - end.tall / 2)}px)`
          : styled(laidOn(now, end.wide, end.tall)),
      opacity: String(lies),
      visibility: lies ? "visible" : "hidden",
    });
    ground.style.opacity = String(part(p, 0.72, 1));
    // The film lies on the app now. Its glass, as wide as the window, would still be drawn.
    app.style.opacity = lies === 1 ? "0" : "";
    Object.assign(words.style, {
      opacity: String(1 - part(p, 0.01, 0.17)),
      transform: `translate(${(-p * width * 0.42).toFixed(1)}px, 0)`,
    });
    foot.toggleAttribute("data-on", p > 0.93);
  }
  /** What nobody sees takes no press and no key. Written as the page stands, since it reaches every element in there. So does the way back from the sharp
      desk to its own pictures, which are drawn anew for it. */
  function shuts() {
    if (!on) return;
    if (!last) sharp?.hide();
    desk.inert = last > 0.12;
    words.inert = last > 0.17;
    foot.inert = last <= 0.93;
  }
  onStand(shuts);
  /** What lies over the film as it fills the window is light in both looks. */
  let over = false;
  function shines(next: boolean) {
    if (next === over) return;
    over = next;
    for (const el of $$(".top, .corner, .page-bar")) el.toggleAttribute("data-over", over);
  }
  /** Chooses between the zoom and the plain section for this window. */
  function pick() {
    // A computer that turned out slow keeps the zoom while somebody is further down. The plain section is shorter, so all below would jump.
    const next = canPin() && (power() === "strong" || (on && scrollY > TOP));
    if (next !== on) {
      on = next;
      root.toggleAttribute("data-zoom", on);
      if (!on) {
        shines(false);
        sharp?.hide();
        preview.stop();
        for (const el of [desk, words, cinema]) el.removeAttribute("style");
        app.style.opacity = "";
        desk.inert = words.inert = false;
      }
    }
    if (on) {
      const { wide, tall } = endOf({ width: pin.clientWidth, height: pin.clientHeight });
      Object.assign(cinema.style, { width: `${wide}px`, height: `${tall}px` });
      ground.style.setProperty("--over", `${Math.round(Math.max(0, pin.clientHeight - tall) * 0.8)}px`);
    }
    last = -1;
    draw();
    shuts();
  }
  standsStill({ el: box, long: () => (on ? long() : 0), first: () => long() * LANDS, counts: 0.35 });
  new ResizeObserver(pick).observe(pin);
  narrow.addEventListener("change", pick);
  // At once, so they are there before somebody scrolls.
  afterLoad(() => heavy(box, { near: () => on && !slowLine() && preview.load() }), 600);
  afterLoad(() => {
    if (on && !savesData()) sharp = sharpDesk(pin, desk);
    if (sharp) drift.with(sharp.canvas);
  });
  // A computer that turned out slow in its first second gets the plain section.
  afterLoad(() => scrollY <= TOP && pick(), 1600);
  document.addEventListener("visibilitychange", () => (document.hidden ? preview.stop() : draw()));
  pick();
  return () => (on ? long() * LANDS : (placeOf("film") ?? innerHeight));
}
