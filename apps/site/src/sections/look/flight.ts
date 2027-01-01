// The camera's flight round the machine, as one clip whose pictures can all be reached at once. Until it is loaded, a picture of each look stands there, and
// they alone change. From the first flight on the clip stays, also at rest: so nothing ever changes places with something that looks almost the same. The
// machine's shape is a clip of its own, so the big number stands behind the machine on the whole way.
import { $$ } from "../../shared/dom.ts";
import { isShown, lookNow, onLook } from "../../shared/look/theme.ts";
import { clipsOf, swap, seek } from "../../shared/video/video.ts";
import { media } from "../../site.ts";
import { changing } from "./change.ts";

const FPS = 60,
  /** How many pictures the clip has from look to look. Its camera goes evenly, and how fast the scroll takes it along is the scene's matter. */
  EACH = 120,
  /** From this look on the number is gone, and the shape's clip ends. */
  SHAPED = 2;
const timeOf = (step: number) => (step * EACH + 0.5) / FPS;

/** `shows` hears which look the picture shows, so its name never changes before it. */
export function runFlight(frame: HTMLElement, shape: HTMLElement, shows: (step: number) => void) {
  const stills = changing($$(".look-still", frame), (next) => video || shows(next)),
    lay = shape.parentElement!,
    clips = clipsOf(frame, { loop: false }),
    shapes = clipsOf(shape, { loop: false }),
    load = (look = lookNow()) => clips.get(media(`look/flight-${look}-${innerWidth * devicePixelRatio > 2100 ? 2880 : 1920}.mp4`)),
    /** A window with no number needs no shape. */
    loadShape = async () => (isShown(lay) ? shapes.get(media("look/shape.mp4")) : undefined);
  let video: HTMLVideoElement | undefined,
    cut: HTMLVideoElement | undefined,
    seen = 0,
    moving = false,
    comes = false;
  const seekTo = (step: number, one?: HTMLVideoElement, own?: HTMLVideoElement) =>
    Promise.all([one && seek(one, timeOf(step)), own && step <= SHAPED && seek(own, timeOf(step))]);

  /** One search at a time, always for the newest place. */
  async function follow() {
    if (moving) return;
    moving = true;
    for (let at = -1; at !== seen;) {
      at = seen;
      await seekTo(at, video, cut);
    }
    moving = false;
  }
  function show(step: number) {
    seen = step;
    if (!video) return void stills.to(Math.round(step));
    if (step !== stills.now) video.toggleAttribute("data-on", true);
    shows(step);
    void follow();
  }
  /** The clip of a look, at the place of now. The first time the machine's shape comes with it. */
  async function ready(look = lookNow()) {
    // One after the other: a browser stops for a moment for each new clip.
    const one = await load(look).catch(() => undefined),
      own = await loadShape().catch(() => undefined);
    await seekTo(Math.min(seen, SHAPED), undefined, own);
    await seekTo(seen, one);
    cut = own;
    cut?.setAttribute("data-on", "");
    lay.toggleAttribute("data-on", !!cut);
    return one;
  }
  onLook(async (next) => {
    if (!comes) return;
    const one = await ready(next);
    return () => {
      const old = video;
      video = one;
      if (one && old?.hasAttribute("data-on")) swap(old, one);
      show(seen);
    };
  });
  return {
    show,
    /** Gets the clips there. */
    async load() {
      comes = true;
      const look = lookNow(),
        one = await ready(look);
      if (look !== lookNow()) return;
      video = one;
      show(seen);
    },
    /** Gives them back. The pictures alone change then. */
    forget() {
      comes = false;
      video = cut = undefined;
      lay.toggleAttribute("data-on", false);
      for (const all of [clips, shapes]) all.forget();
      show(seen);
    },
  };
}
