import { palette } from "@kinemate/design/tokens";
import type { Film, PreviewHandle, Rays, RaysTiming } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { canEncodeVideo, CanvasSource, Mp4OutputFormat, Output, Quality, StreamTarget, type StreamTargetChunk } from "mediabunny";
import { codecOf, type FilmFormat } from "./film-format";
import { createDresser, type FilmPlan } from "./film-plan";
import { isSafari } from "./is-safari";
import { ESTIMATE_AT, perFrameFrom } from "./rays-estimate";

const encoding = (format: FilmFormat) => ({ fullCodecString: codecOf(format, isSafari()), quality: new Quality({ bitrate: format.bitrate }) });

/** Whether this browser can make a video of `format` here. */
export const canRecord = (format: FilmFormat): Promise<boolean> => canEncodeVideo("avc", { ...encoding(format), width: format.width, height: format.height, frameRate: format.fps });

/** How often the page may draw and hear a click while it records, and how often it hears how far the video is, in milliseconds. */
const BREATHE_MS = 60;
const TELL_MS = 250;
/** Lets the page breathe. A timer would wait a whole second in a tab that is out of sight. */
const breathe = () =>
  new Promise<void>((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => done();
    port2.postMessage(null);
  });

/** Waits until the page is in sight again, or `signal` stops it. */
async function inSight(signal: AbortSignal) {
  while (document.hidden && !signal.aborted) {
    await new Promise<unknown>((done) => {
      document.addEventListener("visibilitychange", done, { once: true });
      signal.addEventListener("abort", done, { once: true });
    });
  }
}

/** Keeps the video as it is written: mostly at its end, and its list of pictures at its start once all are there. A browser may keep a blob this big on the disk. */
function createFile() {
  let file = new Blob();
  return {
    target: new StreamTarget(
      new WritableStream<StreamTargetChunk>({
        write({ data, position }) {
          file = new Blob([file.slice(0, position), data, file.slice(position + data.byteLength)], { type: "video/mp4" });
        },
      }),
      { chunked: true },
    ),
    get: () => file,
  };
}

/** An empty picture as big as the video's, and what draws on it. */
function sheet({ width, height }: FilmFormat, settings?: CanvasRenderingContext2DSettings): CanvasRenderingContext2D {
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width, height });
  return canvas.getContext("2d", settings)!;
}

/** A picture of `svg`, ready to draw. */
async function pictureOf(svg: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  return image;
}

