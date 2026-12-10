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
