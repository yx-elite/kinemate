// The way between two moments. The pictures of the first two steps stand in the middle of the cycle, and the cycle begins at 0 s. So the machine runs
// that way back in its clip, and then the sharp picture of 0 s lies there. Scrolled back up, it goes the same way again.
import { frame } from "../../shared/dom.ts";
import { clamp, ease } from "../../shared/math.ts";
import { seek } from "../../shared/video/video.ts";
import type { runLayers } from "./layers.ts";

/** The moment the pictures show, in seconds, and how long the way takes, in ms. */
const MIDDLE = 1.6,
  LONG = 550;
type Stage = {
  layers: ReturnType<typeof runLayers>;
  clip: () => Promise<HTMLVideoElement>;
  /** Done when the clip that ran before is gone. */
  left: () => Promise<unknown>;
  /** Whether nothing else shows the machine now. */
  free: () => boolean;
  /** Shows the clip, which stands at `now`. */
  shows: (clip: HTMLVideoElement, now: number) => void;
  /** The pictures have the place again. */
  ends: (clip: HTMLVideoElement) => void;
};

export function wayHome({ layers, clip, left, free, shows, ends }: Stage) {
  let home = false,
    /** How far it is: 0 in the middle, 1 at 0 s. */
    at = 0,
    runs = false;
  const there = () => at === Number(home);
  async function run() {
    if (runs || there()) return;
    runs = true;
    await Promise.all([left(), layers.uncover()]);
    const one = await clip().catch(() => undefined);
    let last = performance.now();
    while (!there()) {
      const now = await frame(),
        by = clamp(now - last, 0, 50) / LONG;
      last = now;
      at = one ? clamp(at + (home ? by : -by)) : Number(home);
      if (one) {
        const time = MIDDLE * (1 - ease(at));
        await seek(one, time);
        if (free()) shows(one, time);
      }
      layers.start(at === 1, false);
    }
    // The picture lies under the clip, so it takes its place without being seen.
    if (one) await frame();
    layers.start(at === 1);
    if (one) ends(one);
    if (at === 1) layers.cover(true);
    runs = false;
    void run();
  }
  return {
    /** True once the machine stands at 0 s. */
    isThere: () => at === 1,
    /** `seen` is false when the page went past in one go. Then nothing loads for the way, and the machine is simply there. */
    go(to: boolean, seen: boolean) {
      if (to === home) return;
      home = to;
      if (seen || runs) return void run();
      at = Number(home);
      layers.start(home);
      layers.cover(home);
    },
  };
}
