// The machine on the laptop: one moment of its cycle, which the clip shows, or the live view once somebody turned it. The clip comes when the pointer
// comes near, whole, so any moment of it is there at once.
import { $ } from "../../shared/dom.ts";
import type { Look } from "../../shared/look/look.ts";
import { lookNow, onLook } from "../../shared/look/theme.ts";
import type { Live } from "../../shared/live/live.ts";
import { clamp } from "../../shared/math.ts";
import { stopOthers, stopsForOthers } from "../../shared/one-at-a-time.ts";
import { power } from "../../shared/power.ts";
import { clipsOf, eachPicture, swap, seek, seekNewest } from "../../shared/video/video.ts";
import { narrow } from "../../shared/window.ts";
import { media } from "../../site.ts";
import { CELL, START } from "./cell.ts";
import type { Later } from "./words.ts";

const FPS = 60,
  /** The last picture of the clip, in seconds. */
  LAST = CELL.cycle - 1 / FPS;

/** The large clip where a point of the page has two dots. Chosen once: another size of the window doesn't change a clip that is there. */
let large: boolean | undefined;
function file(look: Look) {
  large ??= devicePixelRatio >= 1.5 && innerWidth > 1100;
  return media(`hero/screen-${look}-${narrow.matches ? "phone" : large ? "2432" : "1824"}.mp4`);
}
/** Runs the clip of the other look beside this one, unseen, until both show the same moment. */
async function runBeside(next: HTMLVideoElement, old: HTMLVideoElement) {
  // It starts a little ahead, by as long as the search takes, and is set right once or twice.
  let lead = 0.06;
  for (let tries = 0; tries < 3; tries++) {
    await seek(next, (old.currentTime + lead) % CELL.cycle);
    await next.play();
    const late = old.currentTime - next.currentTime;
    if (Math.abs(late) < 0.034) return;
    lead = clamp(lead + late, 0, 0.5);
  }
}

export type Machine = ReturnType<typeof runMachine>;
type Heard = { changed: () => void; say: (text: string) => void; opened: (live?: Live) => void };
/** `changed` hears each new moment, `say` what the hint should say, and `opened` when the live view comes and goes. */
export function runMachine(screen: HTMLElement, words: Later, { changed, say, opened }: Heard) {
  const stage = $(".screen-stage", screen),
    clips = clipsOf(stage, { put: (video) => stage.prepend(video) }),
    load = (look = lookNow()) => clips.get(file(look));
  let now = START,
    plays = false,
    used = false,
    opening = false,
    live: Live | undefined,
    clip: HTMLVideoElement | undefined,
    stopHearing = () => {};

  /** The hint goes away for good once somebody did one of the things it names. Later its place says what 3D does. */
  const claim = () => {
    if (!used) say("");
    used = true;
  };
  function shows(video: HTMLVideoElement) {
    if (clip !== video) clip?.removeAttribute("data-on");
    clip = video;
    video.setAttribute("data-on", "");
  }
  const hear = (video: HTMLVideoElement) => {
    stopHearing();
    stopHearing = eachPicture(video, (time) => {
      now = Math.min(time, CELL.cycle);
      changed();
    });
  };
  const runs = (next: boolean) => {
    plays = next;
    if (!next) stopHearing();
    changed();
  };

  async function play() {
    if (plays) return;
    stopOthers(me);
    runs(true);
    claim();
    if (live) return live.play();
    try {
      const video = await load();
      if (video !== clip) await seek(video, Math.min(now, LAST));
      await video.play();
      if (!plays || live) return video.pause();
      shows(video);
      hear(video);
    } catch {
      if (!live) runs(false);
    }
  }
  function pause() {
    if (!plays) return;
    runs(false);
    (live ?? clip)?.pause();
  }
  async function show() {
    if (live) return live.seek(now);
    const video = await load();
    if ((await seekNewest(video, Math.min(now, LAST))) && !live) shows(video);
  }
  const me = {
    stop() {
      pause();
      live?.close();
    },
  };
  stopsForOthers(me);

  onLook(async (next) => {
    const old = clip;
    if (!old || live) return;
    const one = await load(next);
    await (plays ? runBeside(one, old) : seek(one, Math.min(now, LAST)));
    return () => {
      if (live) return one.pause();
      swap(old, one);
      clip = one;
      if (plays) {
        hear(one);
        if (one.paused) void one.play().catch(() => undefined);
      } else {
        one.pause();
        void seek(one, Math.min(now, LAST));
      }
    };
  });

  return {
    get now() {
      return now;
    },
    get plays() {
      return plays;
    },
    toggle: () => (plays ? pause() : void play()),
    pause,
    seek(to: number) {
      pause();
      claim();
      now = clamp(to, 0, CELL.cycle);
      changed();
      void show().catch(() => undefined);
    },
    /** Puts the clip over the picture before somebody presses, so a press changes nothing but the time. */
    prepare() {
      if (!plays) void show().catch(() => undefined);
    },
    /** Opens the live view in the place of the clip, for somebody who turns the machine. The picture stays until it is there. False when it can't. */
    async open() {
      if (live || opening) return true;
      claim();
      const can = power();
      if (can !== "strong") {
        say(can === "none" ? words.no3d : words.weak3d);
        return false;
      }
      opening = true;
      say(words.opening);
      let next: Live | null;
      try {
        const [{ openLive }, { CELL_VIEW }] = await Promise.all([import("../../shared/live/live.ts"), import("./live-view.ts")]);
        next = await openLive(stage, CELL_VIEW, {
          at: now,
          hear(seconds, playing) {
            if (!live) return;
            now = seconds;
            if (playing === plays) changed();
            else runs(playing);
          },
          onClose(slow) {
            live = undefined;
            if (clip) clip.currentTime = Math.min(now, LAST);
            if (slow) say(words.slow3d);
            opened();
            runs(false);
          },
        });
      } catch (error) {
        console.warn("No 3D here, so the picture stays.", error);
        say(words.failed3d);
        return false;
      } finally {
        opening = false;
      }
      say("");
      // Something else asked for 3D meanwhile.
      if (!next) return false;
      // The clip may have gone on while 3D opened.
      clip?.pause();
      stopHearing();
      next.seek(now);
      live = next;
      if (plays) next.play();
      else next.pause();
      opened(next);
      return true;
    },
  };
}
