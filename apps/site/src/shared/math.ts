export const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Slow at both ends. */
export const ease = (t: number) => t * t * (3 - 2 * t);
/** How far `x` is on its way from `a` to `b`, from 0 to 1. */
export const part = (x: number, a: number, b: number) => clamp((x - a) / (b - a));
