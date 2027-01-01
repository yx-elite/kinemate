// On a phone the steps stand under one another, and at the last one the machine runs while it is in sight.
import { heavy } from "../../shared/heavy.ts";
import { clip } from "../../shared/video/clip.ts";
import { media } from "../../site.ts";

/** How much of the picture is in sight when the machine starts, and when it stops. */
const STARTS = 0.55,
  STOPS = 0.2;

export function runOnPhone(picture: HTMLElement) {
  const run = clip(picture, (look) => media(`motion/cycle-longer-${look}-1200.mp4`));
  heavy(picture, {
    near: run.load,
    sees(share) {
      if (share >= STARTS) void run.play();
      else if (share < STOPS) run.stop();
      // Out of sight it goes back to its first moment, so it always starts there.
      if (!share) run.back();
    },
    far: run.forget,
  });
}
