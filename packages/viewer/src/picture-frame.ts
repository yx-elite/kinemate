/** A rectangle in the 3D view's box, in CSS pixels from its top left corner. */
export type Frame = { left: number; top: number; width: number; height: number };

/** How many pixels of a box's sides lie under cards. */
export type Covered = { left: number; right: number; bottom: number };

/** Whether the same pixels lie under cards. */
export const sameCover = (a: Covered, b: Covered) => a.left === b.left && a.right === b.right && a.bottom === b.bottom;

type Size = { width: number; height: number };

/** The shape of a film's picture. */
export const FILM_SHAPE = 16 / 9;

/**
 * The largest rectangle of the film's shape in the part of `box` that no card covers, in the middle of
 * it and on whole pixels, so its edge is sharp. Null when the cards leave no room for one.
 */
export function filmFrame(box: Size, area: Covered & { top: number }): Frame | null {
  const free = { width: box.width - area.left - area.right, height: box.height - area.top - area.bottom };
  if (free.width < 1 || free.height < 1) return null;
  const width = Math.floor(Math.min(free.width, free.height * FILM_SHAPE));
  const height = Math.round(width / FILM_SHAPE);
  return { left: Math.round(area.left + (free.width - width) / 2), top: Math.round(area.top + (free.height - height) / 2), width, height };
}

/**
 * The rectangle the camera's whole picture fills when its middle is the middle of the free part of
 * `box`, between the cards: wider than the box by both side cards, and higher by the one along the
 * bottom. The box shows the part of it that lies inside.
 */
export const pictureBeside = ({ width, height }: Size, { left, right, bottom }: Covered): Frame => ({ left: -right, top: -bottom, width: width + left + right, height: height + bottom });

/** The rectangle a share `t` (0 to 1) on the way from `from` to `to`. */
export const betweenFrames = (from: Frame, to: Frame, t: number): Frame => {
  const at = (side: keyof Frame) => from[side] + (to[side] - from[side]) * t;
  return { left: at("left"), top: at("top"), width: at("width"), height: at("height") };
};

/** The rectangle `picture` of a box that was `from` big, now that the box is `to` big: as much higher as the box, at the same place from its middle and its top. */
export function inBoxOf(picture: Frame, from: Size, to: Size): Frame {
  const by = to.height / from.height;
  return { left: to.width / 2 + (picture.left - from.width / 2) * by, top: picture.top * by, width: picture.width * by, height: picture.height * by };
}

export const sameFrame = (a: Frame | null, b: Frame | null) => a === b || (a !== null && b !== null && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height);

/**
 * What three.js's `setViewOffset` takes so that `box` shows the camera's whole picture in the rectangle
 * `picture`, and the scene goes on round it: the size of the whole picture, then the part of it the box
 * shows. That part may start before the picture and end after it.
 */
export const viewOffset = (picture: Frame, box: Size) => [picture.width, picture.height, -picture.left, -picture.top, box.width, box.height] as const;

/** How fast a view or a frame follows a card that opens, folds or changes width beside it: it covers most of the way in a fifth of a second. */
const FOLLOW = 14;

/** A length `seconds` on its way from `now` to `goal`: fast first, then slower, and there once less than half a pixel is left. */
export function toward(now: number, goal: number, seconds: number): number {
  const next = now + (goal - now) * (1 - Math.exp(-seconds * FOLLOW));
  return Math.abs(goal - next) < 0.5 ? goal : next;
}

/** The rectangle `seconds` on its way from `now` to `goal`, each side as `toward` moves it. */
export const frameToward = (now: Frame, goal: Frame, seconds: number): Frame => ({
  left: toward(now.left, goal.left, seconds),
  top: toward(now.top, goal.top, seconds),
  width: toward(now.width, goal.width, seconds),
  height: toward(now.height, goal.height, seconds),
});
