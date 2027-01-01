// Where things stand on the picture of the desk, measured from the two pictures: the wide one, and the one for a phone.
import type { Point } from "../../shared/perspective.ts";
import { narrow } from "../../shared/window.ts";
import desk from "./desk.json";

/** The size of the app on the laptop's screen, before it is laid into the picture. */
export const SCREEN = { width: 760, height: 494 } as const;
export type Desk = typeof desk.wide;
export const DESKS: Record<"wide" | "phone", Desk> = desk;
export const deskNow = (): Desk => (narrow.matches ? desk.phone : desk.wide);
export const WIDE = desk.wide;
/** The piece of the wide picture round the laptop that is there with twice the points: x, y, width, height. */
export const SHARP_BOX = desk.sharp;
/** The corners of the laptop's screen on a desk that is shown `scale` times its size. */
export const cornersOf = ({ corners }: Desk, scale: number) => corners.map(([x, y]): Point => [x * scale, y * scale]);
