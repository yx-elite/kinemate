// The scroll goes from a machine that stands still to one that runs. First the AI finds what moves: each part lights up in the colour of its row. Then
// each motion gets its tick, and its part its own material. Then one step grows, all that waits for it moves back, and the cycle runs. From there the
// bar is the visitor's: only a length of their own needs live 3D, and that loads at that moment.
import { $, $$ } from "../../shared/dom.ts";
import { heavy } from "../../shared/heavy.ts";
import type { Live } from "../../shared/live/live.ts";
import { lookNow, onLook, SOFT } from "../../shared/look/theme.ts";
import { ease, part } from "../../shared/math.ts";
import { stopOthers, stopsForOthers } from "../../shared/one-at-a-time.ts";
import { power } from "../../shared/power.ts";
import { runScene } from "../../shared/scene/scene.ts";
import { onRoom } from "../../shared/scroll/follow.ts";
import { twinOf } from "../../shared/video/best-kind.ts";
import { clipsOf, eachPicture, swap, seek } from "../../shared/video/video.ts";
import type { Later as TimelineWords } from "../../shared/timeline/words.ts";
import { calm, canPin } from "../../shared/window.ts";
import { media } from "../../site.ts";
import { clipWith, cycleWith, endOfStep, ROWS, STEP } from "./cycle.ts";
import { wayHome } from "./home.ts";
import { runLayers } from "./layers.ts";
import { ownLength } from "./own-length.ts";
import { runPanel } from "./panel.ts";
import { runOnPhone } from "./phone.ts";
import type { Later } from "./words.ts";

/** How long the scroll is between the three steps, and how long the running cycle stays, in window heights. */
const PLAN = { ways: [1.2, 1.2], stays: 0.7, lands: 0.35 },
  /** The parts are found while the section comes, from here on in parts of its way in, and on past its first step. */
  FINDS = [0.6, 1.2] as const,
  /** Places between the steps, as the scene counts them: 0 is the first step, 1 the second. The second step begins half on the way to it. */
  APPROVES = [0.5, 0.98] as const,
  RUNS = 1.5,
  /** With all approved the machine goes back to the first moment of its cycle. */
  GOES_HOME = 1.1,
  /** From the third step on the bar grows with the scroll. */
  GROWS = [1.5, 1.95] as const;

export function startMotion(box: HTMLElement, words: Later, ofTimeline: TimelineWords) {
  onRoom(() => pinned(box, words, ofTimeline));
  if (!calm && !canPin()) runOnPhone($$(".motion-picture", box).at(-1)!);
}

