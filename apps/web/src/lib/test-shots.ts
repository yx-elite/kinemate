import type { TourShot } from "@kinemate/schema";

/** For tests: a cycle of 20 s in which the lift goes up at 8 s and the pusher at 14 s. */
export const timing = { cycle: 20, times: new Map([["up", { start: 8, end: 9 }], ["push", { start: 14, end: 15 }]]) };

/** For tests: a shot named after its id. */
export const shot = (id: string, seconds: number, more: Partial<TourShot> = {}): TourShot => ({ id, title: id, from: [0, -1, 1], move: "push", seconds, ...more });
