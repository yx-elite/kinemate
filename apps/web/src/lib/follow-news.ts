/** How long the page waits before it asks again after the helper didn't answer. */
const RETRY_MS = 2000;
/**
 * How many windows may have a question waiting at the helper at once. A browser opens only six connections to one address, for
 * all of its windows together: were they all waiting, nothing else would load, in any window. The others ask again and again instead.
 */
const HELD = 3;
const ASK_AGAIN_MS = 1000;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Waits until the document becomes visible again, or until `signal` aborts. */
function untilShown(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      document.removeEventListener("visibilitychange", onChange);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const onChange = () => {
      if (!document.hidden) done();
    };
    document.addEventListener("visibilitychange", onChange);
    signal.addEventListener("abort", done, { once: true });
  });
}

type Ask<T> = (wait: boolean, signal: AbortSignal) => Promise<T>;

/** Asks a question the helper may hold until there is news. It gives its connection back when the window hides. */
async function askAndWait<T>(ask: Ask<T>, stop: AbortSignal): Promise<T> {
  const gone = new AbortController();
  const leave = () => gone.abort();
  const onChange = () => {
    if (document.hidden) leave();
  };
  stop.addEventListener("abort", leave, { once: true });
  document.addEventListener("visibilitychange", onChange);
  try {
    // An address that isn't secure, such as a phone's way to this computer, has no locks between its windows.
    if (!("locks" in navigator)) return await ask(true, gone.signal);
    for (let place = 1; place <= HELD; place += 1) {
      const held = await navigator.locks.request(`kinemate.news.${place}`, { ifAvailable: true }, async (lock) => lock && { news: await ask(true, gone.signal) });
      if (held) return held.news;
    }
    await pause(ASK_AGAIN_MS);
    return await ask(false, gone.signal);
  } finally {
    stop.removeEventListener("abort", leave);
    document.removeEventListener("visibilitychange", onChange);
  }
}

/**
 * Follows something on the helper: `ask` gets it at once the first time, and then with `wait`, which the helper holds
 * until something happens, so news shows at once without asking again and again. `hear` gets each answer, and says whether to
 * go on. Pauses while the window is hidden and asks at once when it shows again.
 */
export async function followNews<T extends object>(ask: Ask<T>, hear: (news: T) => boolean, stop: AbortSignal): Promise<void> {
  let wait = false;
  while (!stop.aborted) {
    if (document.hidden) {
      await untilShown(stop);
      wait = false;
      continue;
    }
    const news = await (wait ? askAndWait(ask, stop) : ask(false, stop)).catch(() => undefined);
    if (stop.aborted) return;
    if (news) {
      if (!hear(news)) return;
      wait = true;
    } else if (!document.hidden) await pause(RETRY_MS);
  }
}
