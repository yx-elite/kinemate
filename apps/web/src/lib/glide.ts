/**
 * How the panels and cards of the app glide: a quick start and a long soft stop. Add it next to a
 * `transition-*` class that says what moves. Use `transition-transform` or opacity where a 3D view
 * may be starting: the graphics chip moves those, so a busy page never makes them stutter.
 */
export const GLIDE = "duration-300 ease-(--ease-out-soft) motion-reduce:transition-none";
