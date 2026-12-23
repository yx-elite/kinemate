/**
 * How the panels and cards of the app glide: a quick start and a long soft stop. Add it next to a
 * `transition-*` class that says what moves. Use `transition-transform` or opacity where a 3D view
 * may be starting: the graphics chip moves those, so a busy page never makes them stutter.
 */
export const GLIDE = "duration-300 ease-(--ease-out-soft) motion-reduce:transition-none";

/** The app's one curve, the same as `--ease-fluid`: quick at first, then a long soft stop. For Motion's `ease`. */
export const EASE_FLUID = [0.22, 1, 0.36, 1] as const;

/** The same curve for `element.animate`. */
export const EASING_FLUID = `cubic-bezier(${EASE_FLUID.join(", ")})`;

/** Whether this computer asks for less motion, right now. */
export const lessMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
