// What the drawn keys of the page have in common. A cap is a picture of its own over a still picture with its hole. A press only moves it, and lets two more
// pictures show as much as it is down: the cap as it looks deep in its hole, and what is round it with a shorter shadow. Nothing loads or swaps on a press, so
// nothing can flicker.
import { $, $$, sharp } from "../dom.ts";
import { clamp } from "../math.ts";
import { isShown, unpack } from "../look/theme.ts";
import { heavy } from "../heavy.ts";
import { calm } from "../window.ts";

/** The springs of a cap, stiffness and damping. Down: there in three pictures of the screen, and never too far. Up: soft, with a hair too much. */
const DOWN = [26000, 322] as const,
  UP = [900, 36] as const;
/** The shortest time a key stays down, in ms, so a quick tap is still a whole press. */
const SHORTEST = 90;

/** One key. How deep it is goes from 0 to 1. */
export class PressKey {
  at = 0;
  speed = 0;
  private by = new Set<string>();
  private since = -1e4;

  /** Somebody or something presses it, by a name of its own. */
  down(who: string) {
    this.by.add(who);
    this.since = performance.now();
  }
  up(who: string) {
    return this.by.delete(who);
  }
  /** One whole press by nobody's finger, as a screen reader clicks. */
  tap() {
    this.since = performance.now();
  }
  get held() {
    return this.by.size > 0;
  }
  isDown(now = performance.now()) {
    return this.held || now - this.since < SHORTEST;
  }
  /** Goes on towards `to` for `ms`. Says whether it still moves. */
  step(to: number, ms: number, now: number) {
    if (calm) this.at = to;
    else if (to !== this.at || this.speed) this.spring(to, ms);
    return this.at !== to || this.speed !== 0 || (!this.held && this.isDown(now));
  }
  private spring(to: number, ms: number) {
    const [stiff, soft] = to === 1 ? DOWN : UP;
    for (let left = ms; left > 0; left -= 2) {
      const time = Math.min(2, left) / 1000;
      this.speed += (stiff * (to - this.at) - soft * this.speed) * time;
      this.at += this.speed * time;
    }
    if (Math.abs(to - this.at) < 0.004 && Math.abs(this.speed) < 0.06) {
      this.at = to;
      this.speed = 0;
    }
  }
}

/** Runs `step` in each picture of the screen while it says that something moves. Gives back what wakes it. */
export function motor(step: (now: number, ms: number) => boolean) {
  let asked = 0,
    last = 0;
  const tick = (now: number) => {
    const ms = clamp(now - last, 2, 32);
    last = now;
    asked = step(now, ms) ? requestAnimationFrame(tick) : 0;
  };
  // The first step is made at once, so the very next picture of the screen shows it.
  return () => {
    if (asked) return;
    const now = performance.now();
    last = now - 10;
    tick(now);
  };
}

/** The layers of a cap that <KeyCap> and <KeyRound> drew, in a picture that is `width()` pixels wide. */
export function capLayers(cap: HTMLElement, round: HTMLElement, width: () => number) {
  const low = $(".press-low", cap),
    way = cap.dataset.down!.split(",").map((share) => Number(share) / 100);
  return {
    /** The depth next to `deep` where the cap stands on whole points of the screen, so what is printed on it is sharp. */
    rest(deep: number) {
      const far = way[1] * width();
      return far ? sharp(deep * far) / far : deep;
    },
    draw({ at, speed }: PressKey) {
      const [x, y] = way.map((share) => (speed ? +(share * width() * at).toFixed(2) : sharp(share * width() * at)));
      cap.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      low.style.opacity = round.style.opacity = String(clamp(at, 0.002));
    },
  };
}

/** Runs `seen` once, when the keys first stand in sight and all their pictures are there. `board` is the picture that this window shows. */
export function whenKeysSeen(board: () => HTMLElement, stage: HTMLElement, share: number, seen: () => void) {
  let first = !calm;
  heavy(stage, {
    sees(now) {
      if (!first || now < share) return;
      first = false;
      void unpack($$<HTMLImageElement>("img", board()).filter(isShown)).then(seen);
    },
  });
}
