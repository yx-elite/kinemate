// Three machines in clay. Each has a picture and a small film of one movement, which ends where it began. Where a film can't play, and with less motion, the
// pictures stay.
import { h, sharp, wait } from "../../shared/dom.ts";
import { heavy } from "../../shared/heavy.ts";
import { lookNow, onLook } from "../../shared/look/theme.ts";
import { clipsOf, eachPicture } from "../../shared/video/video.ts";
import { calm } from "../../shared/window.ts";
import { media } from "../../site.ts";
import { clayPainter } from "./clay-painter.ts";

/** How wide the files are, in points, and how high for each point of it. */
const WIDTHS = [200, 232, 250, 290, 300, 348, 400, 464, 600],
  HIGH = 0.7;
/** How long one machine takes to go and the next to come, in ms. */
const CHANGE = 300;

/** The size of the files for this window and this screen: the smallest that is sharp. */
function sizeIn(box: HTMLElement) {
  const points = Math.round(box.clientWidth * devicePixelRatio),
    width = WIDTHS.find((one) => one >= points - 1) ?? WIDTHS.at(-1)!;
  return { width, height: Math.round(width * HIGH) };
}

export function clayMachines(box: HTMLElement, names: readonly string[]) {
  const machines = names.map((name) => {
      const canvas = h("canvas", { class: "fact-clay" });
      box.append(canvas);
      return { name, canvas, on: canvas.getContext("2d")! };
    }),
    paint = calm ? undefined : clayPainter(),
    pictures = new Map<string, Promise<HTMLImageElement>>(),
    /** They stay out of the page: the painter takes their pictures. */
    films = clipsOf(box, { loop: false, put: () => undefined });
  let size = { width: 0, height: 0 },
    now = 0,
    isNear = false,
    resting = 0,
    /** Ends the movement that plays. */
    stop: (() => void) | undefined;

  const fileOf = (i: number, kind: "webp" | "mp4", look = lookNow()) => media(`facts/clay-${names[i]}-${look}-${size.width}.${kind}`);
  function picture(file: string) {
    const old = pictures.get(file);
    if (old) return old;
    const image = h("img", { src: file }),
      made = image.decode().then(() => image);
    pictures.set(file, made);
    made.catch(() => pictures.delete(file));
    return made;
  }
  function paintStill(i: number, image: HTMLImageElement) {
    const { on, canvas } = machines[i];
    on.clearRect(0, 0, canvas.width, canvas.height);
    on.drawImage(image, 0, 0, canvas.width, canvas.height);
  }
  /** Draws a machine as it stands at the start and the end of its movement. */
  async function stand(i: number) {
    const file = fileOf(i, "webp"),
      image = await picture(file).catch(() => undefined);
    if (image && file === fileOf(i, "webp")) paintStill(i, image);
  }
  /** The film of a machine, whole and ready to run at once. */
  const film = (i: number) => films.get(fileOf(i, "mp4")).catch(() => undefined);
  /** All of this look and this size, the one that shows first. */
  async function load() {
    const order = names.map((_, n) => (now + n) % names.length);
    for (const i of order) await stand(i);
    if (paint) for (const i of order) await film(i);
  }
  /** Lets go of every film: the size or the look changed. */
  function forget() {
    stop?.();
    films.forget();
  }
  function lay() {
    // On whole points of the screen, or every edge is soft.
    box.style.translate = "";
    const { left, top } = box.getBoundingClientRect(),
      y = top + scrollY,
      next = sizeIn(box);
    box.style.translate = `${sharp(left) - left}px ${sharp(y) - y}px`;
    if (next.width === size.width) return;
    forget();
    size = next;
    for (const { canvas } of machines) Object.assign(canvas, next);
    void load();
  }
  const show = () => machines.forEach(({ canvas }, i) => canvas.toggleAttribute("data-on", i === now));

  show();
  heavy(box, {
    near() {
      if (isNear) return void load();
      isNear = true;
      new ResizeObserver(lay).observe(box.parentElement!);
      addEventListener("resize", lay);
    },
    far: forget,
  });
  onLook(async (next) => {
    if (!isNear) return;
    const shown = now,
      image = await picture(fileOf(shown, "webp", next)).catch(() => undefined);
    return () => {
      forget();
      if (image) paintStill(shown, image);
      void load();
    };
  });

  return {
    /** Brings machine `i`: the one before sinks and fades while it comes up. */
    async to(i: number) {
      if (i === now) return;
      stop?.();
      const was = now;
      now = i;
      if (isNear) await stand(i);
      if (now !== i) return;
      show();
      clearTimeout(resting);
      resting = window.setTimeout(() => was !== now && void stand(was), CHANGE + 60);
      if (!calm) await wait(CHANGE);
    },
    /** Plays the movement of the one that shows, once. */
    async play() {
      stop?.();
      const i = now,
        file = fileOf(i, "mp4"),
        video = paint && (await film(i));
      if (!video || i !== now || stop || file !== fileOf(i, "mp4")) return;
      const draw = () => paint(video, machines[i].on),
        drawNoMore = eachPicture(video, draw);
      stop = () => {
        drawNoMore();
        video.pause();
        video.onended = null;
        stop = undefined;
      };
      video.onended = () => {
        draw();
        stop?.();
      };
      video.currentTime = 0;
      video.play().catch(() => stop?.());
    },
    /** Out of sight it stops, and stands as it began. */
    rest() {
      if (!stop) return;
      stop();
      void stand(now);
    },
  };
}
