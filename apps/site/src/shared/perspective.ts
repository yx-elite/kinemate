// Lays flat things into a picture, as its camera sees them.
export type Point = readonly [x: number, y: number];

/** The transform that lays a box of `width` by `height` on four corners: top left, top right, bottom right, bottom left. Its origin is its top left corner. */
export function laidOn([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]: readonly Point[], width: number, height: number) {
  const [dx1, dx2, dx3] = [x1 - x2, x3 - x2, x0 - x1 + x2 - x3],
    [dy1, dy2, dy3] = [y1 - y2, y3 - y2, y0 - y1 + y2 - y3],
    all = dx1 * dy2 - dx2 * dy1,
    far = [(dx3 * dy2 - dx2 * dy3) / all, (dx1 * dy3 - dx3 * dy1) / all],
    across = [x1 - x0 + far[0] * x1, y1 - y0 + far[0] * y1, 0, far[0]],
    down = [x3 - x0 + far[1] * x3, y3 - y0 + far[1] * y3, 0, far[1]];
  return new DOMMatrix([...across.map((one) => one / width), ...down.map((one) => one / height), 0, 0, 1, 0, x0, y0, 0, 1]);
}
/** The same for a style. */
export const styled = (matrix: DOMMatrix) => `matrix3d(${[...matrix.toFloat64Array()].map((one) => +one.toFixed(8)).join()})`;
