import { useSyncExternalStore } from "react";

/** How long the page must have been still, in ms, before work that would make it stutter. */
const REST = 400;
/** While the cycle plays, how many times as long as a piece of work took the page has to itself after it. */
const ROOM = 4;

/** When you last used the page, and whether you hold a button or a finger down now. */
let usedAt = 0;
let held = false;
let hearing = false;
const use = () => void (usedAt = performance.now());

/** Whether the machine moves now, as the cycle plays or you move the playhead, and until when it counts as moving. */
let moving = false;
let movingUntil = 0;
const watchers = new Set<() => void>();
const setMoving = (next: boolean) => {
  moving = next;
  for (const watcher of watchers) watcher();
};
/** Looks whether the machine came to rest, each time it may have. */
function settleDown() {
  const left = movingUntil - performance.now();
  if (left > 0) setTimeout(settleDown, left);
  else setMoving(false);
}

/** Says that the machine moves now: call it each time the playhead moves. */
export function stir() {
  movingUntil = performance.now() + REST;
  if (moving) return;
  setMoving(true);
  setTimeout(settleDown, REST);
}

function watchMoving(watcher: () => void) {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
}
/** Whether the machine moves now, such as while the cycle plays. It is still again once it stood for a moment. */
export const useMoving = () =>
  useSyncExternalStore(
    watchMoving,
    () => moving,
    () => false,
  );

function hear() {
  if (hearing) return;
  hearing = true;
  const press = (down: boolean) => () => {
    held = down;
    use();
  };
  const options = { capture: true, passive: true };
  window.addEventListener("pointerdown", press(true), options);
  for (const kind of ["pointerup", "pointercancel", "blur"]) window.addEventListener(kind, press(false), options);
  for (const kind of ["wheel", "keydown"]) window.addEventListener(kind, use, options);
}

/** Until when the last piece of work leaves the page to itself while the cycle plays. */
let roomUntil = 0;

/** How long to wait until a piece of work may go, in ms: 0 when it may. */
function untilStill(alsoMoving: boolean): number {
  if (held) return REST;
  const [now, rested] = [performance.now(), usedAt + REST];
  return Math.max(0, rested - now, moving ? (alsoMoving ? roomUntil : movingUntil) - now : 0);
}

/**
 * Runs `run` once the page is still and the browser has nothing better to do, for a piece of work in the
 * 3D view that takes a frame or two: never while the cycle plays, or while you drag, scroll or type.
 * With `alsoMoving` it goes while the cycle plays too, now and then, so the picture hardly stutters.
 * Gives a way to call it off.
 */
export function whenQuiet(run: () => void, { alsoMoving = false } = {}): () => void {
  hear();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let idle: number | undefined;
  const go = () => {
    const wait = untilStill(alsoMoving);
    if (wait > 0) return void (timer = setTimeout(look, wait));
    const from = performance.now();
    run();
    const now = performance.now();
    roomUntil = now + (now - from) * ROOM;
  };
  const look = () => {
    const wait = untilStill(alsoMoving);
    if (wait > 0) timer = setTimeout(look, wait);
    // Safari has no idle callback: there a turn of its own does.
    else if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(go, { timeout: moving ? 100 : 1000 });
    else go();
  };
  timer = setTimeout(look);
  return () => {
    clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback(idle);
  };
}
