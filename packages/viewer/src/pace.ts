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

/** The most pixels drawn for each pixel of the screen while the picture moves. A sharper picture comes back once it rests, so it moves smoothly at Ultra too. */
const SHARP_WHILE_MOVING = 1;
/** A picture on a screen area of no more pixels than this stays as sharp while it moves, such as a machine on a card, at most 1216 by 372: it costs little, and thin wires would sparkle. */
const SMALL_PICTURE = 460_000;
export const isSmall = (pixels: number) => pixels <= SMALL_PICTURE;
/**
 * The most pixels in one picture, while pictures follow each other and for one that stays. A Retina screen has so
 * many pixels already that Ultra would draw over ten million: half a gigabyte of the graphics chip's memory, and
 * the page's own panels wait for each. The first is Ultra on a full HD screen.
 */
const MOST_PIXELS = { busy: 4_500_000, still: 8_000_000 };

/**
 * How many pixels to draw for each of the `pixels` of the screen, along one side, when `chosen` is the sharpness
 * someone picked. `moving` is a picture that moves, `share` how much of its sharpness this computer can draw then
 * (`createEase`), and `busy` one that is drawn again and again while it stands, such as while a part blinks.
 */
export function sharpnessOf(chosen: number, pixels: number, { moving, busy, share }: { moving: boolean; busy: boolean; share: number }): number {
  const most = Math.sqrt((moving || busy ? MOST_PIXELS.busy : MOST_PIXELS.still) / pixels);
  if (!moving) return Math.min(chosen, most);
  return Math.min(chosen, most, isSmall(pixels) ? 2 : SHARP_WHILE_MOVING) * share;
}

/** A moving picture under `rough` pictures a second looks rough beside the page's own 60, and `aim` is the speed to help it to, with a little room. */
export const SMOOTH = { rough: 50, aim: 66 };
/** The same for a realistic picture: its detail is what it is for, so it keeps its pixels until it is clearly slow. */
export const DETAILED = { rough: 34, aim: 45 };
/** How many moving pictures say how fast it goes: about a third of a second on a computer that needs help. */
export const EASE_FRAMES = 10;
/** How many of them, the slowest, don't count: a movement often starts with a hitch, such as a shape that is worked out once. */
const EASE_HITCHES = 2;
/** How many pictures after a change don't count: making room for a picture of another size takes a moment itself. */
export const EASE_SETTLES = 4;
/** The least a moving picture is drawn at, as a share of its own sharpness along one side. */
export const LEAST_SHARE = 0.6;
/** How much faster fewer pixels must be to be worth it. */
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
  /** How long each of the last pictures took, in seconds. */
  let times: number[] = [];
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
    took(seconds: number, { rough, aim } = SMOOTH): boolean {
      // A long wait is something else, such as a page that opens or a tab that was away.
      if (done || seconds > 0.2) return false;
      if (settling > 0) {
        settling--;
        return false;
      }
      times.push(seconds);
      if (times.length < EASE_FRAMES) return false;
      const steady = times.sort((a, b) => a - b).slice(0, -EASE_HITCHES);
      const fps = steady.length / steady.reduce((sum, time) => sum + time, 0);
      times = [];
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
      if (fps >= rough || share === LEAST_SHARE) return false;
      before = fps;
      share = Math.max(LEAST_SHARE, share * Math.sqrt(fps / aim));
      settling = EASE_SETTLES;
      return true;
    },
    /** The picture rests. The next movement is counted anew, as it may cost more or less than this one. */
    rest() {
      times = [];
      before = null;
    },
    /** Starts over, for another machine, quality or size of the view. */
    again() {
      share = proven = 1;
      times = [];
      settling = 0;
      before = null;
      done = false;
    },
  };
}

/** The longest rest after one picture, in milliseconds: after a tab that was away, the picture must not stand still. */
const MOST_REST = 500;

/**
 * When the next picture may come, on a computer without a graphics chip. The processor draws there, with every core,
 * so a machine that moves by itself as fast as it can leaves nothing for the rest of the computer: Kinemate's own
 * pages took up to a minute to answer. So after each picture it rests for as long as the picture took.
 */
export function createRest() {
  let began = 0;
  let drawing = false;
  let until = 0;
  return {
    /** A picture was sent to be drawn at `now`, in milliseconds. */
    drew(now: number) {
      began = now;
      drawing = true;
    },
    /** Whether it still draws or rests at `now`. `waits` says whether the last picture is still being drawn. */
    rests(now: number, waits: () => boolean): boolean {
      if (drawing) {
        if (waits()) return true;
        drawing = false;
        until = now + Math.min(now - began, MOST_REST);
      }
      // Frames come a little early or late.
      return now < until - 2;
    },
  };
}
