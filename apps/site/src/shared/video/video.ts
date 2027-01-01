// The silent clips of the page. Each is loaded whole, so any moment of it is there at once, and lies over a picture of its first moment, so nothing jumps.
import { h } from "../dom.ts";
import { blobOf } from "../files.ts";
import { inTurn } from "../heavy.ts";
import "./video.css";

/** Loads a clip for `host`. It is there once its first picture can be drawn. */
async function silentVideo(file: string, loop: boolean, host: Element) {
  const video = h("video", { class: "clip", loop, playsinline: true, preload: "auto", "aria-hidden": "true", tabindex: -1, disableremoteplayback: true });
  video.muted = true;
  const whole = await blobOf(file);
  return inTurn(
    () =>
      new Promise<HTMLVideoElement>((ready, fails) => {
        video.addEventListener("loadeddata", () => ready(video), { once: true });
        video.addEventListener("error", () => fails(new Error(`${file} doesn't play here.`)), { once: true });
        video.src = URL.createObjectURL(whole);
        video.load();
      }),
    host.closest("section") ?? host,
  );
}
/** Gives back what a clip holds. */
function dropVideo(video: HTMLVideoElement) {
  video.pause();
  URL.revokeObjectURL(video.src);
  video.removeAttribute("src");
  video.load();
  video.remove();
}
/** Clips by their file, each loaded once and laid in `host`. One that failed may be asked for again. */
export function clipsOf(host: HTMLElement, { loop = true, put = (video: HTMLVideoElement) => host.append(video) } = {}) {
  const all = new Map<string, Promise<HTMLVideoElement>>();
  return {
    get(file: string) {
      const old = all.get(file);
      if (old) return old;
      const made = silentVideo(file, loop, host).then((video) => {
        put(video);
        return video;
      });
      all.set(file, made);
      made.catch(() => all.delete(file));
      return made;
    },
    /** Gives back what all of them hold. */
    forget() {
      for (const one of all.values()) one.then(dropVideo, () => undefined);
      all.clear();
    },
  };
}

/** Goes to a moment, and is done once its picture is there. */
export const seek = (video: HTMLVideoElement, to: number) =>
  new Promise<void>((done) => {
    if (Math.abs(video.currentTime - to) < 0.004 && video.readyState > 1 && !video.seeking) return done();
    video.addEventListener("seeked", () => done(), { once: true });
    video.currentTime = to;
  });
const wishes = new WeakMap<HTMLVideoElement, number>();
/** As `seek`, for a hand that moves on: while the clip still looks for one moment, only the newest wish waits. True for the call that got there. */
export async function seekNewest(video: HTMLVideoElement, to: number) {
  const busy = wishes.has(video);
  wishes.set(video, to);
  if (busy) return false;
  for (let wish = to; ;) {
    await seek(video, wish);
    const next = wishes.get(video)!;
    if (next === wish) break;
    wish = next;
  }
  wishes.delete(video);
  return true;
}

/** Calls `hear` with the time of each picture that a running clip shows, so what moves beside it never drifts away. Gives back how to stop. */
export function eachPicture(video: HTMLVideoElement, hear: (time: number) => void) {
  let on = true;
  const next = (time: number) => {
    if (!on) return;
    if (!video.paused && !video.seeking) hear(time);
    wait();
  };
  // A browser that can't tell of a clip's pictures is asked at each picture of the page.
  const wait = () => {
    if (typeof video.requestVideoFrameCallback === "function") video.requestVideoFrameCallback((_, { mediaTime }) => next(mediaTime));
    else requestAnimationFrame(() => next(video.currentTime));
  };
  wait();
  return () => {
    on = false;
  };
}

/** Shows one clip in place of another. */
export function swap(old: HTMLVideoElement, next: HTMLVideoElement) {
  next.toggleAttribute("data-on", true);
  old.toggleAttribute("data-on", false);
  old.pause();
}
