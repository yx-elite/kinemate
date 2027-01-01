// A clip that runs by itself while its picture is in sight.
import type { Look } from "../look/look.ts";
import { lookNow, onLook } from "../look/theme.ts";
import { stopOthers, stopsForOthers } from "../one-at-a-time.ts";
import { clipsOf, swap, seek } from "./video.ts";

/** Lays a clip over the picture in `host`. `file` names it for a look. */
export function clip(host: HTMLElement, file: (look: Look) => string | Promise<string>) {
  const clips = clipsOf(host),
    load = async (look = lookNow()) => clips.get(await file(look));
  let video: HTMLVideoElement | undefined,
    plays = false;
  const stop = () => {
    plays = false;
    video?.pause();
  };
  const me = {
    stop,
    load: () => void load().catch(() => undefined),
    async play() {
      if (plays) return;
      stopOthers(me);
      plays = true;
      try {
        const next = await load();
        if (!plays) return;
        video = next;
        await video.play();
        video.setAttribute("data-on", "");
      } catch {
        plays = false;
      }
    },
    /** Back to its first moment, with the picture under it. */
    back() {
      stop();
      if (!video) return;
      video.removeAttribute("data-on");
      video.currentTime = 0;
    },
    forget() {
      me.back();
      video = undefined;
      clips.forget();
    },
  };
  stopsForOthers(me);
  onLook(async (next) => {
    const old = video,
      one = old && (await load(next));
    if (!one || one === old) return;
    await seek(one, old.currentTime);
    return () => {
      video = one;
      if (plays) void one.play().catch(() => undefined);
      if (old.hasAttribute("data-on")) swap(old, one);
      else old.pause();
    };
  });
  return me;
}
