// Three shots of a tour fly into one file as the section comes, the file drops into an empty browser, and the tour plays there.
import { $, $$ } from "../../shared/dom.ts";
import { heavy } from "../../shared/heavy.ts";
import { clamp, ease, part } from "../../shared/math.ts";
import { onLand, gliding } from "../../shared/scroll/glide.ts";
import { moves } from "../../shared/scroll/moves.ts";
import { calmSection } from "../../shared/section/calm-section.ts";
import { twinOf } from "../../shared/video/best-kind.ts";
import { clip } from "../../shared/video/clip.ts";
import { calm, phone } from "../../shared/window.ts";
import { media } from "../../site.ts";
import { sharedFile } from "./shared-file.ts";
import { tilts } from "./tilt.ts";
import type { Later } from "./words.ts";

/** How much of the browser is in sight while its film plays. */
const IN_SIGHT = 0.4;

/** The film in the size this window needs. */
function film(host: HTMLElement) {
  const points = host.clientWidth * devicePixelRatio,
    width = phone.matches ? 1200 : points > 1600 ? 2400 : 1600,
    file = media(`share/tour-${width}.mp4`);
  return clip(host, () => (phone.matches ? file : twinOf(file, width)));
}

export function startShare(box: HTMLElement, words: Later) {
  const stage = $(".share-stage", box),
    shots = $$(".share-shot", box),
    file = $(".share-file", box),
    title = $(".share-title", box),
    run = film($(".share-film", box)),
    pane = $(".share-window", box),
    lies = tilts(pane, () => !real.isOpen()),
    real = sharedFile(
      box,
      words,
      () => {
        run.stop();
        drop(true);
        lies();
      },
      go,
    );
  let dropped = false,
    seen = false;
  if (!calm) title.textContent = words.newTab;
  /** The film plays while it is in the browser, in sight, and nothing else has the place. */
  function go() {
    if (dropped && seen && !real.isOpen() && !calm && !gliding()) void run.play();
    else run.stop();
  }
  /** The file is in the browser now, or out of it again. */
  function drop(yes: boolean) {
    if (yes === dropped) return;
    dropped = yes;
    box.toggleAttribute("data-shown", yes);
    title.textContent = yes ? words.machine : words.newTab;
    go();
  }
  onLand(go);
  heavy(stage, {
    near: () => calm || run.load(),
    sees(share) {
      seen = share > IN_SIGHT;
      if (!share) real.leave();
      go();
    },
    far: run.forget,
  });

  /** How far each shot is from the middle of the stage. */
  const measured = () =>
    shots.map((shot) => ({
      x: stage.clientWidth / 2 - shot.offsetLeft - shot.offsetWidth / 2,
      y: stage.clientHeight / 2 - shot.offsetTop - shot.offsetHeight / 2,
    }));
  let ways = measured();
  new ResizeObserver(() => (ways = measured())).observe(stage);
  /** Each shot goes to the middle, and gets small. `meet` is how far, and `early` how much it still hangs under its place. */
  function drawShot(shot: HTMLElement, { x, y }: { x: number; y: number }, meet: number, early: number) {
    shot.style.transform = `translate(${(x * meet).toFixed(1)}px, ${(y * meet + early).toFixed(1)}px) scale(${(1 - meet * 0.62).toFixed(3)})`;
    // Never quite gone: what is not seen at all, Safari draws anew on the way back.
    shot.style.opacity = String(clamp(1 - part(meet, 0.72, 1), 0.002));
  }
  moves(stage, box, -0.12, 0.12);
  calmSection(box, (come) => {
    // First the shots come together, then the file stands for them, then it is in the browser.
    const meet = ease(part(come, 0.4, 0.62)),
      falls = ease(part(come, 0.62, 0.78)),
      early = 1 - clamp(come / 0.4);
    ways.forEach((way, i) => drawShot(shots[i], way, meet, early * (60 + i * 70)));
    file.style.opacity = String(part(meet, 0.7, 1) * (1 - part(falls, 0.35, 1)));
    file.style.transform = `scale(${(0.86 + 0.14 * meet + falls * 0.5).toFixed(3)})`;
    drop(falls > 0.5);
  });
}
