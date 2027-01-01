// What is heavy on the page: films, large pictures and drawings. This one place decides about them, and no section has rules of its own. Near: it comes, and
// its first picture is ready. In sight: it plays. Far: it rests, but stays ready. Where memory is short it is given back, and comes again when it is near.
import { $$, frame, wait } from "./dom.ts";
import { changes, onLook, unpack } from "./look/theme.ts";
import { power } from "./power.ts";
import { gliding, landed } from "./scroll/glide.ts";
import { chromium, phone } from "./window.ts";

/** From how far away it is near, both ways. */
const NEAR = "150% 0px",
  /** From how far away on it is given back. So what stands beside the section in sight keeps its own. */
  FAR = "300% 0px";

/** Runs `go` each time `el` comes near. What the page only glides over doesn't count. */
function eachNear(el: Element, go: () => void) {
  const watch = new IntersectionObserver(
    ([{ isIntersecting }]) => {
      if (!isIntersecting) return;
      if (!gliding()) return go();
      watch.unobserve(el);
      landed(() => watch.observe(el));
    },
    { rootMargin: NEAR },
  );
  watch.observe(el);
}
type Heavy = {
  /** Gets its files and has them ready. Called once, and again after `far`. */
  near?: () => unknown;
  /** Hears how much of it is in sight, from 0 to 1, in steps of a twentieth. */
  sees?: (share: number) => void;
  /** Gives its memory back. Only on a weak computer and on a phone: elsewhere it would only be thrown away and made again. */
  far?: () => void;
};
export function heavy(el: Element, { near, sees, far }: Heavy) {
  let comes = false;
  if (near)
    eachNear(el, () => {
      if (comes) return;
      comes = true;
      near();
    });
  if (far)
    new IntersectionObserver(
      ([{ isIntersecting }]) => {
        if (isIntersecting || !comes || (power() === "strong" && !phone.matches)) return;
        comes = false;
        far();
      },
      { rootMargin: FAR },
    ).observe(el);
  if (sees)
    new IntersectionObserver(([{ intersectionRatio }]) => sees(Math.round(intersectionRatio * 100) / 100), {
      threshold: Array.from({ length: 21 }, (_, i) => i / 20),
    }).observe(el);
}

// All of it in one moment would stop the page, so it is made ready one piece after the other, and none of it while the page flies past.
/** As fast as this the page only flies past, in window heights a second, as on the way of a link. Nobody scrolls so fast by hand for long, and what waited
    would come too late: in the moment it is in sight. */
const FAST = 8,
  /** What waits for a slower page is done after this time all the same, in ms. */
  PATIENCE = 2500,
  /** How soon a film looks again whether it may come, in ms. */
  AGAIN = 120;
async function slow() {
  const ends = performance.now() + PATIENCE;
  for (let y = scrollY, last = performance.now(); last < ends;) {
    await frame();
    await frame();
    const now = performance.now(),
      speed = (Math.abs(scrollY - y) / innerHeight / (now - last)) * 1000;
    if (speed < FAST) return;
    y = scrollY;
    last = now;
  }
}
/** How much of the window `el` takes. */
function takes(el: Element) {
  const { top, bottom } = el.getBoundingClientRect();
  return (Math.min(bottom, innerHeight) - Math.max(top, 0)) / innerHeight;
}
const plays = () => $$<HTMLVideoElement>("video").some((one) => !one.paused && takes(one) > 0);

type Job = { work: () => Promise<unknown>; /** A film's section. */ of?: Element };
const jobs: Job[] = [];
let busy = false;
async function works() {
  if (busy) return;
  busy = true;
  while (jobs.length) {
    await slow();
    // The film of the section that somebody looks at goes first. A new film makes the one that plays stop for a moment, so every other one waits until
    // that one is out of sight.
    const free = changes() || !plays(),
      looked = jobs.findIndex(({ of }) => of && takes(of) > 0.5),
      next = looked < 0 ? jobs.findIndex(({ of }) => !of || free) : looked;
    if (next < 0) await wait(AGAIN);
    else await jobs.splice(next, 1)[0].work();
  }
  busy = false;
}
/** Does heavy `work` when its turn comes. */
export const inTurn = <Made>(work: () => Promise<Made>, of?: Element) =>
  new Promise<Made>((done, fails) => {
    jobs.push({ of, work: () => work().then(done, fails) });
    void works();
  });

/** Loads the pictures of a section and unpacks them, one after the other, each time it comes near. Left to itself, a browser loads them a little late and
    unpacks all of them in the moment they come in sight. And Safari forgets them while they are away, so they are unpacked again on the way back. Chromium
    keeps them, so there the first time is enough. */
export function picturesNear(section: HTMLElement) {
  const done = new WeakSet<HTMLImageElement>(),
    ready = () => {
      // One that isn't laid out, such as that of the other look, has no place at all.
      for (const image of $$<HTMLImageElement>("img", section).filter((one) => one.getClientRects().length && !done.has(one))) {
        if (chromium) {
          image.loading = "eager";
          done.add(image);
        }
        void inTurn(() => unpack([image]));
      }
    };
  eachNear(section, ready);
  // Those of the other look, for where somebody scrolls next.
  onLook(
    async () => () =>
      requestAnimationFrame(() => {
        const { top, bottom } = section.getBoundingClientRect();
        if (top < 2 * innerHeight && bottom > -innerHeight) ready();
      }),
  );
}
