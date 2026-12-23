/** Below this many pictures a second, turning the model feels slow. Clear of 30, the rate of a slow screen. */
export const SLOW_BELOW = 27;

/**
 * How many reports in a row must be slow before the quality steps down. Reports come twice a
 * second, so this is a second and a half: one hitch, such as a file that loads, is not enough.
 */
export const SLOW_REPORTS = 3;

/**
 * Watches the frame rate, report by report, and says when the picture has been slow for long
 * enough. A report of null, for a model that stood still, says nothing either way.
 */
export function createPace() {
  let slow = 0;
  return {
    /** Takes one report. True once `SLOW_REPORTS` in a row were slow; the count then starts again. */
    saw(fps: number | null): boolean {
      if (fps === null) return false;
      slow = fps < SLOW_BELOW ? slow + 1 : 0;
      if (slow < SLOW_REPORTS) return false;
      slow = 0;
      return true;
    },
    /** Forgets what it saw, for a picture that changed. */
    again() {
      slow = 0;
    },
  };
}

/** A moving picture under this many pictures a second looks rough beside the page's own 60. */
export const ROUGH_BELOW = 50;
/** How many moving pictures say how fast it goes: about a third of a second on a computer that needs help. */
export const EASE_FRAMES = 10;
/** How many pictures after a change don't count: making room for a picture of another size takes a moment itself. */
export const EASE_SETTLES = 4;
/** The least a moving picture is drawn at, as a share of its own sharpness along one side. */
export const LEAST_SHARE = 0.6;
/** The speed to aim for, with a little room, and how much faster fewer pixels must be to be worth it. */
const AIM = 66;
const WORTH = 1.1;

/**
 * Finds how sharp a picture may be while it moves, so that it moves smoothly: on a large screen most of the
 * time goes into its pixels, and nobody sees fewer of them in a picture that moves. It starts with all of
 * them, and takes off as many as the pictures ask for, more than once if they must. When that does not make
 * it faster, the time goes elsewhere, such as into a slow screen or a busy page, so it gives them back and
 * leaves it.
 */
export function createEase() {
  let share = 1;
  /** The last share that did make it faster: what it goes back to. */
  let proven = 1;
  let frames = 0;
  let time = 0;
  /** How fast it went before the last pixels were taken off, until the next pictures say whether that helped. */
  let before: number | null = null;
  let settling = 0;
  let done = false;
  return {
    /** How sharp to draw a moving picture, as a share of its own sharpness, from `LEAST_SHARE` to 1. */
    get share() {
      return share;
    },
    /** Takes the seconds since the last picture, while pictures follow each other. True when `share` changed. */
    took(seconds: number): boolean {
      // A long wait is something else, such as a page that opens or a tab that was away.
      if (done || seconds > 0.2) return false;
      if (settling > 0) {
        settling--;
        return false;
      }
      frames++;
      time += seconds;
      if (frames < EASE_FRAMES) return false;
      const fps = frames / time;
      frames = time = 0;
      if (before !== null) {
        const helped = fps >= before * WORTH;
        before = null;
        if (!helped) {
          done = true;
          share = proven;
          return true;
        }
        proven = share;
      }
      if (fps >= ROUGH_BELOW || share === LEAST_SHARE) return false;
      before = fps;
      share = Math.max(LEAST_SHARE, share * Math.sqrt(fps / AIM));
      settling = EASE_SETTLES;
      return true;
    },
    /** The picture rests. The next movement is counted anew, as it may cost more or less than this one. */
    rest() {
      frames = time = 0;
      before = null;
    },
    /** Starts over, for another machine, quality or size of the view. */
    again() {
      share = proven = 1;
      frames = time = settling = 0;
      before = null;
      done = false;
    },
  };
}
