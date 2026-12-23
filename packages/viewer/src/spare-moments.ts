/** How long a slice of work may hold the page when it gets no spare moment, in milliseconds, and how long it waits for one. */
const SLICE = 4;
const LONGEST_WAIT = 500;

/**
 * Runs `step` in the page's spare moments, again and again until it says it is done. `step` works on while
 * `more()` says there is time left. A page that is always busy, such as while a cycle plays, still gets a short
 * slice now and then. Gives a way to stop.
 */
export function inSpareMoments(step: (more: () => boolean) => boolean): () => void {
  let stopped = false;
  const slice = (more: () => boolean) => {
    if (!stopped && !step(more)) next();
  };
  const short = () => {
    const until = performance.now() + SLICE;
    return () => performance.now() < until;
  };
  function next() {
    if (typeof requestIdleCallback === "function") requestIdleCallback((idle) => slice(idle.didTimeout ? short() : () => idle.timeRemaining() > 2), { timeout: LONGEST_WAIT });
    else setTimeout(() => slice(short()), 16);
  }
  next();
  return () => {
    stopped = true;
  };
}