function pinned(box: HTMLElement, words: Later, ofTimeline: TimelineWords) {
  const machine = $(".motion-machine", box),
    hint = $(".motion-hint", box),
    panel = runPanel($(".motion-panel", box), words, ofTimeline),
    layers = runLayers(machine),
    clips = clipsOf(machine);
  let stage = -1,
    /** How long the step that changes takes, and where the playhead is, in seconds. */
    step: number = STEP.first,
    now = 0,
    video: HTMLVideoElement | undefined,
    live: Live | undefined,
    /** Gives the live machine the step's length of now. */
    follows = () => {},
    opening = false,
    plays = false,
    /** Somebody stopped it, so it doesn't start by itself. */
    halted = false,
    /** The visitor gave the step a length of their own. */
    own = false,
    /** Once the live view is there, the cycle starts at 0 s. */
    afresh = false,
    seen = false,
    turn = 0,
    leaves: Promise<unknown> = Promise.resolve(),
    stopHearing = () => {};
  const runsNow = () => stage === 2,
    clip = () => clipWith(step);

  async function load(name: NonNullable<ReturnType<typeof clipWith>>, look = lookNow()) {
    const width = machine.clientWidth * devicePixelRatio > 1600 ? 2400 : 1600;
    return clips.get(await twinOf(media(`motion/cycle-${name}-${look}-${width}.mp4`), width));
  }
  const draw = (at: number) => {
    now = at;
    panel.draw(now, step);
  };
  function takes(next: number) {
    step = next;
    panel.step(step);
    panel.draw(now, step);
  }
  function playing(on: boolean) {
    plays = on;
    if (!on) stopHearing();
    panel.plays(on);
  }
  function show(next?: HTMLVideoElement) {
    for (const other of layers.clips())
      if (other !== next) {
        other.removeAttribute("data-on");
        other.pause();
      }
    video = next;
    next?.toggleAttribute("data-on", true);
  }
  function hear(one: HTMLVideoElement) {
    stopHearing();
    stopHearing = eachPicture(one, (time) => draw(Math.min(time, cycleWith(step))));
  }

  async function run() {
    if (!runsNow() || halted || !(live || clip())) return;
    const mine = ++turn;
    stopOthers(me);
    if (live) {
      playing(true);
      return live.play();
    }
    const one = await load(clip()!).catch(() => undefined);
    if (!one || mine !== turn || live) return;
    await seek(one, Math.min(now, cycleWith(step) - 0.03));
    if (mine !== turn) return;
    await one.play().catch(() => undefined);
    if (mine !== turn) return one.pause();
    show(one);
    playing(true);
    hear(one);
  }
  function halt() {
    turn++;
    (live ?? video)?.pause();
    if (plays) playing(false);
  }
  const me = {
    stop() {
      halt();
      live?.close();
    },
  };
  stopsForOthers(me);
  panel.play.addEventListener("click", () => {
    halted = plays;
    if (plays) halt();
    else if (live || clip()) void run();
    else void open();
  });
  document.addEventListener("visibilitychange", () => document.hidden && halt());

  /** The real machine follows a length of the visitor's own, in live 3D. */
  async function open() {
    if (live || opening) return;
    if (power() !== "strong") {
      hint.textContent = words.no3d;
      return;
    }
    opening = true;
    hint.textContent = words.opening;
    halt();
    let next: Live | null;
    try {
      const [{ openLive }, { motionWith, ROTARY }] = await Promise.all([import("../../shared/live/live.ts"), import("./live-view.ts")]);
      follows = () => live?.setMotion(motionWith(step));
      next = await openLive(machine, ROTARY, {
        at: now,
        hear(seconds, on) {
          if (!live) return;
          if (on !== plays) playing(on);
          draw(seconds);
        },
        onClose(slow) {
          live = undefined;
          playing(false);
          if (slow) hint.textContent = words.slow3d;
        },
      });
    } catch (error) {
      console.warn("No 3D here, so the picture stays.", error);
      hint.textContent = words.failed3d;
      return;
    } finally {
      opening = false;
    }
    hint.textContent = next ? words.live : "";
    // Something else asked for 3D meanwhile.
    if (!next) return;
    live = next;
    follows();
    if (holds()) return live.seek(now);
    if (afresh) draw(0);
    live.seek(now);
    halted = false;
    void run();
  }
  const holds = ownLength(panel.own, panel.ruler, {
    can: runsNow,
    now: () => step,
    takes: halt,
    sets(next) {
      own = afresh = true;
      // The playhead stays at the end of the step that changes.
      now = endOfStep(next);
      takes(next);
      if (!live) return void (clip() || open());
      follows();
      live.seek(now);
    },
    leaves() {
      halted = false;
      if (!live && !clip()) return;
      draw(0);
      live?.seek(0);
      void run();
    },
  });

  const home = wayHome({
    layers,
    clip: () => load("first"),
    left: () => leaves,
    free: () => !plays && !live,
    shows(one, time) {
      show(one);
      if (!own) draw(time);
    },
    ends: (one) => !plays && !live && video === one && show(),
  });
  /** Away from the running cycle: its clip fades, and the picture of 0 s is under it. */
  function leave() {
    const old = video;
    halt();
    live?.close();
    video = undefined;
    own = false;
    now = 0;
    takes(STEP.first);
    hint.textContent = words.drag;
    if (!old) return;
    const fade = old.animate({ opacity: [1, 0] }, { ...SOFT, duration: 260 });
    leaves = fade.finished.then(
      () => {
        if (video !== old) old.removeAttribute("data-on");
        fade.cancel();
      },
      () => undefined,
    );
  }

  // At the last step the bar grows while the machine waits at 0 s: with the scroll, or by itself for somebody who only clicked. Then the longer cycle runs.
  let pulled = 0,
    grown = 0,
    since = 0;
  function grow(time: number) {
    if (!runsNow() || own || grown === 1) return;
    since ||= time + 350;
    if (home.isThere()) grown = Math.max(grown, pulled, part(time, since, since + 900));
    else since = Math.max(since, time + 100);
    takes(STEP.first + (STEP.longer - STEP.first) * ease(grown));
    if (grown === 1) soon();
    else requestAnimationFrame(grow);
  }
  /** Lets the cycle start by itself, a moment after it may. */
  let asked = false;
  const may = () => seen && runsNow() && !plays && !halted && !document.hidden;
  function soon() {
    if (asked || !may() || opening || holds() || live || !clip() || (!own && grown < 1)) return;
    asked = true;
    setTimeout(() => {
      asked = false;
      if (may()) void run();
    }, 200);
  }

  onLook(async (next) => {
    const name = runsNow() && !live && clip(),
      one = name && (await load(name, next));
    if (!one) return;
    await seek(one, now);
    if (plays) await one.play().catch(() => undefined);
    return () => {
      const old = video;
      video = one;
      if (plays) hear(one);
      if (old && old !== one) return swap(old, one);
      show(one);
    };
  });

  heavy(box, {
    near: () => (["first", "longer"] as const).forEach((name) => void load(name).catch(() => undefined)),
    far() {
      halt();
      show();
      clips.forget();
    },
  });
  let shown = "";
  panel.draw(now, step);
  runScene(box, PLAN, (at, { come, go }) => {
    const next = at < APPROVES[0] ? 0 : at < RUNS ? 1 : 2,
      found = Math.round(part(come + at, ...FINDS) * ROWS.length),
      approved = Math.round(part(at, ...APPROVES) * ROWS.length);
    if (shown !== (shown = `${found} ${approved}`)) {
      panel.found(found, approved);
      layers.found(found, approved);
    }
    home.go(at > GOES_HOME, go < 1);
    if (next !== stage) {
      const before = stage;
      stage = next;
      box.dataset.stage = String(next);
      if (next === 2) {
        halted = false;
        since = 0;
        // The page went past it in one go: nobody sees the bar grow.
        grown = go === 1 ? 1 : 0;
        if (grown) takes(STEP.longer);
        else requestAnimationFrame(grow);
      } else if (before === 2) leave();
    }
    if (next === 2) pulled = part(at, ...GROWS);
    seen = go <= 0.6 && come >= 0.3 && canPin();
    if (seen) return soon();
    // Out of sight the cycle goes back to its start, but where somebody stopped it, it stays.
    halt();
    if (go > 0.98 && next === 2 && !halted && !own && now && grown === 1) {
      draw(0);
      if (video) video.currentTime = 0;
    }
  });
}