/** What stands behind the machine in `frame`, as the page draws it there. Drawn once, and copied into each picture. */
async function backdropIn(frame: HTMLElement, format: FilmFormat): Promise<HTMLCanvasElement> {
  const { width, height } = format;
  const { backgroundColor, backgroundImage } = getComputedStyle(frame);
  const style = `width:100%;height:100%;background-color:${backgroundColor};background-image:${backgroundImage}`.replaceAll('"', "'");
  const to = sheet(format);
  to.drawImage(await pictureOf(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="${style}"/></foreignObject></svg>`), 0, 0);
  return to.canvas;
}

/** The watermark `mark`, a plate with the logo and the words, as it stands in `frame`, as much bigger as the video is. Drawn once, on nothing, and copied into each picture. */
async function watermarkIn(frame: HTMLElement, mark: HTMLElement, format: FilmFormat): Promise<HTMLCanvasElement> {
  const box = frame.getBoundingClientRect();
  const scale = format.width / box.width;
  const placeOf = (rect: DOMRect) => ({ x: (rect.left - box.left) * scale, y: (rect.top - box.top) * scale, width: rect.width * scale, height: rect.height * scale });
  const [logo, words] = [mark.querySelector("svg")!, mark.querySelector("span")!];
  const [at, said] = [placeOf(logo.getBoundingClientRect()), placeOf(words.getBoundingClientRect())];
  const copy = logo.cloneNode(true) as SVGElement;
  copy.setAttribute("width", String(at.width));
  copy.setAttribute("height", String(at.height));
  const picture = await pictureOf(new XMLSerializer().serializeToString(copy));
  const [plate, { backgroundColor, borderRadius }] = [placeOf(mark.getBoundingClientRect()), getComputedStyle(mark)];
  const { color, fontFamily, fontSize, fontWeight } = getComputedStyle(words);
  const to = sheet(format);
  to.fillStyle = backgroundColor;
  to.beginPath();
  to.roundRect(plate.x, plate.y, plate.width, plate.height, parseFloat(borderRadius) * scale);
  to.fill();
  to.drawImage(picture, at.x, at.y, at.width, at.height);
  to.font = `${fontWeight} ${parseFloat(fontSize) * scale}px ${fontFamily}`;
  to.fillStyle = color;
  to.textBaseline = "middle";
  to.fillText(words.textContent ?? "", said.x, said.y + said.height / 2);
  return to.canvas;
}

type RaysJob = {
  /** Shared ray tracer kept warm across estimating and recording. */
  tracer: Rays;
  /** Samples per pixel (8 for Good, 24 for Best). */
  samples: number;
  /** Receives each finished composited frame to show in the preview. */
  onFrame?: (canvas: HTMLCanvasElement) => void;
};

type Job = {
  /** The 3D view, which draws each picture. */
  stage: PreviewHandle;
  plan: FilmPlan;
  format: FilmFormat;
  /** The preview's box, whose background the video gets, and the watermark in it, if any. */
  frame: HTMLElement;
  mark: HTMLElement | null;
  /** Draws the machine twice as big first, so thin lines stay clean. For a computer with a graphics chip. */
  fine: boolean;
  /** Present for a ray traced film; absent for live styles. */
  rays?: RaysJob;
  /** Hears how many of all the pictures are made, how long that took (ms, excluding rests), and the latest picture's own ms. */
  onMade: (made: number, all: number, worked: number, latestMs?: number) => void;
  signal: AbortSignal;
};

/**
 * Measures ray traced speed on this computer from 3 spread moments of `plan`, using the shared `tracer`
 * so clicking Save video right after does not pay scene setup twice.
 */
export async function estimateRaysFilm({ stage, plan, format, samples, tracer, onStep, signal }: { stage: PreviewHandle; plan: FilmPlan; format: FilmFormat; samples: number; tracer: Rays; onStep: (done: number, all: number) => void; signal: AbortSignal }): Promise<{ perFrame: number; coldStart: number }> {
  const still = stage.pose();
  const dress = createDresser(stage);
  const film = stage.film(format.width, format.height, { webgl: false });
  if (!film || !still) throw new Error(t("share.video.cannotShow"));
  const timings: RaysTiming[] = [];
  try {
    for (let i = 0; i < ESTIMATE_AT.length; i++) {
      signal.throwIfAborted();
      if (document.hidden && isSafari()) {
        await inSight(signal);
        signal.throwIfAborted();
      }
      onStep(i + 1, ESTIMATE_AT.length);
      const moment = plan.at(plan.seconds * ESTIMATE_AT[i]!);
      dress(moment);
      const pic = film.pose({ after: 1, playhead: moment.playhead, pose: moment.pose ?? still }, format.width, format.height);
      if (!pic) throw new Error(t("share.video.cannotShow"));
      const timing = await tracer.frame(pic, { samples, stableNoise: true, background: true }, () => signal.aborted);
      signal.throwIfAborted();
      if (!timing) throw new Error(t("share.video.brokeOff"));
      timings.push(timing);
    }
    return perFrameFrom(timings);
  } finally {
    dress();
    film.end();
  }
}

/**
 * Makes the video of `plan`, picture by picture. Each one is drawn for its own moment, however long
 * that takes, so a slow computer makes the same smooth video, only later. Safari freezes a page that
 * is out of sight, and ends the graphics it finds half done when the page wakes. So there the
 * recording rests until you are back.
 */
export async function recordFilm({ stage, plan, format, frame, mark, fine, rays, onMade, signal }: Job): Promise<Blob> {
  const { width, height, fps } = format;
  const picture = sheet(format, { alpha: false });
  const [backdrop, watermark] = await Promise.all([rays ? null : backdropIn(frame, format), mark && watermarkIn(frame, mark, format), document.fonts.ready]);
  const count = Math.round(plan.seconds * fps);
  const file = createFile();
  // The list of pictures stands first in the file, so a video starts at once where it plays from the internet.
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "reserve" }), target: file.target });
  const source = new CanvasSource(picture.canvas, { codec: "avc", ...encoding(format) });
  output.addVideoTrack(source, { frameRate: fps, maximumPacketCount: count });
  const still = stage.pose();
  const dress = createDresser(stage);
  let film: Film | null = null;
  try {
    await output.start();
    signal.throwIfAborted();
    if (rays) {
      // Never allocate a 4K WebGL backbuffer beside the WebGPU ray tracer.
      film = stage.film(width, height, { webgl: false });
    } else {
      // A 4K picture drawn twice as big would take a gigabyte on the graphics chip.
      const drawn = fine && Math.min(width, height) < 2160 ? 2 : 1;
      film = stage.film(width * drawn, height * drawn);
    }
    if (!film || !still) throw new Error(t("share.video.cannotShow"));
    onMade(0, count, 0);
    const drawing = rays ? null : film.canvas.getContext("webgl2");
    let began = performance.now();
    let breathed = began;
    let told = began;
    for (let made = 0; made < count; made++) {
      if (document.hidden && isSafari()) {
        const left = performance.now();
        await inSight(signal);
        signal.throwIfAborted();
        began += performance.now() - left;
      }
      const moment = plan.at(made / fps);
      dress(moment);
      const step = { after: made === 0 ? 1 : 1 / fps, playhead: moment.playhead, pose: moment.pose ?? still };
      let latestMs: number | undefined;
      if (rays) {
        const pic = film.pose(step, width, height);
        if (!pic) throw new Error(t("share.video.cannotShow"));
        const timing = await rays.tracer.frame(
          pic,
          {
            samples: rays.samples,
            stableNoise: true,
            background: true,
            // Copy in the exact same task as grade.draw so Safari never clears the WebGPU canvas first.
            onDrawn(raysCanvas) {
              picture.drawImage(raysCanvas, 0, 0, width, height);
            },
          },
          () => signal.aborted,
        );
        signal.throwIfAborted();
        if (!timing) throw new Error(t("share.video.brokeOff"));
        latestMs = timing.total;
      } else {
        // What is see-through in the first picture is so from the start: its fade is over before it.
        film.draw(step);
        // Without this the video would go on with no machine in it.
        if (drawing?.isContextLost()) throw new Error("The 3D view was lost.");
        if (backdrop) picture.drawImage(backdrop, 0, 0);
        picture.drawImage(film.canvas, 0, 0, width, height);
      }
      if (moment.dark > 0) {
        picture.globalAlpha = moment.dark;
        picture.fillStyle = palette.carbon;
        picture.fillRect(0, 0, width, height);
        picture.globalAlpha = 1;
      }
      if (watermark) picture.drawImage(watermark, 0, 0);
      rays?.onFrame?.(picture.canvas);
      await source.add(made / fps, 1 / fps);
      if (rays) {
        onMade(made + 1, count, performance.now() - began, latestMs);
        await breathe();
      } else if (performance.now() - breathed > BREATHE_MS) {
        if (performance.now() - told > TELL_MS) {
          onMade(made + 1, count, performance.now() - began);
          told = performance.now();
        }
        await breathe();
        breathed = performance.now();
      }
      signal.throwIfAborted();
    }
    onMade(count, count, performance.now() - began);
    await output.finalize();
    return file.get();
  } catch (error) {
    await output.cancel().catch(() => undefined);
    if (error instanceof Error && "code" in error && error.code === "rays-lost") throw new Error(t("share.video.raysLost"), { cause: error });
    // A browser says it in words of its own, such as "Encoding task did not complete".
    throw signal.aborted || !film ? error : new Error(t("share.video.brokeOff"), { cause: error });
  } finally {
    dress();
    film?.end();
  }
}
